import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import { fmtInt, fmtScore } from "../../lib/format";
import { floorTo, PAIR_MODALITY_LABEL, PAIR_MODALITY_ORDER, pairModalityOf, type PairModality } from "../../lib/keys";
import { clearFocusParam, useFocusParam } from "../../lib/router";
import { MODALITIES } from "../../theme/tokens";
import type { MutualPairsFile } from "../../types/corpus";
import { activate, Card, ErrorNote, FocusNotice, Loading, ModalityChip, mouseOnly, Segmented, useMediaQuery } from "../../components/primitives";
import { SliceFigure, Stat } from "../../components/Slice";
import { ExplorerTable } from "../../components/ExplorerTable";
import { useRepoIndex } from "../../components/dossiers/shared";
import { HUB_MIN, ResonanceNetwork, useAuthors } from "./ResonanceNetwork";
import { PairPanel } from "./PairPanel";
import { PairModalityBadge } from "../../components/PairModalityBadge";

type Mode = "all" | "cross";
const SIM_STEP = 0.005;
const PAGE = 40;

function Resonance({ d }: { d: MutualPairsFile }) {
  const pairs = d.pairs;
  const authors = useAuthors(pairs);
  const idx = useRepoIndex();
  const narrow = useMediaQuery("(max-width: 1100px)");
  const focus = useFocusParam("focus");
  const pairParam = useFocusParam("pair").value; // legacy alias of `focus`
  const [mode, setMode] = useState<Mode>("all");
  const [slices, setSlices] = useState<Set<string>>(new Set());
  const simMin = floorTo(Math.min(...pairs.map((p) => p.sim)), 0.05);
  const [minSim, setMinSim] = useState(simMin);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const panelRef = useRef<HTMLDivElement | null>(null);
  /** The pair pinned from `?focus=` (null once the user selects, filters or clears: the pin is theirs then). */
  const urlPin = useRef<number | null>(null);

  const sliceCounts = useMemo(() => {
    const m = new Map<string, number>();
    pairs.forEach((p) => m.set(p.scope_role_slice, (m.get(p.scope_role_slice) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [pairs]);
  const crossCount = pairs.filter((p) => p.is_cross_modality).length;
  const repos = new Set(pairs.flatMap((p) => [p.src_example_repo_id, p.dst_example_repo_id]));
  const matchedPairs = idx.ready
    ? pairs.filter((p) => idx.bundlesByRepo.has(p.src_example_repo_id) || idx.bundlesByRepo.has(p.dst_example_repo_id)).length
    : null;
  const modalityCounts = useMemo(() => {
    const m = new Map<PairModality, number>();
    pairs.forEach((p) => m.set(pairModalityOf(p), (m.get(pairModalityOf(p)) ?? 0) + 1));
    return m;
  }, [pairs]);
  const emptySides = pairs.reduce((a, p) => a + (p.src_known_modalities.length ? 0 : 1) + (p.dst_known_modalities.length ? 0 : 1), 0);

  const visible = useMemo(() => {
    const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const s = new Set<number>();
    pairs.forEach((p, i) => {
      if (mode === "cross" && !p.is_cross_modality) return;
      if (slices.size && !slices.has(p.scope_role_slice)) return;
      if (p.sim < minSim - 1e-9) return;
      if (terms.length) {
        const hay = `${p.src_author} ${p.dst_author} ${p.src_example_qualname} ${p.dst_example_qualname} ${p.src_example_repo_id} ${p.dst_example_repo_id}`.toLowerCase();
        if (!terms.every((t) => hay.includes(t))) return;
      }
      s.add(i);
    });
    return s;
  }, [pairs, mode, slices, minSim, q]);
  const rows = useMemo(
    () => [...visible].sort((a, b) => pairs[b].sim - pairs[a].sim || pairs[a].mutual_rank - pairs[b].mutual_rank || a - b),
    [visible, pairs],
  );
  const active = mode !== "all" || slices.size > 0 || minSim > simMin || q !== "";
  const reset = () => {
    setMode("all");
    setSlices(new Set());
    setMinSim(simMin);
    setQ("");
  };
  /** The user takes over: drop `?focus=` from the URL (replaceState) so a reload does not re-pin a stale pair. */
  const takeOver = () => {
    urlPin.current = null;
    clearFocusParam("pair");
  };
  const user =
    <A extends unknown[]>(fn: (...a: A) => void) =>
    (...a: A) => {
      takeOver();
      fn(...a);
    };

  // `#/resonance?focus=<pair index>` (or `?pair=`) pins that pair and reveals its row. Only a plain
  // non-negative integer below the pair count is a target: an empty `?focus=` is no focus (never pair #0),
  // anything else gets a notice and leaves the filters alone.
  const raw = pairParam || focus.value || null;
  const focusIdx = raw !== null && /^\d+$/.test(raw) && Number(raw) < pairs.length ? Number(raw) : null;
  const badFocus = raw !== null && focusIdx === null ? raw : null;
  useEffect(() => {
    if (focusIdx === null) {
      // No URL target (e.g. Back from `?focus=5`): release a pin that came from the URL.
      const pin = urlPin.current;
      urlPin.current = null;
      if (pin !== null) setSelected((s) => (s === pin ? null : s));
      if (badFocus !== null) window.scrollTo({ top: 0 });
      return;
    }
    reset();
    setHovered(null);
    setSelected(focusIdx);
    urlPin.current = focusIdx;
    const order = [...pairs.keys()].sort((a, b) => pairs[b].sim - pairs[a].sim || pairs[a].mutual_rank - pairs[b].mutual_rank || a - b);
    setLimit((l) => Math.max(l, order.indexOf(focusIdx) + 1));
    requestAnimationFrame(() =>
      document.getElementById(`pair-row-${focusIdx}`)?.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior }),
    );
  }, [focusIdx, badFocus, focus.seq, pairs]);

  // A pinned or hovered pair that the filters hide is no selection at all: otherwise every visible chord
  // would be dimmed around an invisible one.
  const activeSelected = selected !== null && visible.has(selected) ? selected : null;
  const activeHovered = hovered !== null && visible.has(hovered) ? hovered : null;
  useEffect(() => {
    if (selected !== null && !visible.has(selected)) setSelected(null);
    if (hovered !== null && !visible.has(hovered)) setHovered(null);
  }, [visible, selected, hovered]);

  const select = (i: number, fromTable: boolean) => {
    takeOver();
    setSelected(i);
    if (fromTable && narrow) panelRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };
  const panelIdx = activeHovered ?? activeSelected;
  const sliceToggle = user((s: string) =>
    setSlices((prev) => {
      const n = new Set(prev);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    }),
  );
  const groupCounts = MODALITIES.map((m) => [m, [...authors.values()].filter((a) => a.primary === m).length] as const).filter(([, n]) => n > 0);

  return (
    <>
      {badFocus !== null && <FocusNotice what="pair index" value={badFocus} onDismiss={() => clearFocusParam("pair")} />}
      <Card id="pairs-slice-card" kicker="Exported slice vs corpus" title="Cross-author reciprocal component pairs" unit="pairs">
        <SliceFigure
          exported={d.exported_count}
          total={d.total_component_mutual_pairs}
          unit="component mutual pairs in corpus"
          totalLabel="curated per scope_role_slice"
          testId="pairs-slice"
        />
        <div className="stats">
          <Stat v={fmtInt(crossCount)} label="cross-modality pairs" testId="pairs-cross-count" />
          <Stat v={fmtInt(authors.size)} label="distinct authors (nodes)" testId="pairs-authors" />
          <Stat v={fmtInt(repos.size)} label="distinct example repos" />
          <Stat v={matchedPairs === null ? "…" : fmtInt(matchedPairs)} label="pairs with a side in the bundle slice" />
          <Stat v={fmtInt(emptySides)} label="pair sides with empty known_modalities (shown unknown)" />
        </div>
      </Card>

      <div className="filterbar" data-testid="pair-filters">
        <Segmented<Mode>
          label="Modality relation"
          value={mode}
          onChange={user(setMode)}
          testId="pair-mode"
          options={[
            { value: "all", label: <>All <span className="num">{fmtInt(pairs.length)}</span></> },
            { value: "cross", label: <>Cross-Modality <span className="num">{fmtInt(crossCount)}</span></> },
          ]}
        />
        <div className="chip-row chip-row--inline" role="group" aria-label="scope_role_slice">
          {sliceCounts.map(([s, n]) => (
            <button
              key={s}
              type="button"
              className={`toggle-pill ${slices.has(s) ? "is-on" : ""}`}
              aria-pressed={slices.has(s)}
              onClick={() => sliceToggle(s)}
              data-testid="pair-slice"
              data-slice={s}
            >
              <code>{s}</code> <span className="num">{fmtInt(n)}</span>
            </button>
          ))}
        </div>
        <label className="range">
          <span className="select__l">
            sim ≥ <b className="num" data-testid="pair-sim-value">{minSim.toFixed(3)}</b>
          </span>
          <input
            type="range"
            min={simMin}
            max={1}
            step={SIM_STEP}
            value={minSim}
            onChange={user((e: React.ChangeEvent<HTMLInputElement>) => setMinSim(Number(e.target.value)))}
            aria-label="Minimum similarity"
            data-testid="pair-sim-slider"
          />
          <span className="range__ends num">
            <span>{simMin.toFixed(2)}</span>
            <span>1.00</span>
          </span>
        </label>
        <label className="search">
          <Search size={14} aria-hidden />
          <input
            value={q}
            onChange={user((e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value))}
            placeholder="Author, qualname, repo…"
            aria-label="Search pairs"
            data-testid="pair-search"
          />
        </label>
        {active && (
          <button
            type="button"
            className="reset-btn"
            onClick={user(() => {
              reset();
              setSelected(null);
              setHovered(null);
            })}
            data-testid="pair-reset"
          >
            <X size={12} aria-hidden /> Reset
          </button>
        )}
      </div>

      <div className="res-layout">
        <div className="res-main">
          <Card
            id="res-network-card"
            kicker="Author-clustered circular network"
            title={
              <span data-testid="pair-count">
                {fmtInt(visible.size)} of {fmtInt(pairs.length)} exported pairs
              </span>
            }
            unit="authors (nodes) · pairs (chords)"
            footnote={
              <>
                Nodes are the {fmtInt(authors.size)} authors, grouped on the ring by primary modality: the known modality seen most
                often on their pair sides. Empty <code>known_modalities</code> counts as <code>unknown</code>. Chord colour = source
                author's primary modality. Labels show hub authors (≥ {HUB_MIN} pairs) where space allows; hover any node for its
                name, click it to search.
              </>
            }
          >
            <ResonanceNetwork
              pairs={pairs}
              authors={authors}
              visible={visible}
              selected={activeSelected}
              hovered={activeHovered}
              onHover={setHovered}
              onSelect={(i) => select(i, false)}
              onAuthor={user((a: string) => {
                setQ(a);
                setSelected(null);
                setHovered(null);
              })}
            />
            <div className="legend legend--wrap" aria-label="Legend: primary modality (authors)">
              {groupCounts.map(([m, n]) => (
                <span key={m} className="legend__i">
                  <ModalityChip scope={m} /> <span className="num muted">{fmtInt(n)}</span>
                </span>
              ))}
            </div>
          </Card>
        </div>
        <aside className="res-side" ref={panelRef}>
          <Card id="pair-panel-card" kicker="Side-by-side" title="Selected pair" unit="pair">
            <PairPanel
              p={panelIdx !== null ? pairs[panelIdx] : null}
              index={panelIdx}
              mode={activeHovered !== null ? "hover" : "pinned"}
              onClear={user(() => setSelected(null))}
            />
          </Card>
        </aside>
      </div>

      <Card
        id="pair-table-card"
        kicker="Pair table"
        title={`${fmtInt(rows.length)} pairs · sorted by sim`}
        unit="pairs"
        footnote={
          <span data-testid="pair-modality-legend">
            Modality column (all {fmtInt(pairs.length)} exported pairs):{" "}
            {PAIR_MODALITY_ORDER.map((k, i) => (
              <span key={k} data-modality={k} data-count={modalityCounts.get(k) ?? 0}>
                {i > 0 && " · "}
                <code>{k}</code> {PAIR_MODALITY_LABEL[k]} <span className="num">{fmtInt(modalityCounts.get(k) ?? 0)}</span>
              </span>
            ))}
            . <code>cross</code> is the exported <code>is_cross_modality</code> flag; otherwise a side with empty{" "}
            <code>known_modalities</code> is <code>unknown</code>, identical sets are <code>same</code>, and partially shared
            sets are <code>overlap</code>.
          </span>
        }
      >
        {rows.length === 0 ? (
          <p className="muted">No pairs match these filters.</p>
        ) : (
          <ExplorerTable label="Pair table">
            <table className="data-table data-table--pairs" data-testid="pair-table">
              <colgroup>
                <col className="c-slice" />
                <col />
                <col />
                <col className="c-num" />
                <col className="c-num" />
                <col className="c-rank" />
                <col className="c-mod" />
              </colgroup>
              <thead>
                <tr>
                  <th>Slice</th>
                  <th>src (qualname @ repo)</th>
                  <th>dst (qualname @ repo)</th>
                  <th className="r">sim</th>
                  <th className="r">overlap</th>
                  <th className="r">rank</th>
                  <th>Modality</th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, limit).map((i) => {
                  const p = pairs[i];
                  return (
                    <tr
                      key={i}
                      id={`pair-row-${i}`}
                      className={`clickable ${activeSelected === i ? "is-focus" : ""}`}
                      data-testid="pair-row"
                      data-pair={i}
                      onPointerEnter={mouseOnly(() => setHovered(i))}
                      onPointerLeave={() => setHovered(null)}
                      {...activate(() => select(i, true))}
                    >
                      <td>
                        <code className="small">{p.scope_role_slice}</code>
                      </td>
                      <td className="wrap pair-cell">
                        <code>{p.src_example_qualname}</code>
                        <div className="small muted">{p.src_example_repo_id}</div>
                      </td>
                      <td className="wrap pair-cell">
                        <code>{p.dst_example_qualname}</code>
                        <div className="small muted">{p.dst_example_repo_id}</div>
                      </td>
                      <td className="r num">{fmtScore(p.sim)}</td>
                      <td className="r num">{fmtScore(p.evidence_overlap)}</td>
                      <td className="r num">{fmtInt(p.mutual_rank)}</td>
                      <td>
                        <PairModalityBadge p={p} short testId="pair-row-modality" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ExplorerTable>
        )}
        {rows.length > limit && (
          <button type="button" className="more-btn" onClick={() => setLimit((l) => l + PAGE * 2)} data-testid="pair-more">
            Show more · <span className="num">{fmtInt(Math.min(limit, rows.length))}</span> of{" "}
            <span className="num">{fmtInt(rows.length)}</span> shown
          </button>
        )}
      </Card>
    </>
  );
}

export default function ResonanceView() {
  const st = useCorpusFile("mutual_pairs");
  return (
    <div className="view" data-testid="view-resonance">
      <header className="view__head">
        <div className="view__kicker">
          <span className="phase-badge">05</span> Cross-Lab Component Resonance
        </div>
        <h2 className="view__title">Reciprocal component matches across authors</h2>
        <p className="view__lede">
          Each pair is a reciprocal component match between code from two different authors, with its similarity, evidence
          overlap and mutual rank. The export is a small curated slice of the corpus-wide pair table.
        </p>
      </header>
      {st.status === "loading" && <Loading label="mutual pairs" />}
      {st.status === "error" && <ErrorNote error={st.error} onRetry={st.retry} />}
      {st.status === "ready" && <Resonance d={st.data} />}
    </div>
  );
}

