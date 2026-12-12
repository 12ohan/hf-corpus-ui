import { useMemo, useState } from "react";
import type { MutualPair } from "../../types/corpus";
import { fmtInt, fmtScore } from "../../lib/format";
import { modalityVar } from "../../theme/tokens";
import { ModalityChip, mouseOnly, Tooltip, useMeasure, useMediaQuery, useTip } from "../../components/primitives";
import { arcPath, buildAuthors, chordPath, layoutRing, type AuthorInfo } from "./layout";
import { PAIR_MODALITY_LABEL, pairModalityOf } from "../../lib/keys";

export const HUB_MIN = 3;

function ChordTip({ p }: { p: MutualPair }) {
  return (
    <>
      <div className="tt-title">
        <code>{p.src_example_qualname}</code> ↔ <code>{p.dst_example_qualname}</code>
      </div>
      <div className="tt-row">
        <span>
          {p.src_author} ↔ {p.dst_author}
        </span>
      </div>
      <div className="tt-row">
        <span>sim</span>
        <b className="num">{fmtScore(p.sim)}</b>
      </div>
      <div className="tt-row">
        <span>{p.scope_role_slice}</span>
        <b data-testid="chord-tip-modality">{PAIR_MODALITY_LABEL[pairModalityOf(p)]}</b>
      </div>
    </>
  );
}

function NodeTip({ a }: { a: AuthorInfo }) {
  return (
    <>
      <div className="tt-title">{a.author}</div>
      <div className="tt-row">
        <ModalityChip scope={a.primary} />
        <span className="muted">primary modality</span>
      </div>
      <div className="tt-row">
        <span>pairs (all slices)</span>
        <b className="num">{fmtInt(a.degree)}</b>
      </div>
      <div className="tt-note">Click to search this author.</div>
    </>
  );
}

export function useAuthors(pairs: MutualPair[]): Map<string, AuthorInfo> {
  return useMemo(() => buildAuthors(pairs), [pairs]);
}

export function ResonanceNetwork({
  pairs,
  authors,
  visible,
  selected,
  hovered,
  onHover,
  onSelect,
  onAuthor,
}: {
  pairs: MutualPair[];
  authors: Map<string, AuthorInfo>;
  /** Indices of pairs passing the filters. */
  visible: Set<number>;
  selected: number | null;
  hovered: number | null;
  onHover: (i: number | null) => void;
  onSelect: (i: number) => void;
  onAuthor: (author: string) => void;
}) {
  const [ref, w] = useMeasure<HTMLDivElement>();
  const narrow = useMediaQuery("(max-width: 720px)");
  const { tip, setTip } = useTip();
  const [hAuthor, setHAuthor] = useState<string | null>(null);
  const size = Math.max(260, Math.min(w, 660));
  const L = useMemo(
    () =>
      layoutRing(authors, size, {
        marginX: narrow ? 46 : 104,
        fontSize: narrow ? 9.5 : 10.5,
        maxChars: narrow ? 10 : 15,
        hubMin: HUB_MIN,
        nodeScale: narrow ? 0.72 : 1,
      }),
    [authors, size, narrow],
  );

  // Parallel chords between the same two authors fan out.
  const chords = useMemo(() => {
    const groups = new Map<string, number[]>();
    pairs.forEach((p, i) => {
      const key = [p.src_author, p.dst_author].sort().join("\u0000");
      groups.set(key, [...(groups.get(key) ?? []), i]);
    });
    return pairs.map((p, i) => {
      const a = L.nodes.get(p.src_author)!;
      const b = L.nodes.get(p.dst_author)!;
      const g = groups.get([p.src_author, p.dst_author].sort().join("\u0000"))!;
      return { i, p, d: chordPath(L, a, b, g.indexOf(i), g.length), color: modalityVar(a.primary) };
    });
  }, [pairs, L]);

  const visibleAuthors = useMemo(() => {
    const s = new Set<string>();
    visible.forEach((i) => {
      s.add(pairs[i].src_author);
      s.add(pairs[i].dst_author);
    });
    return s;
  }, [visible, pairs]);

  const focusPair = hovered ?? selected;
  const isLit = (i: number) =>
    i === focusPair || (hAuthor !== null && (pairs[i].src_author === hAuthor || pairs[i].dst_author === hAuthor));
  const anyHover = hovered !== null || hAuthor !== null || selected !== null;
  const litAuthors = new Set<string>();
  if (focusPair !== null) {
    litAuthors.add(pairs[focusPair].src_author);
    litAuthors.add(pairs[focusPair].dst_author);
  }
  if (hAuthor) {
    litAuthors.add(hAuthor);
    authors.get(hAuthor)?.pairIdx.forEach((i) => {
      if (visible.has(i)) {
        litAuthors.add(pairs[i].src_author);
        litAuthors.add(pairs[i].dst_author);
      }
    });
  }
  const shown = chords.filter((c) => visible.has(c.i));
  // Lit chords last so they draw on top.
  const ordered = [...shown].sort((a, b) => Number(isLit(a.i)) - Number(isLit(b.i)));

  return (
    <div className="res-net" ref={ref} data-testid="res-network">
      {w > 0 && (
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Circular network: ${authors.size} authors, ${shown.length} visible pairs`}>
          <g className="res-groups" aria-hidden>
            {L.groups.map((g) => (
              <path
                key={g.modality}
                d={arcPath(L.cx, L.cy, L.R + 6, g.a0, g.a1)}
                className="res-group"
                style={{ stroke: modalityVar(g.modality) }}
                data-testid="res-group"
                data-modality={g.modality}
                data-count={g.count}
              />
            ))}
          </g>
          <g className="res-chords">
            {ordered.map((c) => (
              <path
                key={c.i}
                d={c.d}
                className={`res-chord ${isLit(c.i) ? "is-lit" : anyHover ? "is-dim" : ""} ${c.i === selected ? "is-selected" : ""}`}
                style={{ stroke: c.color }}
                data-testid="res-chord"
                data-pair={c.i}
              />
            ))}
          </g>
          <g className="res-hits">
            {ordered.map((c) => (
              <path
                key={c.i}
                d={c.d}
                className="res-hit"
                data-testid="res-chord-hit"
                data-pair={c.i}
                onPointerEnter={mouseOnly(() => onHover(c.i))}
                onPointerMove={(e) => {
                  if (e.pointerType === "mouse") setTip({ x: e.clientX, y: e.clientY, content: <ChordTip p={c.p} /> });
                }}
                onPointerLeave={() => {
                  setTip(null);
                  onHover(null);
                }}
                onClick={() => {
                  setTip(null);
                  onSelect(c.i);
                }}
              />
            ))}
          </g>
          <g className="res-nodes">
            {[...L.nodes.values()].map((n) => {
              const on = visibleAuthors.has(n.author);
              return (
                <circle
                  key={n.author}
                  cx={n.x}
                  cy={n.y}
                  r={n.r}
                  className={`res-node ${on ? "" : "is-off"} ${litAuthors.has(n.author) ? "is-lit" : ""}`}
                  style={{ fill: modalityVar(n.primary) }}
                  data-testid="res-node"
                  data-author={n.author}
                  data-degree={n.degree}
                  onPointerEnter={mouseOnly(() => setHAuthor(n.author))}
                  onPointerMove={(e) => {
                    if (e.pointerType === "mouse") setTip({ x: e.clientX, y: e.clientY, content: <NodeTip a={n} /> });
                  }}
                  onPointerLeave={() => {
                    setTip(null);
                    setHAuthor(null);
                  }}
                  onClick={() => {
                    setTip(null);
                    onAuthor(n.author);
                  }}
                />
              );
            })}
          </g>
          <g className="res-labels" aria-hidden>
            {L.labels.map((l) => (
              <g key={l.author} className={`res-label-g ${visibleAuthors.has(l.author) ? "" : "is-off"} ${litAuthors.has(l.author) ? "is-lit" : ""}`}>
                <line x1={l.lx1} y1={l.ly1} x2={l.lx2} y2={l.ly2} className="res-leader" />
                <text x={l.x} y={l.y} dy="0.35em" textAnchor={l.anchor} className="res-label" data-testid="res-label" data-author={l.author}>
                  {l.text}
                </text>
              </g>
            ))}
          </g>
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}
