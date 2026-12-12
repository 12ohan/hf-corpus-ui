import { activate, Card, StatusBadge, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { fmtInt, fmtPct2 } from "../../lib/format";
import { replaceParams, useHashParam } from "../../lib/router";
import type { CapacityData, Checkpoint, Source, Trajectory } from "../../types/lab";
import { Sources } from "./shared";
import "./capacity.css";

const levels = [
  ["weight_rank", "Weight rank ratio", "var(--accent)"],
  ["activation_rank", "Activation rank ratio", "var(--mod-vision_diffusion)"],
  ["calibration_kl", "Calibration KL", "var(--mod-text_encoder_embed)"],
  ["induction_delta_bpb", "Induction ΔBPB", "var(--mod-multimodal_vlm)"],
] as const;

function Trajectories({ steps, active }: { steps: Checkpoint[]; active: Checkpoint }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, bind, setTip } = useTip();
  const gap = Math.max(0, width - 102) / Math.max(1, steps.length - 1);
  const x = (i: number) => 80 + i * gap;
  const rowHeight = 84;
  const bottom = rowHeight * levels.length;
  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg width="100%" height={bottom + 14} role="group" aria-label="Four levels by training step" data-testid="capacity-trajectory">
          {levels.map(([key, , color], j) => {
            const values = steps.map(s => s[key]);
            const min = Math.min(...values);
            const max = Math.max(...values);
            const y = (v: number) => max === min ? 50 : 74 - 46 * (v - min) / (max - min);
            return (
              <g key={key} transform={`translate(0 ${j * rowHeight})`}>
                {[...new Set([max, min])].map(v => (
                  <g key={v}>
                    <line className="grid" x1={x(0)} x2={x(steps.length - 1)} y1={y(v)} y2={y(v)} />
                    <text className="axis-label" x={59} y={y(v) + 3} textAnchor="end">{v}</text>
                  </g>
                ))}
                <polyline stroke={color} fill="none" strokeWidth={2} points={values.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
                {steps.map((s, i) => (
                  <circle key={s.step} cx={x(i)} cy={y(s[key])} r={s === active ? 5 : 3}
                    fill={s === active ? color : "var(--card)"} stroke={color} strokeWidth={2} />
                ))}
              </g>
            );
          })}
          {steps.map((s, i) => (
            <g key={s.step} className="capacity-pick" data-step={s.step} aria-pressed={s === active}
              aria-label={`Step ${fmtInt(s.step)}, ${levels.map(([k, l]) => l + " " + s[k]).join(", ")}`}
              {...activate(() => { replaceParams({ step: String(s.step) }); setTip(null); })}
              {...bind(() => (
                <>
                  <div className="tt-title">Step <span className="num">{fmtInt(s.step)}</span></div>
                  {levels.map(([k, l]) => <div className="tt-row" key={k}>{l}<b className="num">{s[k]}</b></div>)}
                </>
              ))}>
              <text className="mono" x={x(i)} y={bottom + 10} textAnchor="middle" fontWeight={s === active ? 700 : 400}>
                {s.step && s.step % 1000 === 0 ? `${s.step / 1000}k` : s.step}
              </text>
              <rect x={x(i) - Math.min(20, gap / 2)} y={19} width={Math.min(40, gap)} height={bottom - 6} rx={4} />
            </g>
          ))}
          {/* Checkpoint outlines span all four plots. Keep them behind the row labels and values. */}
          {levels.map(([key, label], j) => (
            <g key={key} transform={`translate(0 ${j * rowHeight})`} pointerEvents="none">
              <rect width={width} height={18} fill="var(--card)" />
              <text y={12}><tspan className="mono">L{j + 1}</tspan> · {label}</text>
              <text className="num" x={width - 2} y={12} textAnchor="end" fontWeight={600}>{active[key]}</text>
            </g>
          ))}
        </svg>
      )}
      <Tooltip tip={tip} />
    </div>
  );
}

const calibration = (t: Trajectory) => t.masked ? "masked" : "unmasked";
const size = (id: string) => id.split("-").at(-1)!;
const signed = (n: number) => (n > 0 ? "+" : "") + n.toFixed(4);

function Spearman({ runs, chosen, repo, point }: {
  runs: Trajectory[]; chosen: Trajectory; repo: string; point: Checkpoint;
}) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const x = (v: number) => 90 + (v + 1) * (width - 158) / 2;
  const rows = runs.flatMap(t => {
    const step = t.models.find(m => m.repo_id === repo)?.steps.find(s => s.step === point.step);
    return step ? [{ t, step }] : [];
  });
  const height = 108 * rows.length;
  return (
    <div className="capacity-contrast">
      <h4>Simpson’s paradox · Spearman ρ</h4>
      <p className="lab-note">
        Activation rank vs. calibration KL across <span className="num">{point.heads}</span> heads.
        Compare the pooled correlation with the mean of the <span className="num">{point.layers}</span> layer correlations.
      </p>
      <div className="chart" ref={ref}>
        {width > 0 && (
          <svg width="100%" height={height + 20} role="group" data-testid="capacity-spearman"
            aria-label={`Spearman correlations at step ${point.step} by calibration`}>
            {[-1, -0.5, 0, 0.5, 1].map(v => (
              <text key={v} x={x(v)} y={height + 10} className="axis-label" textAnchor="middle">{v}</text>
            ))}
            {rows.map(({ t, step }, i) => {
              const flip = step.within !== null && step.pooled * step.within < 0;
              const result = step.within === null ? "Incomplete" : flip ? "Sign flip" : "No sign flip";
              return (
                <g key={calibration(t)} transform={`translate(0 ${i * 108})`} className="capacity-pick"
                  aria-pressed={t === chosen} aria-label={`${calibration(t)}. Pooled ${step.pooled}, mean within layer ${step.within ?? "missing"}. ${result}`}
                  {...activate(() => replaceParams({ mask: calibration(t) }))}>
                  <rect x={1} y={1} width={width - 2} height={99} rx={5} />
                  <text x={10} y={20} fontWeight={600}>{t.masked ? "Masked" : "Unmasked"}</text>
                  <text x={width - 10} y={20} textAnchor="end" fontWeight={600} className={flip ? "capacity-flip" : ""}>{result}</text>
                  {[-1, -0.5, 0, 0.5, 1].map(v => (
                    <line key={v} stroke={v === 0 ? "var(--ink-2)" : "var(--hair)"} x1={x(v)} x2={x(v)} y1={30} y2={92} />
                  ))}
                  {[step.pooled, step.within].map((v, j) => (
                    <g key={j} transform={`translate(0 ${45 + j * 30})`}>
                      <text x={10} y={4}>{j ? "Within layer" : "Pooled"}</text>
                      {v !== null && (
                        <rect x={x(Math.min(0, v))} y={-6} width={Math.abs(x(v) - x(0))} height={12}
                          fill={j ? "var(--mod-vision_diffusion)" : "var(--accent)"} />
                      )}
                      <text className="mono" x={width - 9} y={4} textAnchor="end">{v === null ? "—" : signed(v)}</text>
                    </g>
                  ))}
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <p className="lab-note" aria-live="polite">
        Depth can change the sign of the pooled estimate. A reversal alone does not establish a reliable within-layer effect.
        {point.conditional_p !== null && <> Conditional test for the selected run, <span className="num">p = {point.conditional_p.toFixed(4)}</span>.</>}
        {point.within === null && " No matching within-layer reanalysis is available."}
      </p>
    </div>
  );
}

function Pythia({ data, notes }: { data: CapacityData; notes: Source[] }) {
  const mask = useHashParam("mask");
  const model = useHashParam("model");
  const step = useHashParam("step");
  const chosen = data.trajectories.find(t => calibration(t) === mask) ?? data.trajectories[0];
  const current = chosen.models.find(m => size(m.repo_id) === model) ?? chosen.models[0];
  const point = current.steps.find(s => String(s.step) === step) ?? current.steps.at(-1)!;
  const sources = [chosen, ...data.trajectories.filter(t => t !== chosen)].flatMap(t => t.sources);
  // Both runs reference the same undated audit. Retain the selected input's clock.
  const unique = sources.filter((s, i) => sources.findIndex(other => other.path === s.path) === i);
  return (
    <Card id="m4-pythia" title="Pythia capacity across training" kicker="M4 · Four levels" unit="heads · training steps"
      actions={
        <>
          <label className="select"><span className="select__l">Pythia model</span>
            <select value={size(current.repo_id)} onChange={e => replaceParams({ model: e.target.value, step: null })}>
              {chosen.models.map(m => <option key={m.repo_id} value={size(m.repo_id)}>Pythia-{size(m.repo_id)}</option>)}
            </select>
          </label>
          <label className="select"><span className="select__l">Calibration</span>
            <select value={calibration(chosen)} onChange={e => replaceParams({ mask: e.target.value })}>
              {data.trajectories.map(t => <option key={calibration(t)} value={calibration(t)}>{t.masked ? "Masked" : "Unmasked"}</option>)}
            </select>
          </label>
          <label className="select"><span className="select__l">Training step</span>
            <select value={point.step} onChange={e => replaceParams({ step: e.target.value })}>
              {current.steps.map(s => <option key={s.step} value={s.step}>{fmtInt(s.step)}</option>)}
            </select>
          </label>
        </>
      }
      footnote={<Sources sources={[...unique, ...notes]} />}>
      <div className="capacity-columns">
        <div>
          <Trajectories steps={current.steps} active={point} />
          <p className="lab-note">Select a checkpoint to compare all four levels. Steps are evenly spaced and each row has its own scale.
            L1–L3 show means. L4 uses the <span className="num">{point.k}</span> heads with highest calibration KL.</p>
        </div>
        <Spearman runs={data.trajectories} chosen={chosen} repo={current.repo_id} point={point} />
      </div>
      {current.mask ? (
        <p className={chosen.sources[0].status === "contested" ? "lab-alert" : "lab-note"}>
          {chosen.sources[0].status === "contested" && "Contested. The drift or split check failed. "}
          Calibration kept <span className="num">{fmtInt(current.mask.valid_tokens)}</span> of{" "}
          <span className="num">{fmtInt(current.mask.total_tokens)}</span> tokens after removing padding.</p>
      ) : <p className="lab-alert">The original run included padding in the activation and KL averages. These estimates are contested.</p>}
    </Card>
  );
}

function Decay({ zamba, notes }: { zamba: CapacityData["zamba"]; notes: Source[] }) {
  const branch = useHashParam("branch");
  const current = zamba.branches.find(b => b.name === branch) ?? zamba.branches[0];
  const [ref, width] = useMeasure<HTMLDivElement>();
  const bins = ["< 16", "16–256", "> 256"];
  const { bind, tip } = useTip();
  return (
    <Card id="m4-decay" title="Zamba2-1.2B decay spectrum" kicker="M4 · Half-life" unit="tokens · share of decay rates"
      actions={current && <label className="select"><span className="select__l">Zamba2 branch</span>
        <select value={current.name} onChange={e => replaceParams({ branch: e.target.value })}>
          {zamba.branches.map(b => <option key={b.name} value={b.name}>{b.name}</option>)}
        </select>
      </label>}
      footnote={<Sources sources={[zamba.source, ...notes]} />}>
      <div ref={ref} className="chart">
        {current?.formula && width > 0 && (
          <svg width="100%" height={158} role="group" data-testid="capacity-spectrum"
            aria-label={`Half-life distribution, ${current.name} branch`}>
            {[0, 0.5, 1].map(tick => (
              <g key={tick}>
                <text className="axis-label" y={127 - tick * 102}>{tick * 100}%</text>
                <line className="grid" x1={36} x2={width} y1={123 - tick * 102} y2={123 - tick * 102} />
              </g>
            ))}
            {current.fractions.map((f, i) => {
              const w = (width - 36) / bins.length;
              return (
                <g key={bins[i]} transform={`translate(${36 + i * w} 0)`} role="img" tabIndex={0}
                  aria-label={`${bins[i]} tokens, ${fmtPct2(f * 100)}`}
                  {...bind(() => (
                    <>
                      <div className="tt-title">Half-life · {bins[i]} tokens</div>
                      {zamba.branches.filter(b => b.formula).map(b => (
                        <div key={b.name} className="tt-row">{b.name} <b className="num">{fmtPct2(b.fractions[i] * 100)}</b></div>
                      ))}
                    </>
                  ))}>
                  <rect x={3} y={4} width={w - 6} height={145} fill="transparent" />
                  <rect x={w * 0.13} y={123 - f * 102} width={w * 0.74} height={f * 102} fill="var(--accent)" />
                  <text className="mono" x={w / 2} y={116 - f * 102} textAnchor="middle">{fmtPct2(f * 100)}</text>
                  <text className="mono" x={w / 2} y={144} textAnchor="middle">{bins[i]}</text>
                </g>
              );
            })}
          </svg>
        )}
      </div>
      <Tooltip tip={tip} />
      {current?.formula ? (
        <p className="lab-note">
          Across <span className="num">{fmtInt(current.count)}</span> rates the median half-life is{" "}
          <b className="num">{current.median}</b> tokens
          {current.unscaled_median !== null && <> versus <span className="num">{current.unscaled_median}</span> without the time-step correction</>}.
          {" "}The corrected estimate uses <code>{current.formula}</code>.
        </p>
      ) : <p className="lab-alert">The spectrum is contested. This receipt lacks a verified <code>softplus(dt_bias)</code> correction.</p>}
    </Card>
  );
}

function Locks({ audit, notes }: { audit: CapacityData["audit"]; notes: Source[] }) {
  return (
    <Card id="m4-locks" title="Expanded lock audit" kicker="M4 · Checkpoint coverage" unit="checkpoints"
      footnote={<Sources sources={[audit.source, ...notes]} />}>
      {audit.source.status === "contested" && <p className="lab-alert">
        <StatusBadge status="contested" /> Missing static semantics limit the test for mathematical locks. The observed count cannot bound their prevalence.
      </p>}
      <table className="capacity-audit">
        <thead><tr><th>Checkpoint status</th><th>Targeted</th><th>Controls</th></tr></thead>
        <tbody>
          {([["attempted", "Attempted"], ["audited", "Audited"], ["with_semantics", "With static semantics"],
            ["confirmed", "Lock or symmetry collapse"]] as const).map(([key, label]) => (
            <tr key={key}><th scope="row">{label}</th>{audit.rows.map((r, i) => <td key={i} className="num">{r[key]}</td>)}</tr>
          ))}
        </tbody>
      </table>
      <p className="lab-note">Counts cover the targeted cohort and stratified controls. Only successfully audited checkpoints contribute to the last two rows.</p>
    </Card>
  );
}

export function Capacity({ data }: { data: CapacityData }) {
  const notes = data.erratum ? [data.erratum] : [];
  return (
    <div className="lab-stack">
      <Pythia data={data} notes={notes} />
      <div className="lab-grid">
        <Decay zamba={data.zamba} notes={notes} />
        <Locks audit={data.audit} notes={notes} />
      </div>
    </div>
  );
}
