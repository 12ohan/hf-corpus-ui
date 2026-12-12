import { activate, Card, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { fmtDate, fmtInt } from "../../lib/format";
import { replaceParams, useHashParam } from "../../lib/router";
import { linear, niceTicks } from "../overview/scales";
import type { Contrast, Decode, MemoryData, Metric, Regime, ScalingData, Trial } from "../../types/lab";
import { Sources } from "./shared";
import "./mechanics.css";

const sign = (n: number) => (n > 0 ? "+" : "") + n.toFixed(5);
const interval = (c: Contrast) => c.ci95.map(sign).join(" to ");

function Crossover({
  rows, variant, selected,
}: {
  rows: Trial[];
  variant: "scalar" | "g2";
  selected: Trial;
}) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { bind, tip, setTip } = useTip();
  const small = width < 500;
  const rowH = 32;
  const top = 30;
  const base = top + rows.length * rowH;
  const end = width - 74;
  const start = small ? 88 : 122;
  // A common, symmetric Δ scale keeps zero fixed across GDN comparisons.
  const max = Math.max(...rows.flatMap((r) => [...r.scalar.ci95, ...r.g2.ci95]).map(Math.abs));
  const axis = niceTicks(max, 4);
  const x = linear(-axis.top, axis.top, start, end);
  const ticks = small ? [0, axis.top] : axis.ticks;
  const name = variant === "scalar" ? "Scalar GDN" : "GDN g=2";

  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg width="100%" height={base + 26} data-testid="m5-chart" role="group"
          aria-label={`Validation BPB difference, ${name} minus KDA, with paired 95% intervals`}>
          <text className="axis-title" x={6} y={17}>Width</text>
          <text className="axis-title" x={start - 17} y={17} textAnchor="end">T</text>
          <text className="axis-title" x={start} y={17}>← GDN</text>
          <text className="axis-title" x={end} y={17} textAnchor="end">KDA →</text>
          <text className="axis-title" x={width - 6} y={17} textAnchor="end">ΔBPB</text>
          {[...ticks.slice(1).reverse().map((t) => -t), ...ticks].map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={top} y2={base} stroke={t === 0 ? "var(--ink-2)" : "var(--hair)"}
                strokeDasharray={t === 0 ? "4 3" : undefined} />
              <text className="axis-label" textAnchor="middle" x={x(t)} y={base + 17}>{t > 0 ? "+" : ""}{t}</text>
            </g>
          ))}
          {rows.map((r, i) => {
            const c = r[variant];
            const y = top + rowH * (i + 0.5);
            const label = `Width ${r.width}, T=${r.context}`;
            const [lo, hi] = c.ci95.map(x);
            const first = r.width !== rows[i - 1]?.width;
            return (
              <g key={label} className="mechanics-mark" data-width={r.width} data-context={r.context}
                aria-pressed={selected === r}
                aria-label={`${label}. ${name} minus KDA ${sign(c.delta)} BPB, 95% interval ${interval(c)}, p = ${c.p}`}
                {...activate(() => { setTip(null); replaceParams({ width: String(r.width), context: String(r.context) }); })}
                {...bind(() => (
                  <>
                    <div className="tt-title">{label} · {r.heads} heads</div>
                    <div className="tt-row">{name} − KDA <b className="num">{sign(c.delta)} BPB</b></div>
                    <div className="tt-row">95% CI <b className="num">{interval(c)}</b></div>
                    <div className="tt-row">Paired p <b className="num">{c.p}</b></div>
                  </>
                ))}>
                <rect className="mechanics-hit" x={1} y={y - rowH / 2 + 1} width={width - 2} height={rowH - 2} rx={4} />
                {first && (
                  <>
                    <line className="grid" x1={0} x2={width} y1={y - rowH / 2} y2={y - rowH / 2} />
                    <text className="num" fontWeight={600} x={6} y={y + 4}>{r.width}</text>
                  </>
                )}
                <text className="num" x={start - 17} y={y + 4} textAnchor="end">{r.context}</text>
                <g color={c.delta < 0 ? "var(--accent)" : "var(--mod-text_encoder_embed)"}>
                  <path stroke="currentColor" strokeWidth={1.6} d={`M${lo},${y} H${hi} M${lo},${y - 4}v8 M${hi},${y - 4}v8`} />
                  <circle cx={x(c.delta)} cy={y} r={5} fill="currentColor" stroke="var(--card)" strokeWidth={1.4} />
                </g>
                <text className="num" textAnchor="end" x={width - 6} y={y + 4}>{sign(c.delta)}</text>
              </g>
            );
          })}
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}

export function Memory({ data }: { data: MemoryData }) {
  const variant = useHashParam("gdn") === "g2" ? "g2" : "scalar";
  const width = Number(useHashParam("width"));
  const context = Number(useHashParam("context"));
  const selected = data.rows.find((r) => r.width === width && r.context === context) ?? data.rows[0];
  const c = selected[variant];
  const docs = data.docs;
  const narrow = data.rows[0].width;
  const wide = data.rows[data.rows.length - 1].width;
  const crossover = data.rows.every((r) =>
    (r.width !== narrow || r[variant].delta < 0) && (r.width !== wide || r[variant].delta > 0)
  );
  return (
    <Card
      id="lab-memory"
      kicker="M5 · Recurrent memory"
      title={`KDA and GDN across model widths · d_h=${data.head_dim}`}
      unit="validation bits per byte"
      actions={
        <label className="select">
          <span className="select__l">GDN comparison</span>
          <select value={variant} onChange={(e) => replaceParams({ gdn: e.target.value })}>
            <option value="scalar">Scalar GDN vs KDA</option>
            <option value="g2">Grouped GDN (g=2) vs KDA</option>
          </select>
        </label>
      }
      footnote={<Sources sources={[data.source, ...data.notes]} />}
    >
      <p className="lab-note">
        {crossover && <>GDN has lower BPB at width {narrow} and KDA at width {wide} across all tested context lengths (T). </>}
        Points show GDN minus full-channel KDA with paired 95% intervals.
      </p>
      <div className="mechanics-layout">
        <Crossover rows={data.rows} variant={variant} selected={selected} />
        <div className="mechanics-detail" aria-live="polite">
          <strong>Width {selected.width} · {selected.heads} heads · T={selected.context}</strong>
          <dl>
            <dt>KDA</dt><dd>{selected.kda.toFixed(5)}</dd>
            <dt>{variant === "scalar" ? "Scalar GDN" : "Grouped GDN (g=2)"}</dt><dd>{c.bpb.toFixed(5)}</dd>
            <dt>ΔBPB</dt><dd>{sign(c.delta)}</dd>
            <dt>95% CI</dt><dd>{interval(c)}</dd>
            <dt>Paired p</dt><dd>{c.p}</dd>
          </dl>
          <p className="lab-note">The pooled results are exploratory. Screening contributed {data.reused} of the {data.seeds} seeds.</p>
        </div>
      </div>
      <div className="lab-alert">
        <strong>Docs+Code · T={docs.context}</strong>{" "}
        <span data-testid="m5-tie" className="mechanics-badge">
          {docs.g4.ci95[0] <= 0 && docs.g4.ci95[1] >= 0 && "Statistical tie · "}p = {docs.g4.p.toFixed(3)}
        </span>{" "}
        With fixed FFN capacity and <span className="num">d_h={docs.head_dim}</span>, KDA scored{" "}
        <span className="num">{docs.kda}</span> BPB and grouped GDN (g=4) scored <span className="num">{docs.g4.bpb}</span> BPB.
      </div>
    </Card>
  );
}

const METRICS = {
  tok_s: { name: "Throughput", unit: "tokens/s", digits: 3 },
  tau: { name: "Acceptance τ", unit: "accepted draft tokens/round", digits: 4 },
  speedup: { name: "Speedup", unit: "× autoregressive decoding", digits: 4 },
};
const regimeId = (r: Regime) => `${r.cohort}-${r.method}`;
const cohortName = (r: Regime) => r.cohort === "dev" ? "Dev" : "Sealed";
const regimeName = (r: Regime) => `${cohortName(r)} · ${r.method}`;
const value = (run: Decode | null, m: Metric) => run ? run[m].toFixed(METRICS[m].digits) : "—";
const METHODS = ["flat", "tree"] as const;

function RegimeBars({ rows, metric, selected }: { rows: Regime[]; metric: Metric; selected: Regime }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { bind, tip, setTip } = useTip();
  const small = width < 520;
  const left = small ? 76 : 147;
  const end = width - 74;
  const max = Math.max(...rows.flatMap((r) => METHODS.map((key) => r[key]?.[metric] ?? 0)));
  const axis = niceTicks(max, small ? 3 : 6);
  const x = linear(0, axis.top, left, end);
  const rowH = 48;
  const height = rowH * rows.length;
  return (
    <div className="chart" ref={ref}>
      {width > 0 && (
        <svg width="100%" height={height + 26} data-testid="m6-chart" role="group"
          aria-label={`Flat chain and tree ${METRICS[metric].name} in ${METRICS[metric].unit}`}>
          {axis.ticks.map((t) => (
            <g key={t}>
              <line className="grid" x1={x(t)} x2={x(t)} y1={0} y2={height} />
              <text className="axis-label" textAnchor="middle" x={x(t)} y={height + 18}>{t}</text>
            </g>
          ))}
          {rows.map((r, i) => {
            const y = rowH * (i + 0.5);
            const id = regimeId(r);
            return (
              <g key={id} className="mechanics-mark" data-regime={id} aria-pressed={selected === r}
                aria-label={`${regimeName(r)}, temperature ${r.temperature}. ${METRICS[metric].name}, flat ${r.flat ? value(r.flat, metric) : "unreported"}, tree ${r.tree ? value(r.tree, metric) : "unreported"}`}
                {...activate(() => { setTip(null); replaceParams({ regime: id }); })}
                {...bind(() => (
                  <>
                    <div className="tt-title">{regimeName(r)} · {METRICS[metric].unit}</div>
                    <div className="tt-row">Flat chain <b className="num">{value(r.flat, metric)}</b></div>
                    <div className="tt-row">Tree <b className="num">{value(r.tree, metric)}</b></div>
                  </>
                ))}>
                <rect className="mechanics-hit" x={1} y={y - rowH / 2 + 1} width={width - 2} height={rowH - 2} rx={4} />
                <text x={7} y={y - 4}>{cohortName(r)}</text>
                <text className="mono" x={7} y={y + 12}>{r.method}</text>
                {!small && <text className="mono" x={left - 13} y={y + 4} textAnchor="end">Temp {r.temperature}</text>}
                {METHODS.map((key, j) => {
                  const run = r[key];
                  const cy = y + (j === 0 ? -8 : 8);
                  return (
                    <g key={key}>
                      {run && <rect className={`mechanics-${key}`} x={left} y={cy - 5} width={x(run[metric]) - left} height={10} rx={2} />}
                      <text className="num" textAnchor="end" x={width - 6} y={cy + 4}>{value(run, metric)}</text>
                    </g>
                  );
                })}
              </g>
            );
          })}
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}

export function Scaling({ data }: { data: ScalingData }) {
  const requested = useHashParam("metric");
  const metric = requested === "tau" || requested === "speedup" ? requested : "tok_s";
  const name = useHashParam("decoder");
  const regime = useHashParam("regime");
  const model = data.models.find((m) => m.name === name) ?? data.models[0];
  const selected = model.rows.find((r) => regimeId(r) === regime) ?? model.rows[0];
  return (
    <Card
      id="lab-scaling"
      kicker={`M6 · Speculative decoding · ${fmtDate(data.source.timestamp)}`}
      title="Tree vs flat chain"
      unit={METRICS[metric].unit}
      actions={
        <>
          <label className="select">
            <span className="select__l">Decoding metric</span>
            <select value={metric} onChange={(e) => replaceParams({ metric: e.target.value })}>
              {Object.entries(METRICS).map(([id, spec]) => <option key={id} value={id}>{spec.name}</option>)}
            </select>
          </label>
          {data.models.length > 1 ? (
            <label className="select">
              <span className="select__l">Target model</span>
              <select value={model.name} onChange={(e) => replaceParams({ decoder: e.target.value })}>
                {data.models.map((m) => <option key={m.name}>{m.name}</option>)}
              </select>
            </label>
          ) : <code className="mechanics-target">{model.name}</code>}
        </>
      }
      footnote={<Sources sources={[data.source, ...data.notes]} />}
    >
      <div className="mechanics-legend">
        <span><i className="mechanics-flat" />Flat chain</span>
        <span><i className="mechanics-tree" />Tree</span>
        <span>— Unreported</span>
      </div>
      <div className="mechanics-layout">
        <RegimeBars rows={model.rows} metric={metric} selected={selected} />
        <div className="mechanics-detail" aria-live="polite">
          <strong>{regimeName(selected)} · {selected.prompts} prompts</strong>
          <span className="small muted">Temperature {selected.temperature}{selected.k && ` · K=${selected.k}`}{selected.branches && ` · Tree ${selected.branches.join("×")}`}</span>
          <table>
            <thead><tr><th>Metric</th><th>Flat</th><th>Tree</th></tr></thead>
            <tbody>
              {(["tok_s", "tau", "speedup"] as const).map((m) => (
                <tr key={m} className={metric === m ? "is-on" : ""}>
                  <th scope="row">{m === "tok_s" ? "Tokens/s" : METRICS[m].name}</th>
                  <td>{value(selected.flat, m)}</td><td>{value(selected.tree, m)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="lab-note">τ counts accepted draft tokens per round. Speedup uses the autoregressive baseline.</p>
        </div>
      </div>
      <div className="lab-alert">
        {data.resolved && data.fineweb_docs !== null ? (
          <>The rerun loaded {fmtInt(data.fineweb_docs)} FineWeb training documents. The tree device check recorded {model.scalar_calls} local scalar calls.</>
        ) : <strong>Contested snapshot. Training mix and tree synchronization fixes remain unverified.</strong>}{" "}
        Tree KV cache equivalence {model.fp32_kv ? "passed" : "failed"} in FP32 and{" "}
        <strong>{model.bf16_kv ? "passed" : "failed"} in BF16</strong>.
      </div>
    </Card>
  );
}
