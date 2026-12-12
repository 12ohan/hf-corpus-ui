import { useState } from "react";
import type { CorpusSummary, RowProvenance, YearlyAuditRow } from "../../types/corpus";
import { fmtCompact, fmtCompactM, fmtInt, fmtPct, pctOf } from "../../lib/format";
import { activate, Card, focusShowsHover, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { useInspector } from "../../state/inspector";
import { linear, niceTicks } from "./scales";
import { hubStage, sum } from "./derive";

/* ─────────────── (A) Yearly growth + temporal anomalies ─────────────── */

function YearlyPanel({ s }: { s: CorpusSummary }) {
  const rows = s.yearly_audit;
  const [ref, w] = useMeasure<HTMLDivElement>();
  const { tip, bind } = useTip();
  const { open } = useInspector();
  const H = 210;
  const left = 44;
  const top = 18;
  const bottom = H - 22;
  const { ticks, top: yTop } = niceTicks(Math.max(...rows.map((r) => r.total_models)), 4);
  const sy = linear(0, yTop, bottom, top);
  const band = (w - left) / rows.length;
  const bw = Math.min(54, band * 0.62);
  const totalEpoch = sum(rows.map((r) => r.epoch_20220302_models));
  const totalCam = sum(rows.map((r) => r.created_after_modified));
  const totalDaily = sum(rows.map((r) => r.daily_only_missing_l0));

  return (
    <Card
      id="audit-yearly"
      kicker="A · Temporal audit"
      title="Hub models created per year, with timestamp anomalies"
      unit="models (Hub rows)"
      footnote={
        <>
          The orange overlay marks the <code>2022-03-02</code> backfill epoch (<span className="num">{fmtInt(totalEpoch)}</span>{" "}
          models share one creation date). <code>createdAt &gt; lastModified</code>:{" "}
          <span className="num">{fmtInt(totalCam)}</span> rows. Daily-API rows absent from L0:{" "}
          <span className="num">{fmtInt(totalDaily)}</span>.
        </>
      }
    >
      <div ref={ref} className="chart" data-testid="yearly-chart">
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label="Models per year">
            {ticks.map((t) => (
              <g key={t}>
                <line className="grid" x1={left} x2={w} y1={sy(t)} y2={sy(t)} />
                <text className="axis-label" x={left - 6} y={sy(t) + 3} textAnchor="end">
                  {fmtCompact(t)}
                </text>
              </g>
            ))}
            {rows.map((r: YearlyAuditRow, i) => {
              const cx = left + band * i + band / 2;
              const x = cx - bw / 2;
              const yT = sy(r.total_models);
              const yE = sy(r.epoch_20220302_models);
              return (
                <g
                  key={r.year}
                  className="mark"
                  data-testid="yearly-bar"
                  aria-label={`${r.year}: ${fmtInt(r.total_models)} models`}
                  {...activate(() => open({ kind: "yearly", row: r }))}
                  {...bind(() => (
                    <div>
                      <div className="tt-title num">{r.year}</div>
                      <div className="tt-row">
                        <span>total models</span>
                        <b className="num">{fmtInt(r.total_models)}</b>
                      </div>
                      <div className="tt-row">
                        <span>2022-03-02 epoch</span>
                        <b className="num">{fmtInt(r.epoch_20220302_models)}</b>
                      </div>
                      <div className="tt-row">
                        <span>createdAt &gt; lastModified</span>
                        <b className="num">{fmtInt(r.created_after_modified)}</b>
                      </div>
                      <div className="tt-row">
                        <span>daily-only, missing L0</span>
                        <b className="num">{fmtInt(r.daily_only_missing_l0)}</b>
                      </div>
                    </div>
                  ))}
                >
                  <rect className="hit" x={left + band * i} y={top} width={band} height={bottom - top} />
                  <rect className="bar bar--soft" x={x} y={yT} width={bw} height={bottom - yT} rx={3} />
                  {r.epoch_20220302_models > 0 && (
                    <rect className="bar bar--anomaly" x={x} y={yE} width={bw} height={bottom - yE} rx={2} />
                  )}
                  <text className="axis-label num" x={cx} y={H - 6} textAnchor="middle">
                    {r.year}
                  </text>
                  <text className="row-meta num" x={cx} y={yT - 4} textAnchor="middle" data-testid="yearly-label">
                    {fmtCompactM(r.total_models)}
                  </text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="table-wrap">
        <table className="data-table data-table--compact" data-testid="yearly-table">
          <thead>
            <tr>
              <th>Year</th>
              <th className="r" title="epoch_20220302_models">2022-03-02 epoch</th>
              <th className="r" title="created_after_modified">created &gt; modified</th>
              <th className="r" title="daily_only_missing_l0">daily-only</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.year}>
                <td className="num">{r.year}</td>
                <td className={`r num ${r.epoch_20220302_models > 0 ? "hot" : "muted"}`}>{fmtInt(r.epoch_20220302_models)}</td>
                <td className={`r num ${pctOf(r.created_after_modified, r.total_models) > 1 ? "hot" : ""}`}>
                  {fmtInt(r.created_after_modified)}
                </td>
                <td className={`r num ${pctOf(r.daily_only_missing_l0, r.total_models) > 1 ? "hot" : "muted"}`}>
                  {fmtInt(r.daily_only_missing_l0)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Tooltip tip={tip} />
    </Card>
  );
}

/* ─────────────── (B) README collider ─────────────── */

function ColliderPanel({ s }: { s: CorpusSummary }) {
  const rows = s.yearly_audit;
  const [ref, w] = useMeasure<HTMLDivElement>();
  const [hi, setHi] = useState<number | null>(null);
  const { tip, bind } = useTip();
  const { open } = useInspector();
  const H = 230;
  const left = 36;
  // Reserve space for "untagged", a two-decimal percentage and the gap from the dot.
  const right = 108;
  const top = 16;
  const bottom = H - 24;
  const sx = linear(0, rows.length - 1, left + 10, w - right);
  const sy = linear(0, 100, bottom, top);
  const series = [
    { key: "readme_pct_tagged_l0" as const, label: "tagged", cls: "line--a" },
    { key: "readme_pct_untagged_l0" as const, label: "untagged", cls: "line--b" },
  ];
  const path = (k: (typeof series)[number]["key"]) => rows.map((r, i) => `${i ? "L" : "M"}${sx(i)},${sy(r[k])}`).join(" ");
  const gap = `${rows.map((r, i) => `${i ? "L" : "M"}${sx(i)},${sy(r.readme_pct_tagged_l0)}`).join(" ")} ${[...rows]
    .map((r, i) => ({ r, i }))
    .reverse()
    .map(({ r, i }) => `L${sx(i)},${sy(r.readme_pct_untagged_l0)}`)
    .join(" ")} Z`;
  const last = rows[rows.length - 1];
  const endA = sy(last.readme_pct_tagged_l0);
  const endB = sy(last.readme_pct_untagged_l0);

  return (
    <Card
      id="audit-collider"
      kicker="B · Selection collider"
      title="README presence: pipeline-tagged vs untagged L0 models"
      unit="% of models per year"
      footnote={
        <>
          <code>readme_pct_tagged_l0</code> reaches{" "}
          <span className="num">{fmtPct(rows[rows.length - 2].readme_pct_tagged_l0)}</span> /{" "}
          <span className="num">{fmtPct(last.readme_pct_tagged_l0)}</span> in{" "}
          <span className="num">
            {rows[rows.length - 2].year}–{last.year}
          </span>{" "}
          while untagged falls to <span className="num">{fmtPct(last.readme_pct_untagged_l0)}</span>. Conditioning on{" "}
          <code>pipeline_tag</code> selects for documented repos — a collider, not a trend in documentation.
        </>
      }
    >
      <div className="legend" aria-hidden>
        <span className="legend__i">
          <span className="legend__sw line--a" /> tagged
        </span>
        <span className="legend__i">
          <span className="legend__sw line--b" /> untagged
        </span>
      </div>
      <div ref={ref} className="chart" data-testid="collider-chart">
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label="README presence tagged versus untagged">
            {[0, 25, 50, 75, 100].map((t) => (
              <g key={t}>
                <line className="grid" x1={left} x2={w - right} y1={sy(t)} y2={sy(t)} />
                <text className="axis-label" x={left - 6} y={sy(t) + 3} textAnchor="end">
                  {t}%
                </text>
              </g>
            ))}
            <path d={gap} className="gap-fill" />
            {hi !== null && <line className="crosshair" x1={sx(hi)} x2={sx(hi)} y1={top} y2={bottom} />}
            {series.map((sr) => (
              <path key={sr.key} d={path(sr.key)} className={`line ${sr.cls}`} />
            ))}
            {series.map((sr) =>
              rows.map((r, i) => (
                <circle key={`${sr.key}-${r.year}`} cx={sx(i)} cy={sy(r[sr.key])} r={hi === i ? 5 : 3.5} className={`dot ${sr.cls}`} />
              )),
            )}
            <text className="end-label" x={w - right + 8} y={Math.min(endA, endB - 14) + 4} data-testid="collider-end">
              tagged {fmtPct(last.readme_pct_tagged_l0)}
            </text>
            <text className="end-label" x={w - right + 8} y={Math.max(endB, endA + 14) + 4} data-testid="collider-end">
              untagged {fmtPct(last.readme_pct_untagged_l0)}
            </text>
            {rows.map((r, i) => (
              <g key={r.year}>
                <text className="axis-label num" x={sx(i)} y={H - 6} textAnchor="middle">
                  {r.year}
                </text>
                <rect
                  className="hit"
                  data-testid="collider-col"
                  x={sx(i) - (sx(1) - sx(0)) / 2}
                  y={top}
                  width={sx(1) - sx(0)}
                  height={bottom - top}
                  aria-label={`${r.year}: tagged ${fmtPct(r.readme_pct_tagged_l0)}, untagged ${fmtPct(r.readme_pct_untagged_l0)}`}
                  {...activate(() => open({ kind: "yearly", row: r }))}
                  {...(() => {
                    const b = bind(() => (
                      <div>
                        <div className="tt-title num">{r.year}</div>
                        <div className="tt-row">
                          <span>tagged</span>
                          <b className="num">{fmtPct(r.readme_pct_tagged_l0)}</b>
                        </div>
                        <div className="tt-row">
                          <span>untagged</span>
                          <b className="num">{fmtPct(r.readme_pct_untagged_l0)}</b>
                        </div>
                        <div className="tt-row">
                          <span>gap</span>
                          <b className="num">{(r.readme_pct_tagged_l0 - r.readme_pct_untagged_l0).toFixed(2)} pp</b>
                        </div>
                      </div>
                    ));
                    return {
                      onPointerMove: (e: React.PointerEvent<Element>) => {
                        if (e.pointerType === "mouse") setHi(i);
                        b.onPointerMove(e);
                      },
                      onPointerLeave: () => {
                        setHi(null);
                        b.onPointerLeave();
                      },
                      onFocus: (e: React.FocusEvent<Element>) => {
                        if (focusShowsHover()) setHi(i);
                        b.onFocus(e);
                      },
                      onBlur: () => {
                        setHi(null);
                        b.onBlur();
                      },
                    };
                  })()}
                />
              </g>
            ))}
          </svg>
        )}
      </div>
      <Tooltip tip={tip} />
    </Card>
  );
}

/* ─────────────── (C) Row provenance heatmap ─────────────── */

const PROV_COLS: { key: keyof RowProvenance; label: string }[] = [
  { key: "has_mlx_nonnull_pct", label: "has_mlx" },
  { key: "repo_sha_nonnull_pct", label: "repo_sha" },
  { key: "gated_nonnull_pct", label: "gated" },
  { key: "pipeline_tag_nonnull_pct", label: "pipeline_tag" },
  { key: "param_total_nonnull_pct", label: "param_total" },
];

function ProvenancePanel({ s }: { s: CorpusSummary }) {
  const rows = s.row_provenance;
  const { open } = useInspector();
  const { tip, bind } = useTip();
  const rowsSum = sum(rows.map((r) => r.rows));
  const hub = hubStage(s).repos;
  const hso = rows.find((r) => r.row_source === "hub_stats_only") ?? rows[0];
  const daily = rows.find((r) => r.row_source === "daily_only_new") ?? rows[rows.length - 1];
  const cell = (v: number) => `color-mix(in oklab, var(--seq-hi) ${Math.round(v)}%, var(--seq-zero))`;
  return (
    <Card
      id="audit-provenance"
      kicker="C · Row provenance"
      title="Column completeness by row source"
      unit="% non-null · rows"
      footnote={
        <>
          <code>has_mlx</code> is non-null for only <span className="num">{fmtPct(hso.has_mlx_nonnull_pct)}</span> of{" "}
          <code>{hso.row_source}</code> rows vs <span className="num">{fmtPct(daily.has_mlx_nonnull_pct)}</span> for{" "}
          <code>{daily.row_source}</code> (<span className="num">{fmtInt(daily.rows)}</span> rows) — a SQL <code>NULL</code> that means “not fetched”, not “false”. <code>repo_sha</code> and{" "}
          <code>gated</code> exist only for daily-API rows. Row sources sum to{" "}
          <span className="num" data-testid="prov-sum">
            {fmtInt(rowsSum)}
          </span>{" "}
          vs <span className="num">{fmtInt(hub)}</span> in the funnel (Δ <span className="num">{fmtInt(rowsSum - hub)}</span>{" "}
          rows).
        </>
      }
    >
      <div className="heat" role="group" aria-label="Row provenance completeness" data-testid="provenance-heatmap">
        <div className="heat__row heat__row--head">
          <div className="heat__rh">
            row_source
          </div>
          {PROV_COLS.map((c) => (
            <div key={c.key} className={`heat__ch ${c.key === "has_mlx_nonnull_pct" ? "is-focus" : ""}`} >
              {c.label.replace(/_/g, "_\u200b")}
            </div>
          ))}
        </div>
        {rows.map((r) => (
          <div key={r.row_source} className="heat__row">
            <button
              type="button"
              className="heat__rh heat__rh--btn"
              onClick={() => open({ kind: "provenance", row: r, rowsSum, hub })}
            >
              <code>{r.row_source}</code>
              <span className="num muted small">{fmtInt(r.rows)} rows</span>
            </button>
            {PROV_COLS.map((c) => {
              const v = r[c.key] as number;
              return (
                <div
                  key={c.key}
                  className={`heat__cell ${v >= 60 ? "is-dark" : ""} ${c.key === "has_mlx_nonnull_pct" ? "is-focus" : ""}`}
                  style={{ background: cell(v) }}
                  data-testid="heat-cell"
                  aria-label={`${r.row_source} ${c.label}: ${fmtPct(v)}`}
                  {...activate(() => open({ kind: "provenance", row: r, rowsSum, hub }))}
                  {...bind(() => (
                    <div>
                      <div className="tt-title">
                        <code>{r.row_source}</code>
                      </div>
                      <div className="tt-row">
                        <span>{c.label} non-null</span>
                        <b className="num">{fmtPct(v)}</b>
                      </div>
                      <div className="tt-row">
                        <span>rows</span>
                        <b className="num">{fmtInt(r.rows)}</b>
                      </div>
                    </div>
                  ))}
                >
                  <span className="num">{fmtPct(v)}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="heat-scale" aria-hidden>
        <span className="num">0%</span>
        <span className="heat-scale__bar" />
        <span className="num">100% non-null</span>
      </div>
      <Tooltip tip={tip} />
    </Card>
  );
}

/* ─────────────── (D) AG-2 acquisition blind spot ─────────────── */

function Meter({
  id,
  label,
  num,
  den,
  pct,
  numLabel,
  denLabel,
  note,
}: {
  id: string;
  label: string;
  num: number;
  den: number;
  pct: number;
  numLabel: string;
  denLabel: string;
  note?: React.ReactNode;
}) {
  return (
    <div className="meter" data-testid={`meter-${id}`}>
      <div className="meter__head">
        <span className="meter__label">{label}</span>
        <span className="meter__pct num">{fmtPct(pct)}</span>
      </div>
      <div className="meter__track" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
        <div className="meter__fill" style={{ width: `${Math.min(100, pct)}%` }} />
      </div>
      <div className="meter__frac num">
        {fmtInt(num)} {numLabel} / {fmtInt(den)} {denLabel}
      </div>
      {note && <div className="meter__note">{note}</div>}
    </div>
  );
}

function BlindSpotPanel({ s }: { s: CorpusSummary }) {
  const a = s.acquisition_audit_ag2;
  const rb = a.regex_blind_spot;
  const cap = a.author_file_cap_suppression;
  const ca = s.clean_arch_stats;
  return (
    <Card
      id="audit-ag2"
      kicker="D · AG-2 acquisition audit"
      title="Acquisition blind spots & truncation"
      unit="repos · repo files · bundles"
      footnote={
        <>
          These are known, measured omissions in what the corpus could see. Percentages are read from the snapshot; the
          fractions beneath each bar show the exact numerator and denominator.
        </>
      }
    >
      <div className="meters">
        <Meter
          id="missed"
          label="Weight-bearing .py repos missed completely by filename regex"
          num={rb.weight_bearing_missed_completely}
          den={rb.weight_bearing_py_repos}
          pct={rb.weight_bearing_missed_pct}
          numLabel="missed"
          denLabel="weight-bearing .py repos"
          note={
            <>
              of <span className="num">{fmtInt(rb.py_repos_total)}</span> .py-bearing repos in total
            </>
          }
        />
        <Meter
          id="unmatched"
          label="Weight-bearing repos with ≥1 unmatched .py file"
          num={rb.weight_bearing_with_unmatched_py}
          den={rb.weight_bearing_py_repos}
          pct={rb.weight_bearing_with_unmatched_pct}
          numLabel="with unmatched"
          denLabel="weight-bearing"
        />
        <Meter
          id="authorcap"
          label={`Author-cap suppression (max_per_author_file = ${cap.max_per_author_file})`}
          num={cap.suppressed_repo_files}
          den={cap.total_matched_repo_files}
          pct={cap.suppressed_pct}
          numLabel="suppressed"
          denLabel="matched repo files"
          note={
            <>
              <span className="num">{fmtInt(cap.pairs_exceeding_cap)}</span> of{" "}
              <span className="num">{fmtInt(cap.total_author_filename_pairs)}</span> author×filename pairs exceed the cap
            </>
          }
        />
        <Meter
          id="truncated"
          label="clean_arch bundles with truncated code"
          num={ca.code_truncated_bundles}
          den={ca.bundles}
          pct={ca.code_truncated_pct}
          numLabel="truncated"
          denLabel="clean_arch bundles"
        />
      </div>
    </Card>
  );
}

export function AuditGrid({ s }: { s: CorpusSummary }) {
  return (
    <div className="audit-grid" data-testid="audit-grid">
      <YearlyPanel s={s} />
      <ColliderPanel s={s} />
      <ProvenancePanel s={s} />
      <BlindSpotPanel s={s} />
    </div>
  );
}
