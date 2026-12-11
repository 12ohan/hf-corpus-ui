import type { ReactNode } from "react";
import { Tooltip, useMeasure, useMediaQuery, useTip } from "./primitives";
import { linear } from "../views/overview/scales";

export interface ScatterDatum {
  key: string;
  x: number;
  y: number;
  r: number;
  color: string;
  dim: boolean;
  focus?: boolean;
  /** Ringed and annotated (e.g. a value below zero). */
  flag?: boolean;
}

export interface ScatterAxis {
  d0: number;
  d1: number;
  ticks: number[];
  /** Optional explicit tick positions in data space with labels (overrides `ticks` labels). */
  tickLabels?: { v: number; label: string }[];
  label: string;
  fmt: (v: number) => string;
}

/**
 * Generic custom-SVG scatter. Points are drawn in the given order (callers put dimmed / large
 * marks first so small ones stay clickable). The y-domain is never clamped: if it crosses 0 a
 * labelled zero line is drawn and negative values sit visibly below it.
 */
export function Scatter({
  data,
  x,
  y,
  tip,
  onSelect,
  testId,
  ariaLabel,
  flagLabel,
  zeroLabel = "0",
}: {
  data: ScatterDatum[];
  x: ScatterAxis;
  y: ScatterAxis;
  tip: (key: string) => ReactNode;
  onSelect: (key: string) => void;
  testId: string;
  ariaLabel: string;
  flagLabel?: string;
  zeroLabel?: string;
}) {
  const [ref, w] = useMeasure<HTMLDivElement>();
  const narrow = useMediaQuery("(max-width: 720px)");
  const { tip: tipState, bind } = useTip();
  const H = narrow ? 300 : 380;
  const m = { l: narrow ? 40 : 50, r: 12, t: 24, b: 38 };
  const W = Math.max(w, 260);
  const sx = linear(x.d0, x.d1, m.l, W - m.r);
  const sy = linear(y.d0, y.d1, H - m.b, m.t);
  const zeroInside = y.d0 < 0 && y.d1 > 0;
  const xt = x.tickLabels ?? x.ticks.map((v) => ({ v, label: x.fmt(v) }));
  const yt = y.tickLabels ?? y.ticks.map((v) => ({ v, label: y.fmt(v) }));
  const flagged = data.filter((d) => d.flag);
  // Flag label sits right of the right-most flagged ring (or left of it near the right edge).
  const fRight = flagged.length ? Math.max(...flagged.map((d) => sx(d.x) + d.r + 6)) : 0;
  const fLeft = flagged.length ? Math.min(...flagged.map((d) => sx(d.x) - d.r - 6)) : 0;
  const flagOnLeft = fRight > W * 0.7;

  return (
    <div className="chart scatter" ref={ref} data-testid={testId}>
      {w > 0 && (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={ariaLabel}>
          <g className="sc-grid" aria-hidden>
            {yt.map((t) => (
              <g key={`y${t.v}`}>
                <line x1={m.l} x2={W - m.r} y1={sy(t.v)} y2={sy(t.v)} className="grid" />
                <text x={m.l - 6} y={sy(t.v)} dy="0.32em" textAnchor="end" className="axis-label num">
                  {t.label}
                </text>
              </g>
            ))}
            {xt.map((t) => (
              <g key={`x${t.v}`}>
                <line x1={sx(t.v)} x2={sx(t.v)} y1={m.t} y2={H - m.b} className="grid" />
                <text x={sx(t.v)} y={H - m.b + 14} textAnchor="middle" className="axis-label num">
                  {t.label}
                </text>
              </g>
            ))}
            <line x1={m.l} x2={W - m.r} y1={H - m.b} y2={H - m.b} className="sc-axis" />
            <line x1={m.l} x2={m.l} y1={m.t} y2={H - m.b} className="sc-axis" />
            <text x={m.l} y={12} className="axis-title">
              ↑ {y.label}
            </text>
            <text x={W - m.r} y={H - 4} textAnchor="end" className="axis-title">
              {x.label} →
            </text>
          </g>
          {zeroInside && (
            <g className="sc-zero">
              <line x1={m.l} x2={W - m.r} y1={sy(0)} y2={sy(0)} data-testid="scatter-zero" data-y={sy(0)} />
            </g>
          )}
          <g className="sc-pts">
            {data.map((d) => (
              <circle
                key={d.key}
                cx={sx(d.x)}
                cy={sy(d.y)}
                r={d.r}
                className={`sc-pt ${d.dim ? "is-dim" : ""} ${d.focus ? "is-focus" : ""}`}
                style={{ fill: d.dim ? undefined : d.color }}
                data-testid="scatter-point"
                data-key={d.key}
                data-x={d.x}
                data-y={d.y}
                data-dim={d.dim ? "1" : "0"}
                onClick={() => onSelect(d.key)}
                {...bind(() => tip(d.key))}
              />
            ))}
          </g>
          {zeroInside && (
            <text x={W - m.r - 2} y={sy(0) - 4} textAnchor="end" className="sc-zero__l">
              {zeroLabel}
            </text>
          )}
          {flagged.length > 0 && (
            <g className="sc-flag" aria-hidden>
              {flagged.map((d) => (
                <circle key={d.key} cx={sx(d.x)} cy={sy(d.y)} r={d.r + 4} className="sc-flag__ring" data-testid="scatter-flag" />
              ))}
              {flagLabel && (
                <text
                  x={flagOnLeft ? fLeft : fRight}
                  y={zeroInside ? (sy(0) + sy(y.d0)) / 2 : sy(flagged[0].y)}
                  dy="0.35em"
                  textAnchor={flagOnLeft ? "end" : "start"}
                  className="sc-flag__l"
                  data-testid="scatter-flag-label"
                >
                  {flagLabel}
                </text>
              )}
            </g>
          )}
        </svg>
      )}
      <Tooltip tip={tipState} />
    </div>
  );
}

/** Horizontal stacked bar for a categorical breakdown (2px surface gaps between segments). */
export function StackBar({
  parts,
  total,
  testId,
  height = 14,
}: {
  parts: { key: string; value: number; color: string; label: string }[];
  total: number;
  testId?: string;
  height?: number;
}) {
  const [ref, w] = useMeasure<HTMLDivElement>();
  const { tip, bind } = useTip();
  let acc = 0;
  const gap = 2;
  const W = Math.max(w, 120);
  const n = parts.filter((p) => p.value > 0).length;
  const usable = W - gap * Math.max(0, n - 1);
  return (
    <div className="stackbar" ref={ref} data-testid={testId}>
      {w > 0 && (
        <svg width={W} height={height} viewBox={`0 0 ${W} ${height}`} role="img" aria-label={parts.map((p) => `${p.label} ${p.value}`).join(", ")}>
          {parts
            .filter((p) => p.value > 0)
            .map((p, i) => {
              const segW = Math.max(1, (p.value / total) * usable);
              const x0 = acc + i * gap;
              acc += segW;
              return (
                <rect
                  key={p.key}
                  x={x0}
                  y={0}
                  width={segW}
                  height={height}
                  rx={i === 0 || i === n - 1 ? 3 : 0}
                  style={{ fill: p.color }}
                  data-testid="stackbar-seg"
                  data-key={p.key}
                  data-value={p.value}
                  {...bind(() => (
                    <>
                      <div className="tt-title">{p.label}</div>
                      <div className="tt-row">
                        <span>{p.value.toLocaleString("en-US")}</span>
                        <b>{((p.value / total) * 100).toFixed(1)}%</b>
                      </div>
                    </>
                  ))}
                />
              );
            })}
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}
