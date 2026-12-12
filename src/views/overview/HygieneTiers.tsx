import type { CorpusSummary, HygieneTier } from "../../types/corpus";
import { fmtInt, fmtPct, pctOf } from "../../lib/format";
import { activate, BreakableId, Card, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { useInspector } from "../../state/inspector";
import { sum } from "./derive";

type Measure = "bundles" | "repos";

function tierColor(i: number, n: number): string {
  // Ordinal one-hue ramp: the cleanest tier is darkest.
  const t = n <= 1 ? 0 : i / (n - 1);
  return `color-mix(in oklab, var(--seq-hi) ${Math.round(100 - t * 75)}%, var(--seq-lo))`;
}

export function HygieneTiers({ s }: { s: CorpusSummary }) {
  const tiers = s.hygiene_tiers;
  const totals: Record<Measure, number> = {
    bundles: sum(tiers.map((t) => t.bundles)),
    repos: sum(tiers.map((t) => t.repos)),
  };
  const [ref, w] = useMeasure<HTMLDivElement>();
  const { tip, bind } = useTip();
  const { open } = useInspector();
  const inspect = (t: HygieneTier) =>
    open({ kind: "hygiene_tier", tier: t, totalBundles: totals.bundles, totalRepos: totals.repos });

  const labelW = 64;
  const barH = 22;
  const gap = 2;
  const rows: Measure[] = ["bundles", "repos"];
  const h = rows.length * 40;

  return (
    <Card
      id="hygiene"
      kicker="Fig. 2"
      title="Layer 3 hygiene tiers"
      unit={`bundles (${fmtInt(totals.bundles)} L3) · repos (${fmtInt(totals.repos)})`}
      footnote={
        <>
          Every Layer 3 bundle falls in exactly one tier; tiers sum to <span className="num">{fmtInt(totals.bundles)}</span>{" "}
          bundles and <span className="num">{fmtInt(totals.repos)}</span> repos. Only <code>clean_arch</code> feeds
          niches, mechanisms and code views.
        </>
      }
    >
      <div ref={ref} className="chart" data-testid="hygiene-chart">
        {w > 0 && (
          <svg width={w} height={h} role="img" aria-label="Hygiene tiers stacked bars">
            {rows.map((m, ri) => {
              const y = ri * 40 + 8;
              const span = w - labelW;
              let acc = labelW;
              return (
                <g key={m}>
                  <text className="row-label" x={0} y={y + barH / 2 + 4}>
                    {m}
                  </text>
                  {tiers.map((t, i) => {
                    const v = t[m];
                    const bw = Math.max(1, (v / totals[m]) * span - gap);
                    const x = acc;
                    acc += (v / totals[m]) * span;
                    const pct = pctOf(v, totals[m]);
                    return (
                      <g
                        key={t.tier}
                        className="mark"
                        aria-label={`${t.tier}: ${fmtInt(v)} ${m}, ${fmtPct(pct)}`}
                        {...activate(() => inspect(t))}
                        {...bind(() => (
                          <div>
                            <div className="tt-title">
                              <code>{t.tier}</code>
                            </div>
                            <div className="tt-row">
                              <span>{m}</span>
                              <b className="num">{fmtInt(v)}</b>
                            </div>
                            <div className="tt-row">
                              <span>share</span>
                              <b className="num">{fmtPct(pct)}</b>
                            </div>
                          </div>
                        ))}
                      >
                        <rect x={x} y={y} width={bw} height={barH} rx={2} style={{ fill: tierColor(i, tiers.length) }} />
                        {bw > 70 && (
                          <text className="seg-label num" x={x + 6} y={y + barH / 2 + 4}>
                            {fmtPct(pct, 1)}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <div className="table-wrap">
        <table className="data-table" data-testid="hygiene-table">
          <thead>
            <tr>
              <th>Tier</th>
              <th className="r">Bundles</th>
              <th className="r">% bundles</th>
              <th className="r">Repos</th>
              <th className="r">% repos</th>
            </tr>
          </thead>
          <tbody>
            {tiers.map((t, i) => (
              <tr key={t.tier} className="clickable" {...activate(() => inspect(t))}>
                <td>
                  <span className="tier-label">
                    <span className="swatch" style={{ background: tierColor(i, tiers.length) }} aria-hidden />
                    <code><BreakableId text={t.tier} /></code>
                  </span>
                </td>
                <td className="r num">{fmtInt(t.bundles)}</td>
                <td className="r num muted">{fmtPct(pctOf(t.bundles, totals.bundles))}</td>
                <td className="r num">{fmtInt(t.repos)}</td>
                <td className="r num muted">{fmtPct(pctOf(t.repos, totals.repos))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>Σ all L3</td>
              <td className="r num">{fmtInt(totals.bundles)}</td>
              <td className="r num muted">{fmtPct(100)}</td>
              <td className="r num">{fmtInt(totals.repos)}</td>
              <td className="r num muted">{fmtPct(100)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <Tooltip tip={tip} />
    </Card>
  );
}
