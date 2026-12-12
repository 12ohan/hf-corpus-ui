import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Search, X } from "lucide-react";
import { fmt3, fmtInt, fmtParams, fmtScore } from "../../lib/format";
import { nicheKey, paddedDomain } from "../../lib/keys";
import { MODALITIES, modalityVar } from "../../theme/tokens";
import type { Niche, NicheScope, NichesFile } from "../../types/corpus";
import { activate, Card, FocusNotice, InlineCode, ModalityChip, Segmented, useMediaQuery } from "../../components/primitives";
import { clearFocusParam, clearingFocus } from "../../lib/router";
import { Scatter, type ScatterDatum } from "../../components/Scatter";
import { ExplorerTable } from "../../components/ExplorerTable";
import { SliceFigure, Stat } from "../../components/Slice";
import { useInspector } from "../../state/inspector";

const NICHE_SCOPES: readonly NicheScope[] = ["global", ...MODALITIES];
type SortKey = "size_lineages" | "distinct_authors" | "mean_novelty_frac" | "external_separation";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "size_lineages", label: "size_lineages" },
  { key: "distinct_authors", label: "distinct_authors" },
  { key: "mean_novelty_frac", label: "mean_novelty_frac" },
  { key: "external_separation", label: "external_separation" },
];
type Res = "all" | "coarse" | "fine";
const PAGE = 60;
const R_MIN = 2.5;

const trim = (v: number) => String(Number(v.toFixed(4)));

function sortNiches(rows: Niche[], key: SortKey, desc: boolean): Niche[] {
  return [...rows].sort((a, b) => {
    const d = desc ? b[key] - a[key] : a[key] - b[key];
    return d !== 0 ? d : nicheKey(a).localeCompare(nicheKey(b));
  });
}

function NicheTip({ n }: { n: Niche }) {
  return (
    <>
      <div className="tt-title">
        <ModalityChip scope={n.niche_scope} /> {n.resolution} · niche {n.niche_id}
      </div>
      <div className="tt-note">
        <InlineCode text={n.auto_label} />
      </div>
      <div className="tt-row">
        <span>cohesion_mean_sim</span>
        <b className="num">{fmtScore(n.cohesion_mean_sim)}</b>
      </div>
      <div className="tt-row">
        <span>external_separation</span>
        <b className="num">{fmtScore(n.external_separation)}</b>
      </div>
      <div className="tt-row">
        <span>size_lineages</span>
        <b className="num">{fmtInt(n.size_lineages)}</b>
      </div>
      <div className="tt-row">
        <span>distinct_authors</span>
        <b className="num">{fmtInt(n.distinct_authors)}</b>
      </div>
    </>
  );
}

export function NicheExplorer({ d, focus, focusSeq }: { d: NichesFile; focus: string | null; focusSeq: number }) {
  const { open } = useInspector();
  const narrow = useMediaQuery("(max-width: 720px)");
  const [scopes, setScopes] = useState<Set<string>>(new Set());
  const [res, setRes] = useState<Res>("all");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("size_lineages");
  const [desc, setDesc] = useState(true);
  const [limit, setLimit] = useState(PAGE);
  const pendingScroll = useRef<string | null>(null);

  const niches = d.niches;
  const byKey = useMemo(() => new Map(niches.map((n) => [nicheKey(n), n])), [niches]);
  const scopeCounts = useMemo(() => {
    const m = new Map<string, number>();
    niches.forEach((n) => m.set(n.niche_scope, (m.get(n.niche_scope) ?? 0) + 1));
    return m;
  }, [niches]);
  const resCount = (r: "coarse" | "fine") => niches.filter((n) => n.resolution === r).length;
  const negatives = useMemo(() => niches.filter((n) => n.external_separation < 0), [niches]);
  const nullParams = niches.filter((n) => n.median_params === null).length;

  const filtered = useMemo(() => {
    const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const rows = niches.filter((n) => {
      if (scopes.size && !scopes.has(n.niche_scope)) return false;
      if (res !== "all" && n.resolution !== res) return false;
      if (!terms.length) return true;
      const hay = `${n.auto_label} ${n.niche_scope} ${n.resolution} ${n.niche_id} ${n.medoid_repo_id} ${n.top_classes.join(" ")} ${n.top_features.join(" ")} ${n.top_rare_keys.join(" ")} ${n.exemplar_repos.join(" ")}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    return sortNiches(rows, sort, desc);
  }, [niches, scopes, res, q, sort, desc]);
  const matchKeys = useMemo(() => new Set(filtered.map(nicheKey)), [filtered]);
  const active = scopes.size > 0 || res !== "all" || q !== "";

  const reset = () => {
    setScopes(new Set());
    setRes("all");
    setQ("");
  };
  const user = clearingFocus; // user filters/sorts/resets drop `?focus=` (replaceState)

  // `#/niches?tab=niches&focus=<scope:resolution:id>` → clear filters, reveal and highlight the row.
  useEffect(() => {
    if (!focus || !byKey.has(focus)) {
      if (focus) window.scrollTo({ top: 0 }); // unknown target: show the notice at the top
      return;
    }
    reset();
    setSort("size_lineages");
    setDesc(true);
    const idx = sortNiches(niches, "size_lineages", true).findIndex((n) => nicheKey(n) === focus);
    setLimit((l) => Math.max(l, idx + 1));
    pendingScroll.current = focus;
  }, [focus, focusSeq, byKey, niches]);
  // Reveal after the frame is laid out (never inside this commit, where a later scroll could undo it).
  useEffect(() => {
    const k = pendingScroll.current;
    if (!k) return;
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(`niche-row-${k}`);
      if (el && pendingScroll.current === k) {
        el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
        pendingScroll.current = null;
      }
    });
    return () => cancelAnimationFrame(raf);
  });

  // Scatter: r ∝ √size_lineages (area ∝ lineages), floored for visibility; dimmed + large marks first.
  const maxSize = Math.max(...niches.map((n) => n.size_lineages));
  const rMax = narrow ? 13 : 18;
  const k = rMax / Math.sqrt(maxSize);
  const radius = (s: number) => Math.max(R_MIN, k * Math.sqrt(s));
  const points: ScatterDatum[] = useMemo(
    () =>
      [...niches]
        .sort((a, b) => b.size_lineages - a.size_lineages)
        .map((n) => {
          const key = nicheKey(n);
          return {
            key,
            x: n.cohesion_mean_sim,
            y: n.external_separation,
            r: radius(n.size_lineages),
            color: modalityVar(n.niche_scope),
            dim: !matchKeys.has(key),
            focus: key === focus,
            flag: n.external_separation < 0,
          };
        })
        .sort((a, b) => Number(b.dim) - Number(a.dim)),
    [niches, matchKeys, focus, k],
  );
  const xs = niches.map((n) => n.cohesion_mean_sim);
  const ys = niches.map((n) => n.external_separation);
  const xd = paddedDomain(Math.min(...xs), Math.max(...xs), narrow ? 4 : 6);
  const ydRaw = paddedDomain(Math.min(0, ...ys), Math.max(...ys), 5);
  // Give the below-zero band real height so negative niches (and their label) read as < 0.
  const yd = { ...ydRaw, d0: Math.min(ydRaw.d0, Math.min(0, ...ys) - (ydRaw.d1 - ydRaw.d0) * 0.09) };
  const minSep = Math.min(...ys);
  const sizes = [...niches.map((n) => n.size_lineages)].sort((a, b) => a - b);
  const sizeKey = [sizes[0], sizes[Math.floor(sizes.length / 2)], sizes[sizes.length - 1]];
  const floored = niches.filter((n) => k * Math.sqrt(n.size_lineages) < R_MIN).length;
  const shown = filtered.slice(0, limit);

  const toggleScope = user((s: string) =>
    setScopes((prev) => {
      const n = new Set(prev);
      if (n.has(s)) n.delete(s);
      else n.add(s);
      return n;
    }),
  );
  const badFocus = focus && !byKey.has(focus) ? focus : null;

  return (
    <>
      {badFocus && <FocusNotice what="niche" value={badFocus} onDismiss={() => clearFocusParam()} />}
      <Card id="niches-slice-card" kicker="Exported slice vs corpus" title="Structural niches" unit="niches">
        <SliceFigure
          exported={d.exported_count}
          total={d.total_niches_in_corpus}
          unit="niches in corpus"
          totalLabel="curated across all niche scopes and both resolutions"
          testId="niches-slice"
        />
        <div className="stats">
          <Stat v={fmtInt(scopeCounts.size)} label="niche scopes (incl. global)" />
          <Stat v={`${fmtInt(resCount("coarse"))} / ${fmtInt(resCount("fine"))}`} label="coarse / fine" />
          <Stat v={fmtInt(negatives.length)} label="external_separation < 0" testId="niches-negative-count" tone="crit" />
          <Stat v={fmtInt(nullParams)} label="median_params null (shown —)" />
        </div>
      </Card>

      <div className="filterbar" data-testid="niche-filters">
        <div className="chip-row" role="group" aria-label="Filter by niche scope">
          {NICHE_SCOPES.filter((s) => scopeCounts.has(s)).map((s) => (
            <button
              key={s}
              type="button"
              className={`filter-chip ${scopes.has(s) ? "is-on" : ""}`}
              aria-pressed={scopes.has(s)}
              onClick={() => toggleScope(s)}
              data-testid="niche-scope-chip"
              data-scope={s}
            >
              <ModalityChip scope={s} /> <span className="num filter-chip__n">{scopeCounts.get(s)}</span>
            </button>
          ))}
        </div>
        <Segmented<Res>
          label="Resolution"
          value={res}
          onChange={user(setRes)}
          testId="niche-resolution"
          options={[
            { value: "all", label: <>All <span className="num">{fmtInt(niches.length)}</span></> },
            { value: "coarse", label: <>coarse <span className="num">{fmtInt(resCount("coarse"))}</span></> },
            { value: "fine", label: <>fine <span className="num">{fmtInt(resCount("fine"))}</span></> },
          ]}
        />
        <label className="select">
          <span className="select__l">sort by</span>
          <select value={sort} onChange={user((e: React.ChangeEvent<HTMLSelectElement>) => setSort(e.target.value as SortKey))} data-testid="niche-sort">
            {SORTS.map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="reset-btn"
          onClick={user(() => setDesc((x) => !x))}
          aria-label={desc ? "Sorted descending; switch to ascending" : "Sorted ascending; switch to descending"}
          data-testid="niche-sort-dir"
          data-dir={desc ? "desc" : "asc"}
        >
          {desc ? <ArrowDownWideNarrow size={13} aria-hidden /> : <ArrowUpNarrowWide size={13} aria-hidden />}
          {desc ? "desc" : "asc"}
        </button>
        <label className="search">
          <Search size={14} aria-hidden />
          <input
            value={q}
            onChange={user((e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value))}
            placeholder="Search label, class, feature, repo…"
            aria-label="Search niches"
            data-testid="niche-search"
          />
        </label>
        {active && (
          <button type="button" className="reset-btn" onClick={user(reset)} data-testid="niche-reset">
            <X size={12} aria-hidden /> Reset
          </button>
        )}
      </div>

      <Card
        id="niche-scatter-card"
        kicker="Cohesion vs external separation"
        title={
          <>
            <code>cohesion_mean_sim</code> × <code>external_separation</code>
          </>
        }
        unit="niches · r ∝ √lineages"
        footnote={
          <>
            Y is never clamped: the axis extends below <span className="num">0</span> so the{" "}
            <span className="num">{fmtInt(negatives.length)}</span> niches with negative separation (min{" "}
            <span className="num">{fmtScore(minSep)}</span>) sit below the zero line. Radius ∝ √size_lineages (area ∝ lineages),
            floored at <span className="num">{R_MIN}</span>px for <span className="num">{fmtInt(floored)}</span> small niches. Faded
            points are filtered out; click any point for its dossier.
          </>
        }
      >
        <Scatter
          data={points}
          testId="niche-scatter"
          ariaLabel={`Scatter of ${niches.length} niches: cohesion versus external separation`}
          x={{ ...xd, label: "cohesion_mean_sim", fmt: trim }}
          y={{ ...yd, label: "external_separation", fmt: trim }}
          flagLabel={`${negatives.length} below 0 (min ${fmtScore(minSep)})`}
          tip={(key) => {
            const n = byKey.get(key);
            return n ? <NicheTip n={n} /> : null;
          }}
          onSelect={(key) => {
            const n = byKey.get(key);
            if (n) open({ kind: "niche", item: n });
          }}
        />
        <div className="legend legend--wrap" aria-label="Legend">
          {NICHE_SCOPES.filter((s) => scopeCounts.has(s)).map((s) => (
            <span key={s} className="legend__i">
              <ModalityChip scope={s} />
            </span>
          ))}
          <span className="legend__i sc-zero-key">0 · no separation</span>
          <span className="legend__i size-key" aria-label="Size key">
            {sizeKey.map((s) => (
              <span key={s} className="size-key__i">
                <svg width={radius(s) * 2 + 2} height={radius(s) * 2 + 2} aria-hidden>
                  <circle cx={radius(s) + 1} cy={radius(s) + 1} r={radius(s)} className="size-key__c" />
                </svg>
                <span className="num">{fmtInt(s)}</span>
              </span>
            ))}
            <span className="muted">lineages</span>
          </span>
        </div>
      </Card>

      <Card
        id="niche-list"
        kicker="Niche table"
        title={
          <span data-testid="niche-count">
            {fmtInt(filtered.length)} of {fmtInt(niches.length)} exported niches
          </span>
        }
        unit="niches"
      >
        {filtered.length === 0 ? (
          <p className="muted">No niches match these filters.</p>
        ) : (
          <ExplorerTable label="Niche table">
            <table className="data-table data-table--niches" data-testid="niche-table">
              <colgroup>
                <col className="c-scope" />
                <col />
                <col className="c-num" />
                <col className="c-num" />
                <col className="c-num" />
                <col className="c-num" />
                <col className="c-num" />
                <col className="c-params" />
              </colgroup>
              <thead>
                <tr>
                  <th>Scope</th>
                  <th>Niche</th>
                  {SORTS.map((s) => (
                    <th key={s.key} className={`r ${sort === s.key ? "is-sorted" : ""}`} aria-sort={sort === s.key ? (desc ? "descending" : "ascending") : undefined}>
                      <button type="button" className="th-btn" onClick={user(() => (sort === s.key ? setDesc((x) => !x) : setSort(s.key)))}>
                        {s.key === "size_lineages" ? "Lineages" : s.key === "distinct_authors" ? "Authors" : s.key === "mean_novelty_frac" ? "Novelty" : "Ext. sep"}
                      </button>
                    </th>
                  ))}
                  <th className="r">Cohesion</th>
                  <th className="r">Median params</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((n) => {
                  const key = nicheKey(n);
                  return (
                    <tr
                      key={key}
                      id={`niche-row-${key}`}
                      className={`clickable ${focus === key ? "is-focus" : ""}`}
                      data-testid="niche-row"
                      data-niche={key}
                      {...activate(() => open({ kind: "niche", item: n }))}
                    >
                      <td>
                        <ModalityChip scope={n.niche_scope} />
                        <div className="small muted">
                          {n.resolution} · #{n.niche_id}
                        </div>
                      </td>
                      <td className="wrap niche-label">
                        <InlineCode text={n.auto_label} />
                        <div className="small muted">
                          medoid <code>{n.medoid_repo_id}</code>
                        </div>
                      </td>
                      <td className="r num">{fmtInt(n.size_lineages)}</td>
                      <td className="r num">{fmtInt(n.distinct_authors)}</td>
                      <td className="r num" title={`mean_novelty_frac = ${fmtScore(n.mean_novelty_frac)}`}>
                        {fmt3(n.mean_novelty_frac)}
                      </td>
                      <td
                        className={`r num ${n.external_separation < 0 ? "hot" : ""}`}
                        data-testid="niche-sep-cell"
                        data-value={fmtScore(n.external_separation)}
                        title={`external_separation = ${fmtScore(n.external_separation)}`}
                      >
                        {fmt3(n.external_separation)}
                      </td>
                      <td className="r num" title={`cohesion_mean_sim = ${fmtScore(n.cohesion_mean_sim)}`}>
                        {fmt3(n.cohesion_mean_sim)}
                      </td>
                      <td className="r num" data-testid="niche-params-cell">
                        {fmtParams(n.median_params)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ExplorerTable>
        )}
        {filtered.length > shown.length && (
          <button type="button" className="more-btn" onClick={() => setLimit((l) => l + PAGE * 2)} data-testid="niche-more">
            Show more · <span className="num">{fmtInt(shown.length)}</span> of <span className="num">{fmtInt(filtered.length)}</span> shown
          </button>
        )}
      </Card>
    </>
  );
}
