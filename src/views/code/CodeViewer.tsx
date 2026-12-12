import { forwardRef, memo, useEffect, useImperativeHandle, useMemo, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { highlightPythonLines, type Tok } from "../../lib/python";
import { fmtInt } from "../../lib/format";

type Range = [number, number];
interface Match {
  line: number; // 1-based
  start: number;
  end: number;
}

const NO_MARKS: Range[] = [];

function seg(t: Tok, v: string, key: string): ReactNode {
  return t.t === "txt" ? <span key={key}>{v}</span> : (
    <span key={key} className={`tk tk-${t.t}`}>
      {v}
    </span>
  );
}

/** Render a line's tokens, splitting them at search-match boundaries. */
function renderLine(toks: Tok[], marks: Range[], cur: number): ReactNode[] {
  if (!marks.length) return toks.map((t, i) => seg(t, t.v, String(i)));
  const out: ReactNode[] = [];
  let off = 0;
  toks.forEach((t, ti) => {
    const s = off;
    const e = off + t.v.length;
    off = e;
    let p = s;
    marks.forEach(([ms, me], mi) => {
      if (me <= p || ms >= e) return;
      if (ms > p) out.push(seg(t, t.v.slice(p - s, ms - s), `${ti}a${mi}`));
      const a = Math.max(ms, p);
      const b = Math.min(me, e);
      out.push(
        <mark key={`${ti}m${mi}`} className={mi === cur ? "is-cur" : undefined} data-testid={mi === cur ? "code-match-current" : "code-match"}>
          {seg(t, t.v.slice(a - s, b - s), `${ti}i${mi}`)}
        </mark>,
      );
      p = b;
    });
    if (p < e) out.push(seg(t, t.v.slice(p - s), `${ti}z`));
  });
  return out;
}

const Line = memo(function Line({ n, toks, marks, cur, target }: { n: number; toks: Tok[]; marks: Range[]; cur: number; target: boolean }) {
  return (
    <div className={`cl ${target ? "is-target" : ""}`} data-line={n}>
      <span className="cl__n" aria-hidden>
        {n}
      </span>
      <span className="cl__c">{renderLine(toks, marks, cur)}</span>
    </div>
  );
});

export interface CodeViewerHandle {
  reveal: (line: number) => void;
}

/** Highlighted, line-numbered source with in-file search. */
export const CodeViewer = forwardRef<CodeViewerHandle, { source: string; fileKey: string; truncated: boolean }>(function CodeViewer(
  { source, fileKey, truncated },
  ref,
) {
  const lines = useMemo(() => highlightPythonLines(source), [source]);
  const raw = useMemo(() => source.split("\n"), [source]);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [q, setQ] = useState("");
  const [mi, setMi] = useState(0);

  const reveal = (n: number, search = false) => {
    const sc = scrollRef.current;
    const el = sc?.querySelector<HTMLElement>(`[data-line="${n}"]`);
    if (!sc || !el) return;
    // Only the active match line wraps. Show the match even deep in a long line,
    // without horizontally panning all its shorter neighbours out of sight.
    const mark = search && el.querySelector<HTMLElement>("mark.is-cur");
    sc.scrollLeft = 0;
    sc.scrollTop = Math.max(0, (mark || el).offsetTop - sc.clientHeight / 3);
    sc.scrollIntoView({ block: "nearest", behavior: "instant" as ScrollBehavior });
    setTarget(n);
  };
  useImperativeHandle(ref, () => ({ reveal }));

  // New file: reset view state.
  useEffect(() => {
    setTarget(null);
    setQ("");
    setMi(0);
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [fileKey]);

  const matches = useMemo<Match[]>(() => {
    const needle = q.toLowerCase();
    if (!needle) return [];
    const out: Match[] = [];
    raw.forEach((l, i) => {
      const hay = l.toLowerCase();
      let k = hay.indexOf(needle);
      while (k >= 0 && out.length < 5000) {
        out.push({ line: i + 1, start: k, end: k + needle.length });
        k = hay.indexOf(needle, k + needle.length);
      }
    });
    return out;
  }, [q, raw]);
  const byLine = useMemo(() => {
    const m = new Map<number, { ranges: Range[]; first: number }>();
    matches.forEach((x, i) => {
      const e = m.get(x.line) ?? { ranges: [], first: i };
      e.ranges.push([x.start, x.end]);
      m.set(x.line, e);
    });
    return m;
  }, [matches]);

  useEffect(() => {
    setMi(0);
  }, [q]);
  useEffect(() => {
    if (matches.length) reveal(matches[Math.min(mi, matches.length - 1)].line, true);
  }, [mi, matches]);

  const step = (d: number) => matches.length && setMi((i) => (i + d + matches.length) % matches.length);
  const cur = matches.length ? matches[Math.min(mi, matches.length - 1)] : null;

  return (
    <div className="code-viewer" data-testid="code-viewer" data-lines={lines.length}>
      <div className="code-toolbar">
        <label className="search code-search">
          <Search size={14} aria-hidden />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                step(e.shiftKey ? -1 : 1);
              }
            }}
            placeholder="Find in file…"
            aria-label="Find in file"
            data-testid="code-search"
          />
        </label>
        <span className="code-search__n num" data-testid="code-search-count" aria-live="polite">
          {q ? (matches.length ? `${fmtInt(Math.min(mi, matches.length - 1) + 1)} / ${fmtInt(matches.length)}` : "0 matches") : "—"}
        </span>
        <button type="button" className="icon-btn icon-btn--sm" aria-label="Previous match" onClick={() => step(-1)} disabled={!matches.length} data-testid="code-search-prev">
          <ChevronUp size={14} />
        </button>
        <button type="button" className="icon-btn icon-btn--sm" aria-label="Next match" onClick={() => step(1)} disabled={!matches.length} data-testid="code-search-next">
          <ChevronDown size={14} />
        </button>
        <span className="code-toolbar__l muted small num">
          {fmtInt(lines.length)} preview lines{truncated ? " · truncated" : ""}
        </span>
      </div>
      <div className="code-scroll" ref={scrollRef} tabIndex={0} aria-label="Source code" data-testid="code-scroll">
        <div className="code-lines">
          {lines.map((toks, i) => {
            const n = i + 1;
            const e = byLine.get(n);
            return (
              <Line
                key={n}
                n={n}
                toks={toks}
                marks={e ? e.ranges : NO_MARKS}
                cur={e && cur && cur.line === n ? mi - e.first : -1}
                target={target === n}
              />
            );
          })}
          {truncated && (
            <div className="code-cut" data-testid="code-cut" role="note">
              preview ends here · the rest of the file is not in the export
            </div>
          )}
        </div>
      </div>
    </div>
  );
});
