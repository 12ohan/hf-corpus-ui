import { useEffect, useMemo, useRef, useState } from "react";
import { FileCode2, Search, X } from "lucide-react";
import { fmtInt, fmtPct, fmtScore, pctOf } from "../../lib/format";
import { paddedDomain } from "../../lib/keys";
import { MODALITIES, modalityVar } from "../../theme/tokens";
import type { Bundle, BundlesFile, CodeSample, CodeSamplesFile, CorpusSummary } from "../../types/corpus";
import { activate, Card, FocusNotice, InlineCode, ModalityChip, Segmented, useMediaQuery } from "../../components/primitives";
import { clearFocusParam, clearingFocus } from "../../lib/router";
import { Scatter, type ScatterDatum } from "../../components/Scatter";
import { ExplorerTable } from "../../components/ExplorerTable";
import { SliceFigure, Stat } from "../../components/Slice";
import { ViewSourceButton } from "../../components/dossiers/BundleDossier";
import { useInspector } from "../../state/inspector";

type FlagKey = "has_custom_kernel" | "is_code_truncated" | "modality_changed" | "is_featured_ref";
const FLAGS: FlagKey[] = ["has_custom_kernel", "is_code_truncated", "modality_changed", "is_featured_ref"];
type YMode = "novelty" | "likes";
type SortKey = "max_likes" | "min_baseline_similarity" | "ast_novelty_frac" | "repo_count";
const SORTS: SortKey[] = ["max_likes", "min_baseline_similarity", "ast_novelty_frac", "repo_count"];
const PAGE = 50;
const trim = (v: number) => String(Number(v.toFixed(4)));
const logLikes = (b: Bundle) => Math.log10(b.max_likes + 1);

function sortBundles(rows: Bundle[], key: SortKey): Bundle[] {
  return [...rows].sort((a, b) => b[key] - a[key] || a.observed_bundle_id.localeCompare(b.observed_bundle_id));
}

function BundleTip({ b, y }: { b: Bundle; y: YMode }) {
  return (
    <>
      <div className="tt-title">
        <code>{b.representative_repo_id}</code>
      </div>
      <div className="tt-row">
        <ModalityChip scope={b.v2_modality_scope} />
        <code>{b.fit_status}</code>
      </div>
      <div className="tt-row">
        <span>min_baseline_similarity</span>
        <b className="num">{fmtScore(b.min_baseline_similarity)}</b>
      </div>
      {y === "novelty" ? (
        <div className="tt-row">
          <span>ast_novelty_frac</span>
          <b className="num">{fmtScore(b.ast_novelty_frac)}</b>
        </div>
      ) : (
        <div className="tt-row">
          <span>max_likes</span>
          <b className="num">{fmtInt(b.max_likes)}</b>
        </div>
      )}
    </>
  );
}

export function BundleExplorer({
  d,
  code,
  summary,
  focus,
  focusSeq,
}: {
  d: BundlesFile;
  code: CodeSamplesFile | null;
  summary: CorpusSummary | null;
  focus: string | null;
  focusSeq: number;
}) {
  const { open } = useInspector();
  const narrow = useMediaQuery("(max-width: 720px)");
  const [scopes, setScopes] = useState<Set<string>>(new Set());
  const [fit, setFit] = useState("");
  const [flags, setFlags] = useState<Set<FlagKey>>(new Set());
  const [hasCode, setHasCode] = useState(false);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<SortKey>("max_likes");
  const [yMode, setYMode] = useState<YMode>("novelty");
  const [limit, setLimit] = useState(PAGE);
  const pendingScroll = useRef<string | null>(null);

  const bundles = d.bundles;
  const byId = useMemo(() => new Map(bundles.map((b) => [b.observed_bundle_id, b])), [bundles]);
  const codeBySha = useMemo(() => new Map<string, CodeSample>((code?.samples ?? []).map((c) => [c.file_sha256, c])), [code]);
  const count = (fn: (b: Bundle) => boolean) => bundles.filter(fn).length;
  const scopeCounts = useMemo(() => {
    const m = new Map<string, number>();
    bundles.forEach((b) => m.set(b.v2_modality_scope, (m.get(b.v2_modality_scope) ?? 0) + 1));
    return m;
  }, [bundles]);
  const fits = useMemo(() => {
    const m = new Map<string, number>();
    bundles.forEach((b) => m.set(b.fit_status, (m.get(b.fit_status) ?? 0) + 1));
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [bundles]);
  const withCode = count((b) => codeBySha.has(b.primary_file_sha256));
  const zeroLikes = count((b) => b.max_likes === 0);
  const truncated = count((b) => b.is_code_truncated);

  const filtered = useMemo(() => {
    const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
    const rows = bundles.filter((b) => {
      if (scopes.size && !scopes.has(b.v2_modality_scope)) return false;
      if (fit && b.fit_status !== fit) return false;
      for (const f of flags) if (!b[f]) return false;
      if (hasCode && !codeBySha.has(b.primary_file_sha256)) return false;
      if (!terms.length) return true;
      const hay = `${b.representative_repo_id} ${b.representative_author} ${b.model_type ?? ""} ${b.pipeline_tag ?? ""} ${b.added_classes.join(" ")} ${b.rare_config_keys.join(" ")} ${b.nearest_baseline_file} ${b.observed_bundle_id}`.toLowerCase();
      return terms.every((t) => hay.includes(t));
    });
    return sortBundles(rows, sort);
  }, [bundles, scopes, fit, flags, hasCode, codeBySha, q, sort]);
  const matchIds = useMemo(() => new Set(filtered.map((b) => b.observed_bundle_id)), [filtered]);
  const active = scopes.size > 0 || fit !== "" || flags.size > 0 || hasCode || q !== "";
  const reset = () => {
    setScopes(new Set());
    setFit("");
    setFlags(new Set());
    setHasCode(false);
    setQ("");
  };
  const user = clearingFocus; // user filters/sorts/resets drop `?focus=` (replaceState)

  // `?tab=bundles&focus=<bundle_id>` / `?focus=<bundle_id>` → clear filters, reveal + highlight the row.
  useEffect(() => {
    if (!focus || !byId.has(focus)) {
      if (focus) window.scrollTo({ top: 0 }); // unknown target: show the notice at the top
      return;
    }
    reset();
    setSort("max_likes");
    const idx = sortBundles(bundles, "max_likes").findIndex((b) => b.observed_bundle_id === focus);
    setLimit((l) => Math.max(l, idx + 1));
    pendingScroll.current = focus;
  }, [focus, focusSeq, byId, bundles]);
  // Reveal after the frame is laid out (never inside this commit, where a later scroll could undo it).
  useEffect(() => {
    const k = pendingScroll.current;
    if (!k) return;
    const raf = requestAnimationFrame(() => {
      const el = document.getElementById(`bundle-row-${k}`);
      if (el && pendingScroll.current === k) {
        el.scrollIntoView({ block: "center", behavior: "instant" as ScrollBehavior });
        pendingScroll.current = null;
      }
    });
    return () => cancelAnimationFrame(raf);
  });

  const r = narrow ? 3 : 3.6;
  const points: ScatterDatum[] = useMemo(
    () =>
      bundles
        .map((b) => ({
          key: b.observed_bundle_id,
          x: b.min_baseline_similarity,
          y: yMode === "novelty" ? b.ast_novelty_frac : logLikes(b),
          r: b.observed_bundle_id === focus ? r + 2 : r,
          color: modalityVar(b.v2_modality_scope),
          dim: !matchIds.has(b.observed_bundle_id),
          focus: b.observed_bundle_id === focus,
        }))
        .sort((a, b) => Number(b.dim) - Number(a.dim) || Number(a.focus) - Number(b.focus)),
    [bundles, yMode, matchIds, focus, r],
  );
  const xs = bundles.map((b) => b.min_baseline_similarity);
  const xd = paddedDomain(Math.min(...xs), Math.max(...xs), narrow ? 4 : 5, 0.02);
  const ys = bundles.map((b) => (yMode === "novelty" ? b.ast_novelty_frac : logLikes(b)));
  const yd = paddedDomain(Math.min(...ys), Math.max(...ys), 5, 0.03);
  const maxLikes = Math.max(...bundles.map((b) => b.max_likes));
  const likeTicks = [0, 10, 100, 1000, 10000, 100000]
    .filter((v) => v <= maxLikes)
    .map((v) => ({ v: Math.log10(v + 1), label: v >= 1000 ? `${v / 1000}k` : String(v) }));
  const shown = filtered.slice(0, limit);

  const toggle = <T,>(set: (f: (p: Set<T>) => Set<T>) => void, v: T) => {
    clearFocusParam();
    set((prev) => {
      const n = new Set(prev);
      if (n.has(v)) n.delete(v);
      else n.add(v);
      return n;
    });
  };
  const badFocus = focus && !byId.has(focus) ? focus : null;

  const ca = summary?.clean_arch_stats;
  return (
    <>
      {badFocus && <FocusNotice what="bundle" value={badFocus} onDismiss={() => clearFocusParam()} />}
      <Card id="bundles-slice-card" kicker="Exported slice vs corpus" title="Curated clean_arch bundles" unit="bundles">
        <SliceFigure
          exported={d.exported_count}
          total={d.total_clean_arch_bundles}
          unit="clean_arch bundles in corpus"
          totalLabel="a curated, non-random slice"
          testId="bundles-slice"
        />
        <p className="callout callout--provisional slice-note" data-testid="bundles-selection-note">
          <b>selection_note:</b> <InlineCode text={d.selection_note} />
        </p>
        <div className="stats">
          <Stat
            v={`${fmtInt(withCode)}`}
            label={
              <>
                bundles whose <code>primary_file_sha256</code> is in the {fmtInt(code?.exported_count ?? 0)} exported code files
              </>
            }
            testId="bundles-with-code"
          />
          <Stat
            v={fmtPct(pctOf(truncated, bundles.length), 2)}
            label={
              <>
                code-truncated in this slice ({fmtInt(truncated)}/{fmtInt(bundles.length)})
                {ca && (
                  <>
                    {" "}
                    vs {fmtPct(ca.code_truncated_pct)} across all {fmtInt(ca.bundles)} ({fmtInt(ca.code_truncated_bundles)})
                  </>
                )}
              </>
            }
            tone="warn"
          />
          <Stat v={fmtInt(count((b) => b.modality_changed))} label="modality changed v1 → v2" />
          <Stat v={fmtInt(zeroLikes)} label="zero-like bundles (plotted at log₁₀(0 + 1) = 0)" testId="bundles-zero-likes" />
        </div>
      </Card>

      <div className="filterbar bundle-filters" data-testid="bundle-filters">
        <div className="chip-row" role="group" aria-label="Filter by v2 modality scope">
          {MODALITIES.filter((s) => scopeCounts.has(s)).map((s) => (
            <button
              key={s}
              type="button"
              className={`filter-chip ${scopes.has(s) ? "is-on" : ""}`}
              aria-pressed={scopes.has(s)}
              onClick={() => toggle(setScopes, s)}
              data-testid="bundle-scope-chip"
              data-scope={s}
            >
              <ModalityChip scope={s} /> <span className="num filter-chip__n">{scopeCounts.get(s)}</span>
            </button>
          ))}
        </div>
        <div className="chip-row" role="group" aria-label="Boolean filters">
          {FLAGS.map((f) => (
            <button
              key={f}
              type="button"
              className={`toggle-pill ${flags.has(f) ? "is-on" : ""}`}
              aria-pressed={flags.has(f)}
              onClick={() => toggle(setFlags, f)}
              data-testid="bundle-flag"
              data-flag={f}
            >
              <code>{f}</code> <span className="num">{fmtInt(count((b) => b[f]))}</span>
            </button>
          ))}
          <button
            type="button"
            className={`toggle-pill toggle-pill--code ${hasCode ? "is-on" : ""}`}
            aria-pressed={hasCode}
            onClick={user(() => setHasCode((v) => !v))}
            disabled={!code}
            title="Derived, not a bundles.json field: primary_file_sha256 is one of the exported code files (linked into the Code Inspector)"
            data-testid="bundle-flag"
            data-flag="has_source_code"
          >
            <FileCode2 size={12} aria-hidden /> <code>has_source_code</code> <span className="num">{fmtInt(withCode)}</span>
          </button>
        </div>
        <label className="select">
          <span className="select__l">fit_status</span>
          <select value={fit} onChange={user((e: React.ChangeEvent<HTMLSelectElement>) => setFit(e.target.value))} data-testid="bundle-fit">
            <option value="">All ({fmtInt(fits.length)})</option>
            {fits.map(([f, n]) => (
              <option key={f} value={f}>
                {f} ({fmtInt(n)})
              </option>
            ))}
          </select>
        </label>
        <label className="select">
          <span className="select__l">sort (desc)</span>
          <select value={sort} onChange={user((e: React.ChangeEvent<HTMLSelectElement>) => setSort(e.target.value as SortKey))} data-testid="bundle-sort">
            {SORTS.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="search">
          <Search size={14} aria-hidden />
          <input
            value={q}
            onChange={user((e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value))}
            placeholder="Search repo, class, rare key…"
            aria-label="Search bundles"
            data-testid="bundle-search"
          />
        </label>
        {active && (
          <button type="button" className="reset-btn" onClick={user(reset)} data-testid="bundle-reset">
            <X size={12} aria-hidden /> Reset
          </button>
        )}
      </div>

      <Card
        id="bundle-scatter-card"
        kicker="Baseline similarity vs novelty / popularity"
        title={
          <>
            <code>min_baseline_similarity</code> × {yMode === "novelty" ? <code>ast_novelty_frac</code> : <code>log₁₀(max_likes + 1)</code>}
          </>
        }
        unit="bundles (curated slice)"
        actions={
          <Segmented<YMode>
            label="Y axis"
            value={yMode}
            onChange={setYMode}
            testId="bundle-y"
            options={[
              { value: "novelty", label: "ast_novelty_frac" },
              { value: "likes", label: "log₁₀(max_likes + 1)" },
            ]}
          />
        }
        footnote={
          yMode === "likes" ? (
            <>
              Y = log₁₀(max_likes + 1): the +1 keeps the <span className="num">{fmtInt(zeroLikes)}</span> zero-like bundles on the
              chart at 0 instead of −∞. Tick labels are like counts. Faded points are filtered out.
            </>
          ) : (
            <>Each point is one of the {fmtInt(bundles.length)} exported bundles, coloured by v2 modality scope. Faded points are filtered out.</>
          )
        }
      >
        <Scatter
          data={points}
          testId="bundle-scatter"
          ariaLabel={`Scatter of ${bundles.length} bundles`}
          x={{ ...xd, label: "min_baseline_similarity", fmt: trim }}
          y={{ ...yd, label: yMode === "novelty" ? "ast_novelty_frac" : "max_likes (log₁₀(x + 1))", fmt: trim, tickLabels: yMode === "likes" ? likeTicks : undefined }}
          tip={(key) => {
            const b = byId.get(key);
            return b ? <BundleTip b={b} y={yMode} /> : null;
          }}
          onSelect={(key) => {
            const b = byId.get(key);
            if (b) open({ kind: "bundle", item: b });
          }}
        />
        <div className="legend legend--wrap" aria-label="Legend: v2 modality scope">
          {MODALITIES.filter((s) => scopeCounts.has(s)).map((s) => (
            <span key={s} className="legend__i">
              <ModalityChip scope={s} />
            </span>
          ))}
        </div>
      </Card>

      <Card
        id="bundle-list"
        kicker="Bundle table"
        title={
          <span data-testid="bundle-count">
            {fmtInt(filtered.length)} of {fmtInt(bundles.length)} exported bundles
          </span>
        }
        unit="bundles"
      >
        {filtered.length === 0 ? (
          <p className="muted">No bundles match these filters.</p>
        ) : (
          <ExplorerTable label="Bundle table">
            <table className="data-table data-table--bundles" data-testid="bundle-table">
              <colgroup>
                <col />
                <col className="c-scope" />
                <col className="c-fit" />
                <col className="c-num" />
                <col className="c-num" />
                <col className="c-num" />
                <col className="c-flags" />
                <col className="c-src" />
              </colgroup>
              <thead>
                <tr>
                  <th>Representative repo</th>
                  <th>v2 scope</th>
                  <th>fit_status</th>
                  <th className="r">Likes</th>
                  <th className="r">Min base sim</th>
                  <th className="r">Novelty</th>
                  <th>Flags</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((b) => {
                  const c = codeBySha.get(b.primary_file_sha256);
                  return (
                    <tr
                      key={b.observed_bundle_id}
                      id={`bundle-row-${b.observed_bundle_id}`}
                      className={`clickable ${focus === b.observed_bundle_id ? "is-focus" : ""}`}
                      data-testid="bundle-row"
                      data-bundle={b.observed_bundle_id}
                      data-has-code={c ? "1" : "0"}
                      {...activate(() => open({ kind: "bundle", item: b }))}
                    >
                      <td className="wrap bundle-repo">
                        <code>{b.representative_repo_id}</code>
                        <div className="small muted">
                          {b.model_type ?? "—"} · {fmtInt(b.repo_count)} repos
                        </div>
                      </td>
                      <td>
                        <ModalityChip scope={b.v2_modality_scope} />
                        {b.modality_changed && <div className="small muted">v1 {b.v1_modality_scope}</div>}
                      </td>
                      <td>
                        <code className="small">{b.fit_status}</code>
                      </td>
                      <td className="r num">{fmtInt(b.max_likes)}</td>
                      <td className="r num">{fmtScore(b.min_baseline_similarity)}</td>
                      <td className="r num">{fmtScore(b.ast_novelty_frac)}</td>
                      <td className="flags-cell">
                        {b.has_custom_kernel && <span className="flag-chip">kernel</span>}
                        {b.is_code_truncated && <span className="flag-chip flag-chip--warn">truncated</span>}
                        {b.is_featured_ref && <span className="flag-chip">featured</span>}
                      </td>
                      <td>{c ? <ViewSourceButton code={c} compact /> : <span className="muted small">—</span>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ExplorerTable>
        )}
        {filtered.length > shown.length && (
          <button type="button" className="more-btn" onClick={() => setLimit((l) => l + PAGE * 2)} data-testid="bundle-more">
            Show more · <span className="num">{fmtInt(shown.length)}</span> of <span className="num">{fmtInt(filtered.length)}</span> shown
          </button>
        )}
      </Card>
    </>
  );
}
