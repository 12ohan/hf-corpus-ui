import { useMemo, useState } from "react";
import type { CorpusSummary, TaskSkewRow } from "../../types/corpus";
import { fmtCompact, fmtInt, fmtPct, fmtPct2, fmtRatio, pctOf } from "../../lib/format";
import { activate, Card, Segmented, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { useInspector } from "../../state/inspector";
import { linear, niceTicks } from "./scales";

type MetricKey = "bundle_enrichment_ratio" | "repo_enrichment_ratio" | "has_py_rate_pct" | "collection_capture_of_py_pct";
type SortKey = "metric" | "volume";

interface MetricDef {
  key: MetricKey;
  label: string;
  short: string;
  kind: "ratio" | "pct";
  lens: string;
  unit: string;
  explain: string;
}

const METRICS: MetricDef[] = [
  {
    key: "bundle_enrichment_ratio",
    label: "Per-Bundle Ratio",
    short: "bundle ratio",
    kind: "ratio",
    lens: "Filter bias",
    unit: "ratio (clean_arch bundle share ÷ Hub share)",
    explain: "Share of clean_arch bundles relative to share of Hub repos. 1.0× = represented in proportion.",
  },
  {
    key: "repo_enrichment_ratio",
    label: "Per-Repo Ratio",
    short: "repo ratio",
    kind: "ratio",
    lens: "Filter bias",
    unit: "ratio (clean_arch repo share ÷ Hub share)",
    explain: "Share of clean_arch repos relative to share of Hub repos. 1.0× = represented in proportion.",
  },
  {
    key: "has_py_rate_pct",
    label: "Hub .py Rate",
    short: "P(has_py)",
    kind: "pct",
    lens: "Hub reality",
    unit: "% of Hub repos in tag",
    explain: "P(has_py): fraction of the tag's Hub repos that contain any .py file — a property of the Hub, not of our filters.",
  },
  {
    key: "collection_capture_of_py_pct",
    label: "L1 Capture Rate",
    short: "P(collected | has_py)",
    kind: "pct",
    lens: "Collection bias",
    unit: "% of .py-bearing repos",
    explain: "P(collected | has_py): collected-ok repos ÷ repos with .py — how much of the Hub's code our Layer 1 acquisition captured.",
  },
];

function fmtMetric(def: MetricDef, v: number) {
  return def.kind === "ratio" ? fmtRatio(v) : fmtPct(v);
}

export function TaskSkewChart({ s }: { s: CorpusSummary }) {
  const [metric, setMetric] = useState<MetricKey>("bundle_enrichment_ratio");
  const [sort, setSort] = useState<SortKey>("metric");
  const [ref, w] = useMeasure<HTMLDivElement>();
  const { tip, bind } = useTip();
  const { open } = useInspector();
  const def = METRICS.find((m) => m.key === metric)!;

  const rows = useMemo(() => {
    const r = [...s.task_skew];
    r.sort((a, b) => (sort === "metric" ? b[metric] - a[metric] : b.hub_repos - a.hub_repos));
    return r;
  }, [s.task_skew, metric, sort]);

  const maxVal = Math.max(...rows.map((r) => r[metric]));
  const over100 = def.kind === "pct" ? rows.filter((r) => r[metric] > 100) : [];
  const ref1 = def.kind === "ratio" ? 1 : 100;

  const narrow = w < 640;
  // One tick computation drives both the domain and the ticks, so no tick can fall outside the axis.
  const lin = niceTicks(maxVal, narrow ? 3 : 5);
  // Percent metrics: x-axis always reaches at least 100% and extends to the max value — never clips.
  const domainTop = def.kind === "pct" ? Math.max(100, maxVal) : lin.top;
  const labelW = narrow ? 0 : 196;
  const volW = narrow ? 0 : 64;
  const x0 = labelW;
  const valueRoom = 62;
  const x1 = Math.max(x0 + 60, w - volW - valueRoom);
  const sx = linear(0, domainTop, x0, x1);
  const rowH = narrow ? 34 : 24;
  const top = 22;
  const axisH = 22;
  const h = top + rows.length * rowH + axisH;
  const ticks = def.kind === "pct" ? [0, 25, 50, 75, 100].filter((t) => !narrow || t % 50 === 0) : lin.ticks;

  // Coverage of the tag table vs the corpus totals (rows are the top tags + `untagged`, not every tag).
  const hasUntagged = s.task_skew.some((r) => r.pipeline_tag === "untagged");
  const nTags = s.task_skew.length - (hasUntagged ? 1 : 0);
  const title = `Task skew decomposition: top ${fmtInt(nTags)} pipeline tags${hasUntagged ? " + untagged" : ""}`;
  const hubTotal = s.funnel[0].repos;
  const hubCovered = s.task_skew.reduce((a, r) => a + r.hub_repos, 0);
  const caBundles = s.task_skew.reduce((a, r) => a + r.clean_arch_bundles, 0);
  const caRepos = s.task_skew.reduce((a, r) => a + r.clean_arch_repos, 0);

  return (
    <Card
      id="task-skew"
      kicker="Fig. 3"
      title={<span data-testid="skew-title">{title}</span>}
      unit={def.unit}
      actions={
        <div className="actions-row">
          <Segmented<MetricKey>
            label="Task skew metric"
            value={metric}
            onChange={setMetric}
            testId="skew-metric"
            options={METRICS.map((m) => ({
              value: m.key,
              label: (
                <>
                  <span className="seg__lens">{m.lens}</span> {m.label}
                </>
              ),
            }))}
          />
          <Segmented<SortKey>
            label="Sort rows"
            value={sort}
            onChange={setSort}
            testId="skew-sort"
            options={[
              { value: "metric", label: "Sort: metric" },
              { value: "volume", label: "Sort: Hub volume" },
            ]}
          />
        </div>
      }
      footnote={
        <>
          <span className="lens-note">
            <b>{def.lens}</b> · <code>{def.key}</code> — {def.explain}
          </span>
          {def.kind === "ratio" && <> Dashed line marks 1.0× (proportional representation); filled bars are enriched, hollow bars depleted.</>}
          {def.kind === "pct" && <> Dashed line marks 100%.</>}{" "}
          <span data-testid="skew-coverage">
            Coverage: these {fmtInt(s.task_skew.length)} rows hold <span className="num">{fmtInt(hubCovered)}</span> of{" "}
            <span className="num">{fmtInt(hubTotal)}</span> Hub repos (<span className="num">{fmtPct2(pctOf(hubCovered, hubTotal))}</span>
            ), <span className="num">{fmtInt(caBundles)}</span> of <span className="num">{fmtInt(s.clean_arch_stats.bundles)}</span>{" "}
            <code>clean_arch</code> bundles (<span className="num">{fmtPct2(pctOf(caBundles, s.clean_arch_stats.bundles))}</span>) and{" "}
            <span className="num">{fmtInt(caRepos)}</span> of <span className="num">{fmtInt(s.clean_arch_stats.repos)}</span>{" "}
            <code>clean_arch</code> repos (<span className="num">{fmtPct2(pctOf(caRepos, s.clean_arch_stats.repos))}</span>); the
            remaining tags are not in the table.
          </span>
          {over100.length > 0 && (
            <span className="footnote-warn" data-testid="skew-over100">
              {" "}
              † Axis extended to {fmtPct(domainTop)} so no bar is clipped:{" "}
              {over100.map((r, i) => (
                <span key={r.pipeline_tag}>
                  {i > 0 && ", "}
                  <code>{r.pipeline_tag}</code> = {fmtPct(r[metric])} ({fmtInt(r.collected_ok_repos)} collected vs{" "}
                  {fmtInt(r.has_py_repos)} with .py — counts come from different sources and are not strictly nested)
                </span>
              ))}
              .
            </span>
          )}
        </>
      }
    >
      <div ref={ref} className="chart" data-testid="skew-chart" data-metric={metric} data-sort={sort}>
        {w > 0 && (
          <svg width={w} height={h} role="img" aria-label={`Task skew by ${def.label}`}>
            {!narrow && (
              <text className="axis-title" x={w} y={12} textAnchor="end">
                Hub repos
              </text>
            )}
            {ticks.map((t) => (
              <g key={t}>
                <line className="grid" x1={sx(t)} x2={sx(t)} y1={top} y2={h - axisH + 2} />
                <text className="axis-label" x={sx(t)} y={h - 6} textAnchor={t === 0 && sx(t) < 16 ? "start" : "middle"}>
                  {def.kind === "ratio" ? `${t}×` : `${t}%`}
                </text>
              </g>
            ))}
            <line className="ref-line" x1={sx(ref1)} x2={sx(ref1)} y1={top - 4} y2={h - axisH + 2} data-testid="skew-refline" />
            <text className="ref-label" x={sx(ref1) + 3} y={top - 6} data-testid="skew-reflabel">
              {def.kind === "ratio" ? "1.0×" : "100%"}
            </text>
            {rows.map((r: TaskSkewRow, i) => {
              const v = r[metric];
              const y = top + i * rowH;
              const barY = narrow ? y + 14 : y + 5;
              const barH = narrow ? 12 : 14;
              const end = sx(v);
              const enriched = def.kind === "ratio" ? v >= 1 : true;
              // Line up depleted values just beyond the guide so it never bisects a number.
              const valueX = (enriched ? end : sx(ref1)) + 5;
              const isOver = def.kind === "pct" && v > 100;
              const labelInside = end + valueRoom > (narrow ? w : x1 + valueRoom) && end - x0 > 60;
              return (
                <g
                  key={r.pipeline_tag}
                  className="mark-row"
                  data-testid="skew-row"
                  data-tag={r.pipeline_tag}
                  aria-label={`${r.pipeline_tag}: ${fmtMetric(def, v)}`}
                  {...activate(() => open({ kind: "task_skew", row: r }))}
                  {...bind(() => (
                    <div>
                      <div className="tt-title">
                        <code>{r.pipeline_tag}</code>
                      </div>
                      <div className="tt-row">
                        <span>{def.short}</span>
                        <b className="num">{fmtMetric(def, v)}</b>
                      </div>
                      <div className="tt-row">
                        <span>Hub repos</span>
                        <b className="num">{fmtInt(r.hub_repos)}</b>
                      </div>
                      <div className="tt-row">
                        <span>clean_arch bundles</span>
                        <b className="num">{fmtInt(r.clean_arch_bundles)}</b>
                      </div>
                    </div>
                  ))}
                >
                  <rect className="hit" x={0} y={y} width={w} height={rowH} />
                  {narrow && <rect className="skew-caption-bg" x={0} y={y - 2} width={w} height={14} />}
                  {narrow ? (
                    <text className="row-label mono halo" x={0} y={y + 10}>
                      {r.pipeline_tag}
                      <tspan className="muted-t"> · {fmtCompact(r.hub_repos)} Hub</tspan>
                    </text>
                  ) : (
                    <text className="row-label mono" x={x0 - 8} y={barY + barH / 2 + 4} textAnchor="end">
                      {r.pipeline_tag}
                    </text>
                  )}
                  <rect
                    className={`bar ${enriched ? "" : "bar--hollow"} ${isOver ? "bar--over" : ""}`}
                    x={x0}
                    y={barY}
                    width={Math.max(1, end - x0)}
                    height={barH}
                    rx={2}
                  />
                  <text
                    className={`row-value num halo ${labelInside ? "row-value--inside" : ""}`}
                    x={labelInside ? end - 4 : valueX}
                    y={barY + barH / 2 + 4}
                    textAnchor={labelInside ? "end" : "start"}
                    data-testid="skew-value"
                  >
                    {fmtMetric(def, v)}
                    {isOver ? " †" : ""}
                  </text>
                  {!narrow && (
                    <text className="row-meta num" x={w} y={barY + barH / 2 + 4} textAnchor="end">
                      {fmtCompact(r.hub_repos)}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <Tooltip tip={tip} />
    </Card>
  );
}
