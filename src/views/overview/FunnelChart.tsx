import { useMemo, useState, type ReactNode } from "react";
import type { CorpusSummary } from "../../types/corpus";
import { fmtCompact, fmtInt, fmtPct, fmtPct2, plain } from "../../lib/format";
import { funnelTransitions, nestedSummary, type FunnelTransition } from "../../lib/funnel";
import { activate, Card, InlineCode, Segmented, SvgInlineCode, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { useInspector } from "../../state/inspector";
import { decadeDomain, linear, log10Scale, niceTicks, superscript } from "./scales";

type Scale = "log" | "linear";

export function FunnelChart({ s }: { s: CorpusSummary }) {
  const [scale, setScale] = useState<Scale>("log");
  const [ref, w] = useMeasure<HTMLDivElement>();
  const { tip, bind } = useTip();
  const { open } = useInspector();
  const stages = s.funnel;
  const hub = stages[0].repos;
  const transitions = useMemo(() => funnelTransitions(s), [s]);
  const nonNested = transitions.filter((t): t is FunnelTransition => !!t && !t.nested);
  const narrow = w < 760;

  const labelW = narrow ? 0 : Math.min(280, Math.round(w * 0.32));
  const valueW = narrow ? 0 : 132;
  const x0 = labelW;
  const x1 = Math.max(x0 + 40, w - valueW - 8);
  const rowH = narrow ? 62 : 42;
  const top = 8;
  const axisH = 26;
  const h = top + stages.length * rowH + axisH;

  const min = Math.min(...stages.map((st) => st.repos));
  const max = Math.max(...stages.map((st) => st.repos));
  const [ld0, ld1] = decadeDomain(min, max);
  const lin = niceTicks(max, narrow ? 3 : 5);
  const sx = scale === "log" ? log10Scale(ld0, ld1, x0, x1) : linear(0, lin.top, x0, x1);
  const ticks =
    scale === "log"
      ? Array.from({ length: Math.log10(ld1) - Math.log10(ld0) + 1 }, (_, i) => ld0 * 10 ** i)
      : lin.ticks;
  const tickLabel = (v: number) => (scale === "log" ? `10${superscript(Math.round(Math.log10(v)))}` : fmtCompact(v));

  return (
    <Card
      id="funnel"
      title="Seven-stage selection funnel: Hub → clean architecture"
      kicker="Fig. 1"
      unit="repos"
      actions={
        <Segmented<Scale>
          label="Funnel scale"
          value={scale}
          onChange={setScale}
          testId="funnel-scale"
          options={[
            { value: "log", label: "Log₁₀" },
            { value: "linear", label: "Linear" },
          ]}
        />
      }
      footnote={
        <>
          Bars show repo counts at each stage. Labels give the share of the full Hub. Step retention (stage ÷
          previous stage, derived, 2 decimals) is shown only where the stage is a subset of the previous one (
          <span className="num" data-testid="funnel-nested-list">{nestedSummary(transitions)}</span>). The other steps are{" "}
          <b>non-nested</b>, so their ratio is not a retention rate:{" "}
          {nonNested.map((t, i) => (
            <span key={t.to} data-testid="funnel-nonnested-note">
              {i > 0 && " "}
              <span className="num">
                {t.from}→{t.to}
              </span>{" "}
              <InlineCode text={t.reason ?? ""} />
            </span>
          ))}{" "}
          {scale === "log" ? (
            <>
              Log axis spans 10{superscript(Math.log10(ld0))}–10{superscript(Math.log10(ld1))}; bar length is not
              proportional to count.
            </>
          ) : (
            <>Linear axis: stages after the first are visually compressed near zero.</>
          )}{" "}
          Hover for stage notes; click to inspect.
        </>
      }
    >
      <div ref={ref} className="chart" data-testid="funnel-chart" data-scale={scale}>
        {w > 0 && (
          <svg width={w} height={h} role="img" aria-label={`Selection funnel, ${scale} scale`}>
            {ticks.map((t) => (
              <g key={t}>
                <line className="grid" x1={sx(t)} x2={sx(t)} y1={top} y2={h - axisH + 4} />
                <text
                  className="axis-label"
                  x={sx(t)}
                  y={h - 8}
                  textAnchor={narrow && t === ticks[0] ? "start" : narrow && t === ticks.at(-1) ? "end" : "middle"}
                >
                  {tickLabel(t)}
                </text>
              </g>
            ))}
            {stages.map((st, i) => {
              const prev = i > 0 ? stages[i - 1] : null;
              const y = top + i * rowH;
              const barY = narrow ? y + 18 : y + 10;
              const barH = narrow ? 14 : 20;
              const bw = Math.max(2, sx(st.repos) - x0);
              const tr = transitions[i];
              const retention = tr?.retention ?? null;
              const ord = i / (stages.length - 1);
              return (
                <g
                  key={st.stage}
                  className="mark-row"
                  data-testid="funnel-row"
                  data-nested={tr ? (tr.nested ? "1" : "0") : undefined}
                  aria-label={`${plain(st.stage)}: ${fmtInt(st.repos)} repos, ${fmtPct(st.pct_of_hub)} of Hub${tr && !tr.nested ? ", not nested in previous stage" : ""}`}
                  {...activate(() => open({ kind: "funnel_stage", stage: st, index: i, prev, hub, transition: tr }))}
                  {...bind(() => (
                    <div>
                      <div className="tt-title">
                        <InlineCode text={st.stage} />
                      </div>
                      <div className="tt-row">
                        <span>repos</span>
                        <b className="num">{fmtInt(st.repos)}</b>
                      </div>
                      <div className="tt-row">
                        <span>% of Hub</span>
                        <b className="num">{fmtPct(st.pct_of_hub)}</b>
                      </div>
                      {tr && <TransitionRows tr={tr} />}
                      <div className="tt-note">
                        <InlineCode text={st.note} />
                      </div>
                    </div>
                  ))}
                >
                  <rect className="hit" x={0} y={y} width={w} height={rowH} />
                  {narrow ? (
                    <text className="row-label halo" x={0} y={y + 12}>
                      <tspan className="row-idx">{i + 1} </tspan>
                      <SvgInlineCode text={st.stage} />
                    </text>
                  ) : (
                    <text className="row-label" x={x0 - 10} y={barY + barH / 2 + 4} textAnchor="end">
                      <tspan className="row-idx">{i + 1} </tspan>
                      <SvgInlineCode text={st.stage} />
                    </text>
                  )}
                  <rect
                    className="bar"
                    x={x0}
                    y={barY}
                    width={bw}
                    height={barH}
                    rx={3}
                    style={{ fill: `color-mix(in oklab, var(--seq-hi) ${Math.round(100 - ord * 55)}%, var(--seq-lo))` }}
                  />
                  {narrow ? (
                    <text className="row-meta halo" x={0} y={y + 48}>
                      <tspan className="num strong">{fmtInt(st.repos)}</tspan>
                      <tspan className="num"> · {fmtPct(st.pct_of_hub)} of Hub</tspan>
                      {tr && (
                        <tspan className="num muted-t" data-testid="funnel-step">
                          {retention !== null ? ` · step ↓${fmtPct2(retention)}` : " · non-nested"}
                        </tspan>
                      )}
                    </text>
                  ) : (
                    <>
                      <text className="row-value num" x={x1 + 10} y={barY + 9}>
                        {fmtInt(st.repos)}
                      </text>
                      <text className="row-meta num" x={x1 + 10} y={barY + 22}>
                        {fmtPct(st.pct_of_hub)}
                        {tr && (
                          <tspan className="muted-t" data-testid="funnel-step">
                            {retention !== null ? ` · ↓${fmtPct2(retention)}` : " · non-nested"}
                          </tspan>
                        )}
                      </text>
                    </>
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

/** Tooltip / inspector rows for a transition: real retention when nested, an explicit dash when not. */
export function TransitionRows({ tr }: { tr: FunnelTransition }): ReactNode {
  return (
    <>
      <div className="tt-row">
        <span>step retention</span>
        <b className="num" data-testid="funnel-tt-retention">
          {tr.retention !== null ? fmtPct2(tr.retention) : "— (non-nested)"}
        </b>
      </div>
      <div className="tt-row">
        <span>dropped vs previous</span>
        <b className="num">{tr.dropped !== null ? fmtInt(tr.dropped) : "— (non-nested)"}</b>
      </div>
    </>
  );
}
