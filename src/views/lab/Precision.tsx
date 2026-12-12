import { ChevronDown } from "lucide-react";
import { activate, Card, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { fmtPct } from "../../lib/format";
import { replaceParams, useHashParam } from "../../lib/router";
import type { PrecisionData, PrecisionMode as Mode, PrecisionModel as Model, PrecisionScore as Score } from "../../types/lab";
import { Sources } from "./shared";
import "./precision.css";

const MODES: Record<Mode, { name: string; color: string }> = {
  fp32: { name: "FP32", color: "var(--accent)" },
  bf16_autocast: { name: "BF16 autocast", color: "var(--mod-multimodal_vlm)" },
  bf16_weights: { name: "BF16 weights", color: "var(--mod-vision_diffusion)" },
};
const MODELS: Record<Model, string> = {
  gated_identity_row_softmax: "Gated identity",
  row_softmax_T0: "Row softmax T0",
  bvn_soft_perm_T0: "BvN soft perm T0",
  std_res_matched_params: "Matched residual",
};

const modes = Object.keys(MODES) as Mode[];
const models = Object.keys(MODELS) as Model[];
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(5);
const summary = (row: Score) => `${row.mean_val_bpb.toFixed(5)} ± ${row.std_val_bpb.toFixed(5)}`;
const delta = (row: Score) => row.mode === "fp32" ? "Reference" : signed(row.delta_bpb);

function SymbolMark({ mode }: { mode: Mode }) {
  if (mode === "fp32") return <circle r="4.5" />;
  if (mode === "bf16_autocast") return <path d="M0,-6 6,0 0,6 -6,0Z" />;
  return <rect x="-4.5" y="-4.5" width="9" height="9" rx="1" />;
}

function PrecisionChart({ rows }: { rows: Score[] }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, bind, setTip } = useTip();
  const variant = useHashParam("variant");
  const mode = useHashParam("precision");
  const selected = rows.find((r) => r.model === (variant ?? models[0]) && r.mode === (mode ?? "bf16_autocast"))
    ?? rows.find((r) => r.model === models[0] && r.mode === "bf16_autocast")!;
  const compact = width < 680;
  const w = Math.max(240, width);
  const left = compact ? 19 : 147;
  const right = w - (compact ? 87 : 260);
  const rowH = compact ? 29 : 25;
  const groupH = 3 * rowH + (compact ? 32 : 12);
  const top = 34;
  const height = top + groupH * models.length;
  const min = Math.floor(Math.min(...rows.map((r) => r.mean_val_bpb - r.std_val_bpb)) * 10);
  const max = Math.ceil(Math.max(...rows.map((r) => r.mean_val_bpb + r.std_val_bpb)) * 10);
  const ticks = Array.from({ length: max - min + 1 }, (_, i) => min + i)
    .filter((_, i) => i % Math.max(1, Math.ceil((max - min) * 44 / (right - left))) === 0);
  const x = (value: number) => left + (right - left) * (value * 10 - min) / (max - min || 1);

  return (
    <div ref={ref} className="m7-plot">
      <svg width="100%" height={height} role="group" aria-label="Mean validation BPB and one standard deviation by model and precision" data-testid="m7-chart">
        {!compact && <text x="8" y="20">Model</text>}
        <text x={w - (compact ? 5 : 116)} y="20" textAnchor="end">{compact ? "Mean BPB" : "Mean ± SD"}</text>
        {!compact && <text x={w - 8} y="20" textAnchor="end">Δ vs FP32</text>}
        {ticks.map((tick) => (
          <g key={tick} transform={`translate(${x(tick / 10)},0)`}>
            <line y1={top} y2={height} stroke="var(--hair)" />
            <text y="20" textAnchor="middle" className="num">{(tick / 10).toFixed(1)}</text>
          </g>
        ))}
        {models.map((model, i) => (
          <g key={model} transform={`translate(0,${top + groupH * i})`}>
            <line x2={w} stroke="var(--hair)" />
            {compact && <rect x="0" y="1" width={w} height="25" fill="var(--card)" />}
            <text x="8" y={compact ? 18 : groupH / 2 + 4} className="m7-label">{MODELS[model]}</text>
            {modes.map((precision, j) => {
              const row = rows.find((r) => r.mode === precision && r.model === model)!;
              const { mean_val_bpb: mean, std_val_bpb: sd } = row;
              const start = x(mean - sd), end = x(mean + sd);
              const active = row === selected;
              const select = () => {
                setTip(null);
                replaceParams({ variant: model, precision });
              };
              return (
                <g
                  key={precision} transform={`translate(0,${(compact ? 26 : 6) + rowH * (j + 0.5)})`}
                  className="m7-row" aria-pressed={active} data-mode={precision} data-model={model}
                  aria-label={`${model}, ${MODES[precision].name}, ${summary(row)} BPB, Δ vs FP32 ${delta(row)}`}
                  {...activate(select)}
                  {...bind(() => (
                    <>
                      <div className="tt-title">{model}</div>
                      <div className="tt-row">{precision} <b className="num">{summary(row)}</b></div>
                      <div className="tt-row">ΔBPB vs FP32 <b className="num">{delta(row)}</b></div>
                    </>
                  ))}
                >
                  <rect className="m7-hit" x={compact ? 0 : left - 17} y={-rowH / 2} width={compact ? w : w - left + 17} height={rowH} rx="3" />
                  <g fill={MODES[precision].color} stroke={MODES[precision].color}>
                    <path d={`M${start},-4v8 M${start},0H${end} M${end},-4v8`} strokeWidth={active ? 2.5 : 1.7} />
                    <g transform={`translate(${x(mean)},0)`} stroke="var(--card)" strokeWidth="1.2">
                      <SymbolMark mode={precision} />
                    </g>
                  </g>
                  <text x={w - (compact ? 5 : 116)} y="4" textAnchor="end" className="num">
                    {compact ? mean.toFixed(5) : summary(row)}
                  </text>
                  {!compact && <text x={w - 8} y="4" textAnchor="end" className="num">{delta(row)}</text>}
                </g>
              );
            })}
          </g>
        ))}
      </svg>
      <Tooltip tip={tip} />
      <div className="m7-detail" aria-live="polite" data-testid="m7-detail">
        <div>
          <strong>{MODES[selected.mode].name}</strong> · <span className="mono">{selected.model}</span>
          <div className="num">{summary(selected)} BPB</div>
        </div>
        {selected.mode !== "fp32" ? (
          <div>
            <strong className="num">ΔBPB {delta(selected)}</strong> vs FP32
            <div className="num">95% CI [{selected.ci95.map(signed).join(", ")}] · p = {selected.p}</div>
          </div>
        ) : <span>FP32 is the reference for each paired difference.</span>}
      </div>
    </div>
  );
}

export function Precision({ data }: { data: PrecisionData }) {
  const open = useHashParam("erratum") === "open";
  return (
    <Card
      id="m7-precision" kicker="M7 · Stage 6.3 · L36" title="Multistream precision stress"
      unit="bits per byte (BPB)" footnote={<Sources sources={data.sources} />}
    >
      {data.resolved ? (
        <>
          <div className="m7-key">
            {modes.map((mode) => (
              <span key={mode}>
                <svg width="14" height="14" viewBox="-7 -7 14 14" aria-hidden fill={MODES[mode].color}><SymbolMark mode={mode} /></svg>
                {MODES[mode].name}
              </span>
            ))}
            <span className="m7-unit">Validation mean ± 1 SD · {data.seeds.length} seeds · lower is better</span>
          </div>
          <PrecisionChart rows={data.rows} />
        </>
      ) : (
        <p className="lab-alert" role="status">
          Contested · The validation receipt has no matching post-fix audit. The disputed BF16 comparison is withheld.
        </p>
      )}
      <div className="m7-notes">
        <button
          type="button" aria-expanded={open} aria-controls="m7-history" data-testid="m7-erratum"
          onClick={() => replaceParams({ erratum: open ? null : "open" })}
        >
          <ChevronDown size={15} aria-hidden />
          v1.0.1 erratum · MPS SDPA
        </button>
        <span className="lab-status" data-tone={data.resolved ? "ok" : "warn"}>{data.sources[0].status}</span>
      </div>
      <div id="m7-history" hidden={!open} className="lab-alert">
        The original BF16 reversal was retracted. During validation, the MPS causal attention kernel produced incorrect
        results under <code>no_grad()</code> at small head dimensions. The fix uses an explicit Boolean causal mask.
        {data.resolved && <> The corrected run used seeds <span className="num">{data.seeds.join(", ")}</span>.
          {data.shared_seeds.length > 0 && <> Of these, <span className="num">{data.shared_seeds.length}</span> also appeared in the original run.</>}
        </>}
        {data.erratum && <> <a href={`#/ledger?focus=${data.erratum.target}`}>View the original claim and erratum</a>.</>}
      </div>
      {data.drift_warnings.map(({ mode, drift, limit }) => (
        <p className="lab-note m7-drift" key={mode}>
          <strong>Timing caution</strong> · {MODES[mode].name} exceeded the MPS drift limit
          {" "}(<span className="num">{fmtPct(drift * 100)} vs {fmtPct(limit * 100)}</span>). This chart reports validation loss only.
        </p>
      ))}
    </Card>
  );
}
