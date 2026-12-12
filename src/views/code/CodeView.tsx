import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Boxes, ChevronDown, FileCode2, Search } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import { fmtInt, fmtPct, fmtScore, pctOf, utf8Bytes } from "../../lib/format";
import { navigate, useHashParam } from "../../lib/router";
import { findDefinitions } from "../../lib/python";
import { lineSource, previewSource } from "../../lib/code";
import { MODALITIES } from "../../theme/tokens";
import type { CodeSample, CodeSamplesFile } from "../../types/corpus";
import { BreakableId, Card, ErrorNote, Loading, ModalityChip, useMediaQuery } from "../../components/primitives";
import { SliceFigure } from "../../components/Slice";
import { ShaChip, useRepoIndex } from "../../components/dossiers/shared";
import { useInspector } from "../../state/inspector";
import { CodeViewer, type CodeViewerHandle } from "./CodeViewer";

interface Sym {
  name: string;
  lines: number[];
}

function filePath(path: string) {
  const split = path.lastIndexOf("/") + 1;
  return split ? <>{path.slice(0, split)}<wbr />{path.slice(split)}</> : path;
}

function symbols(src: string, names: string[], kind: "class" | "def"): Sym[] {
  return names.map((name) => ({ name, lines: findDefinitions(src, name, kind) }));
}

function SimMeter({ v }: { v: number }) {
  return (
    <div className="sim-meter" data-testid="code-sim" data-value={v}>
      <div className="sim-meter__track" aria-hidden>
        <span className="sim-meter__fill" style={{ width: `${v * 100}%` }} />
        {[0.25, 0.5, 0.75].map((t) => (
          <span key={t} className="sim-meter__tick" style={{ left: `${t * 100}%` }} />
        ))}
      </div>
      <span className="num sim-meter__v">{fmtScore(v)}</span>
    </div>
  );
}

function OutlineGroup({
  title,
  syms,
  truncated,
  cursor,
  onJump,
}: {
  title: string;
  syms: Sym[];
  truncated: boolean;
  cursor: Map<string, number>;
  onJump: (s: Sym) => void;
}) {
  const found = syms.filter((s) => s.lines.length).length;
  return (
    <div className="outline-g">
      <div className="outline-g__t">
        {title}{" "}
        <span className="num muted">
          {fmtInt(found)}/{fmtInt(syms.length)} in preview
        </span>
      </div>
      {syms.length === 0 ? (
        <p className="muted small">— none —</p>
      ) : (
        <ul className="outline-list">
          {syms.map((s) => (
            <li key={s.name}>
              {s.lines.length ? (
                <button
                  type="button"
                  className="outline-sym"
                  onClick={() => onJump(s)}
                  data-testid="code-symbol"
                  data-symbol={s.name}
                  data-line={s.lines[(cursor.get(s.name) ?? 0) % s.lines.length]}
                  title={`Line ${s.lines.join(", ")}`}
                >
                  <code><BreakableId text={s.name} /></code>
                  <span className="num outline-sym__l">L{s.lines[0]}</span>
                  {s.lines.length > 1 && <span className="num outline-sym__x">×{s.lines.length}</span>}
                </button>
              ) : (
                <span className="outline-sym is-missing" data-testid="code-symbol-missing" data-symbol={s.name}>
                  <code><BreakableId text={s.name} /></code>
                  <span className={`badge-past ${truncated ? "" : "is-notfound"}`}>{truncated ? "past preview" : "not a def"}</span>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function FileMain({ c }: { c: CodeSample }) {
  const idx = useRepoIndex();
  const { open } = useInspector();
  const viewer = useRef<CodeViewerHandle | null>(null);
  const [cursor, setCursor] = useState<Map<string, number>>(new Map());
  // Bytes are measured on the preview minus the UI trailer; lines on that text minus its terminating "\n".
  const shown = useMemo(() => previewSource(c), [c]);
  const src = useMemo(() => lineSource(shown), [shown]);
  const previewLines = useMemo(() => src.split("\n").length, [src]);
  const previewBytes = useMemo(() => utf8Bytes(shown), [shown]);
  const cls = useMemo(() => symbols(src, c.added_classes, "class"), [src, c.added_classes]);
  const meth = useMemo(() => symbols(src, c.added_methods, "def"), [src, c.added_methods]);
  const fns = useMemo(() => symbols(src, c.top_level_functions, "def"), [src, c.top_level_functions]);
  const bundle = idx.bundlesById.get(c.bundle_id);
  const alsoPrimary = [...idx.bundlesById.values()].filter((b) => b.primary_file_sha256 === c.file_sha256);

  const jump = (s: Sym) => {
    const k = cursor.get(s.name) ?? 0;
    viewer.current?.reveal(s.lines[k % s.lines.length]);
    setCursor((m) => new Map(m).set(s.name, k + 1));
  };

  return (
    <div className="code-main" data-testid="code-main" data-sha={c.file_sha256}>
      <Card
        id="code-header"
        kicker={<code>{c.repo_id}</code>}
        title={
          <span className="code-title">
            <FileCode2 size={16} aria-hidden /> <code data-testid="code-filename">{filePath(c.canonical_rfilename)}</code>
          </span>
        }
        unit="code file (.py)"
        actions={
          <div className="code-actions">
            <ModalityChip scope={c.modality} />
            <button
              type="button"
              className="code-btn"
              disabled={!bundle}
              onClick={() => bundle && open({ kind: "bundle", item: bundle })}
              data-testid="code-inspect-bundle"
              data-bundle={c.bundle_id}
            >
              <Boxes size={12} aria-hidden /> {bundle ? "Inspect Bundle" : idx.ready ? "Bundle not in slice" : "Matching bundle…"}
            </button>
          </div>
        }
      >
        <div className="baseline">
          <div className="baseline__row">
            <span className="baseline__k">nearest_baseline_file</span>
            <code data-testid="code-baseline">{c.nearest_baseline_file}</code>
          </div>
          <div className="baseline__row">
            <span className="baseline__k">baseline_similarity</span>
            <SimMeter v={c.baseline_similarity} />
          </div>
          <div className="baseline__row">
            <span className="baseline__k">file_sha256</span>
            <code className="sha-full" data-testid="code-sha">
              {c.file_sha256}
            </code>
          </div>
          <div className="baseline__row">
            <span className="baseline__k">bundle</span>
            <ShaChip label="bundle_id" sha={c.bundle_id} />
            {alsoPrimary.length > 0 && (
              <span className="muted small num">
                primary file of {fmtInt(alsoPrimary.length)} bundle{alsoPrimary.length === 1 ? "" : "s"} in the curated slice
              </span>
            )}
          </div>
          <dl className="code-stats">
            <div>
              <dt>LOC (full file)</dt>
              <dd className="num">{fmtInt(c.loc)}</dd>
            </div>
            <div>
              <dt>bytes (full file)</dt>
              <dd className="num">{fmtInt(c.bytes)}</dd>
            </div>
            <div>
              <dt>repos sharing file</dt>
              <dd className="num">{fmtInt(c.repo_count)}</dd>
            </div>
            <div>
              <dt>added classes</dt>
              <dd className="num">{fmtInt(c.added_classes.length)}</dd>
            </div>
            <div>
              <dt>added methods</dt>
              <dd className="num">{fmtInt(c.added_methods.length)}</dd>
            </div>
            <div>
              <dt>imports</dt>
              <dd className="num">{fmtInt(c.imports.length)}</dd>
            </div>
          </dl>
        </div>
        {c.truncated_for_preview ? (
          <p className="callout callout--provisional trunc" data-testid="code-trunc" data-truncated="1">
            <AlertTriangle size={13} aria-hidden /> <b>Truncated for preview.</b> Showing the first{" "}
            <span className="num">{fmtInt(previewLines)}</span> lines:{" "}
            <span className="num" data-testid="code-bytes" data-shown={previewBytes} data-total={c.bytes}>
              {fmtInt(previewBytes)} of {fmtInt(c.bytes)} bytes ({fmtPct(pctOf(previewBytes, c.bytes), 1)})
            </span>
            . The full file has <span className="num">{fmtInt(c.loc)}</span> LOC. LOC is hf-corpus's code-line count and is not
            the same as raw preview lines, so bytes are the exact measure of how much is shown (the export's{" "}
            <code>[truncated for static UI preview]</code> trailer is not counted or displayed). Symbols defined after the cut
            are marked <span className="badge-past">past preview</span>.
          </p>
        ) : (
          <p className="callout trunc" data-testid="code-trunc" data-truncated="0">
            Complete file: <span className="num">{fmtInt(previewLines)}</span> lines,{" "}
            <span className="num" data-testid="code-bytes" data-shown={previewBytes} data-total={c.bytes}>
              {fmtInt(previewBytes)} of {fmtInt(c.bytes)} bytes
            </span>{" "}
            (<span className="num">{fmtInt(c.loc)}</span> LOC by hf-corpus's count).
          </p>
        )}
        <div className="imports" data-testid="code-imports">
          <span className="baseline__k">imports</span>
          <div className="chips">
            {c.imports.map((x) => (
              <code key={x} className="chip">
                {x}
              </code>
            ))}
          </div>
        </div>
      </Card>

      <div className="code-body">
        <Card id="code-outline" kicker="Jump to symbol" title="Outline" unit="symbols" className="code-outline">
          <div data-testid="code-outline">
            <OutlineGroup title="added_classes" syms={cls} truncated={c.truncated_for_preview} cursor={cursor} onJump={jump} />
            <OutlineGroup title="added_methods" syms={meth} truncated={c.truncated_for_preview} cursor={cursor} onJump={jump} />
            <OutlineGroup title="top_level_functions" syms={fns} truncated={c.truncated_for_preview} cursor={cursor} onJump={jump} />
          </div>
        </Card>
        <Card id="code-source" kicker="source_text (preview)" title={<code>{filePath(c.canonical_rfilename)}</code>} unit="lines (preview)" className="code-source">
          <CodeViewer ref={viewer} source={src} fileKey={c.file_sha256} truncated={c.truncated_for_preview} />
        </Card>
      </div>
    </div>
  );
}

function Inspector({ d }: { d: CodeSamplesFile }) {
  const sha = useHashParam("sha");
  const focus = useHashParam("focus");
  const want = sha ?? focus;
  const narrow = useMediaQuery("(max-width: 900px)");
  const summary = useCorpusFile("corpus_summary");
  const [q, setQ] = useState("");
  const [mod, setMod] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const samples = d.samples;
  const bySha = useMemo(() => new Map(samples.map((s) => [s.file_sha256, s])), [samples]);
  const current = want ? bySha.get(want) ?? null : samples[0] ?? null;
  const mods = MODALITIES.filter((m) => samples.some((s) => s.modality === m));

  const list = useMemo(() => {
    const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return samples.filter((s) => {
      if (mod && s.modality !== mod) return false;
      if (!terms.length) return true;
      const hay = `${s.canonical_rfilename} ${s.repo_id} ${s.nearest_baseline_file} ${s.added_classes.join(" ")} ${s.file_sha256}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
  }, [samples, q, mod]);

  // Arriving with `?sha=` from another view: the shell leaves the scroll position to the view, and the file
  // is the top of this one.
  const arrivedWithSha = useRef(want !== null);
  useEffect(() => {
    // Only on arrival; picking another file keeps the reader where they are.
    if (arrivedWithSha.current) window.scrollTo({ top: 0 });
  }, []);

  const pick = (s: CodeSample) => {
    setPickerOpen(false);
    navigate("code", { sha: s.file_sha256 });
  };
  const showList = !narrow || pickerOpen;

  return (
    <div className="code-layout">
      <aside className="code-side" data-testid="code-sidebar">
        <SliceFigure
          exported={d.exported_count}
          total={summary.status === "ready" ? summary.data.snapshot.unique_code_files : null}
          unit="unique code files"
          pendingLabel={summary.status === "error" ? "corpus total unavailable" : undefined}
          totalLabel={
            <>
              total is <code>snapshot.unique_code_files</code>
            </>
          }
          testId="code-slice"
        />
        {narrow && (
          <button
            type="button"
            className="picker-toggle"
            aria-expanded={pickerOpen}
            onClick={() => setPickerOpen((o) => !o)}
            data-testid="code-picker-toggle"
          >
            <span>
              Files <span className="num">({fmtInt(list.length)})</span>
            </span>
            <code className="picker-toggle__cur">{current?.canonical_rfilename ?? "—"}</code>
            <ChevronDown size={14} aria-hidden className={pickerOpen ? "is-up" : ""} />
          </button>
        )}
        {showList && (
          <div className="code-picker" data-testid="code-picker">
            <label className="search">
              <Search size={14} aria-hidden />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter files, repos, classes…" aria-label="Filter code files" data-testid="code-file-search" />
            </label>
            <label className="select">
              <span className="select__l">modality</span>
              <select value={mod} onChange={(e) => setMod(e.target.value)} data-testid="code-modality">
                <option value="">All ({fmtInt(samples.length)})</option>
                {mods.map((m) => (
                  <option key={m} value={m}>
                    {m} ({fmtInt(samples.filter((s) => s.modality === m).length)})
                  </option>
                ))}
              </select>
            </label>
            <div className="small muted num" data-testid="code-file-count">
              {fmtInt(list.length)} of {fmtInt(samples.length)} files
            </div>
            <ul className="code-files">
              {list.map((s) => (
                <li key={s.file_sha256}>
                  <button
                    type="button"
                    className={`code-file ${current?.file_sha256 === s.file_sha256 ? "is-on" : ""}`}
                    aria-current={current?.file_sha256 === s.file_sha256 ? "true" : undefined}
                    onClick={() => pick(s)}
                    data-testid="code-file"
                    data-sha={s.file_sha256}
                  >
                    <code className="code-file__name">{filePath(s.canonical_rfilename)}</code>
                    <span className="code-file__repo">{s.repo_id}</span>
                    <span className="code-file__meta">
                      <ModalityChip scope={s.modality} />
                      <span className="sim-pill num" title="baseline_similarity">
                        sim {fmtScore(s.baseline_similarity)}
                      </span>
                      <span className="num">{fmtInt(s.loc)} LOC</span>
                      <span className="num">{fmtInt(s.added_classes.length)} cls</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
      {current ? (
        <FileMain key={current.file_sha256} c={current} />
      ) : (
        <div className="code-main">
          <ErrorNote error={`No exported code sample has file_sha256 ${want ?? ""}. Pick one of the ${samples.length} files.`} />
        </div>
      )}
    </div>
  );
}

export default function CodeView() {
  const st = useCorpusFile("code_samples");
  return (
    <div className="view view--code" data-testid="view-code">
      <header className="view__head">
        <div className="view__kicker">
          <span className="phase-badge">06</span> Custom Architecture Code Inspector
        </div>
        <h2 className="view__title">Custom architecture files, compared to their nearest baseline</h2>
        <p className="view__lede">
          Real deduplicated <code>.py</code> files from the corpus, each compared with its <code>nearest_baseline_file</code>.
          Most previews are truncated, and the inspector says exactly how much of each file is shown.
        </p>
      </header>
      {st.status === "loading" && <Loading label="code samples" />}
      {st.status === "error" && <ErrorNote error={st.error} onRetry={st.retry} />}
      {st.status === "ready" && <Inspector d={st.data} />}
    </div>
  );
}
