import { activate, Card, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { fmtInt, fmtPct, humanize } from "../../lib/format";
import { replaceParams, useHashParam } from "../../lib/router";
import type { ChladniData, DiagnosticsData, Mode, Recall, Run, Stage } from "../../types/lab";
import { Sources } from "./shared";
import "./chladni.css";

const STATUS = [
  ["clustered", "Clustered", "var(--accent)"],
  ["unclustered_connected", "Connected, unclustered", "var(--mod-vision_diffusion)"],
  ["isolated", "Isolated", "var(--mod-multimodal_vlm)"],
  ["insufficient_evidence", "Insufficient evidence", "var(--seq-lo)"],
  ["not_evaluated", "Unevaluated", "var(--mod-unknown)"],
] as const;

function ModeChart({ run, active }: { run: Run; active: Mode }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, bind, setTip } = useTip();
  const compact = width < 510;
  const left = compact ? 8 : Math.max(...run.modes.map((m) => m.name.length)) * 6.7 + 24;
  const barWidth = Math.max(0, width - left - (compact ? 8 : 94));
  const row = compact ? 55 : 46;
  const visible = STATUS.filter(([key]) => run.modes.some((mode) => mode[key] > 0));
  return (
    <div className="run-chart" ref={ref}>
      <div className="run-key">
        {visible.map(([key, label, color]) => <span key={key}><i style={{ background: color }} />{label}</span>)}
      </div>
      <svg width="100%" height={run.modes.length * row} role="group" data-testid="chladni-chart"
        aria-label="Bundle status and niche counts by excitation mode">
        {run.modes.map((mode, i) => {
          let start = left;
          return (
            <g key={mode.name} className="run-mark" data-mode={mode.name} transform={`translate(0 ${row * i})`}
              {...activate(() => { setTip(null); replaceParams({ mode: mode.name }); })}
              {...bind(() => (
                <>
                  <div className="tt-title mono">{mode.name}</div>
                  {visible.map(([key, label]) => (
                    <div className="tt-row" key={key}>{label} <b className="num">{fmtInt(mode[key])}</b></div>
                  ))}
                  <div className="tt-note">{mode.mutual_pairs === null ? "No neighbor graph" : `${fmtInt(mode.mutual_pairs)} mutual pairs`}</div>
                </>
              ))}
              aria-pressed={active === mode}
              aria-label={`${mode.name}, ${mode.niches} niches, ${visible.map(([key, label]) => `${mode[key]} ${label}`).join(", ")}`}>
              <rect className="run-bg" x={2} y={2} width={Math.max(0, width - 4)} height={row - 4} rx={4} />
              <text x={8} y={compact ? 19 : row / 2 + 4} className="mono">{mode.name}</text>
              {visible.map(([key, , color]) => {
                const x = start;
                const w = barWidth * mode[key] / run.items;
                start += w;
                return <rect key={key} x={x} y={compact ? 27 : row / 2 - 10} width={w} height={20} fill={color} />;
              })}
              <text x={width - 8} y={compact ? 19 : row / 2 + 4} textAnchor="end" className="num">{mode.niches} niches</text>
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

export function Chladni({ data }: { data: ChladniData }) {
  const scopeParam = useHashParam("scope");
  const id = useHashParam("run");
  const mode = useHashParam("mode");
  const scopes = [...new Set(data.runs.map((r) => r.scope))].sort();
  const scope = scopeParam && scopes.includes(scopeParam) ? scopeParam : "";
  const runs = scope ? data.runs.filter((r) => r.scope === scope) : data.runs;
  const run = runs.find((r) => r.run_id === id) ?? runs[0];
  const active = run.modes.find((m) => m.name === (mode ?? run.reference_mode)) ?? run.modes[0];
  const sources = run.legacy_scope && data.erratum ? [...run.sources, data.erratum] : run.sources;

  return (
    <Card title="Chladni phase runs" unit="bundles · niches · mutual pairs" id="chladni-runs"
      kicker={`${fmtInt(runs.length)} of ${fmtInt(data.runs.length)} runs`}
      footnote={<Sources sources={sources} />}
      actions={
        <>
          <label className="select">
            <span className="select__l">Run scope</span>
            <select value={scope} onChange={(e) => replaceParams({ scope: e.target.value || null, run: null, mode: null })}>
              <option value="">All scopes</option>
              {scopes.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <label className="select">
            <span className="select__l">Chladni run</span>
            <select value={run.run_id} onChange={(e) => replaceParams({ run: e.target.value, mode: null })}>
              {runs.map((r) => <option key={r.run_id} value={r.run_id}>{r.run_id}</option>)}
            </select>
          </label>
        </>
      }>
      <div className="run-stack">
        <p className="lab-note">
          <code>{run.scope}</code> · {run.name !== run.run_id && <><code>{run.name}</code> · </>}
          <span className="num">{fmtInt(run.items)}</span> {run.representatives_only ? "representative bundles" : "bundles"} across{" "}
          <span className="num">{fmtInt(run.lineages)}</span> lineages. Select a mode to inspect its neighbors and isolation counts.
        </p>
        <div className="run-split">
          <ModeChart key={run.run_id} run={run} active={active} />
          <div className="run-readout" aria-live="polite" data-testid="chladni-detail">
            <strong className="mono">{active.name}</strong>
            {active.name === run.reference_mode && <span className="muted small"> · reference mode</span>}
            <dl>
              {STATUS.filter(([key]) => key === "isolated" || key === "clustered" || active[key] > 0).map(([key, label, color]) => (
                <div key={key}><dt><i style={{ background: color }} />{label}</dt><dd className="num">{fmtInt(active[key])}</dd></div>
              ))}
              <div><dt>Niches</dt><dd className="num">{fmtInt(active.niches)}</dd></div>
              <div><dt>Mutual pairs</dt><dd className="num">{active.mutual_pairs === null ? "No graph" : fmtInt(active.mutual_pairs)}</dd></div>
            </dl>
          </div>
        </div>
        <p className="lab-note">
          Across modes, the run records <span className="num">{fmtInt(run.full_mode_outliers)}</span> full-mode outliers
          {run.mechanism_resonators !== null && <> and <span className="num">{fmtInt(run.mechanism_resonators)}</span> mechanism resonators</>}.
          {run.resonant_niches !== null && <> The inspection sample contains <span className="num">{run.resonant_niches}</span> resonant
            and <span className="num">{run.fallback_niches}</span> fallback niches.</>}
        </p>
        {run.legacy_scope && (
          <div className="lab-alert">
            <strong>v1.0.1 erratum.</strong> This run used legacy modality labels. Resonant sample counts are withheld because the original inspections could include non-resonant fallbacks.
          </div>
        )}
        {data.incomplete.length > 0 && <p className="lab-alert">Excluded incomplete runs · {data.incomplete.join(", ")}</p>}
      </div>
    </Card>
  );
}

function FailureFunnel({ data, active }: { data: DiagnosticsData; active: Stage }) {
  const [ref, width] = useMeasure<HTMLDivElement>();
  const { tip, bind, setTip } = useTip();
  const { total, hits } = data.overall;
  const left = 138;
  const unit = Math.max(0, width - left - 43) / total;
  const row = 44;
  let remaining = total;

  return (
    <div className="run-chart" ref={ref}>
      <div className="run-key">
        <span><i style={{ background: "var(--accent)" }} />Remaining queries</span>
        <span><i style={{ background: "var(--mod-multimodal_vlm)" }} />Misses at stage</span>
      </div>
      <svg width="100%" height={row * data.stages.length} role="group" data-testid="retrieval-funnel"
        aria-label={`Primary failure stages for ${total - hits} misses among ${total} directed queries`}>
        {data.stages.map((stage, i) => {
          const before = remaining;
          remaining -= stage.count;
          const after = remaining;
          const label = humanize(stage.stage);
          const x = left + (total - before) * unit / 2;
          return (
            <g key={stage.stage} className="run-mark" data-stage={stage.stage} transform={`translate(0 ${row * i})`}
              {...activate(() => { setTip(null); replaceParams({ stage: stage.stage }); })}
              {...bind(() => (
                <><div className="tt-title">{label}</div>
                  <div className="tt-row">Queries in <b className="num">{before}</b></div>
                  <div className="tt-row">Misses <b className="num">{stage.count}</b></div>
                  <div className="tt-row">Remaining <b className="num">{after}</b></div>
                </>
              ))}
              aria-pressed={active === stage}
              aria-label={`${label}, ${stage.count} missed, ${after} remaining`}>
              <rect className="run-bg" x={2} y={2} width={Math.max(0, width - 4)} height={row - 4} rx={4} />
              <text x={8} y={row / 2 + 4}>{label.charAt(0).toUpperCase() + label.slice(1)}</text>
              <rect x={x} y={10} width={after * unit} height={24} fill="var(--accent)" />
              <rect x={x + after * unit} y={10} width={stage.count * unit} height={24} fill="var(--mod-multimodal_vlm)" />
              {after * unit > 30 && <text x={x + after * unit / 2} y={row / 2 + 4} textAnchor="middle" className="num run-remain">{after}</text>}
              <text x={width - 9} y={row / 2 + 4} textAnchor="end" className="num">{stage.count ? "−" : ""}{stage.count}</text>
            </g>
          );
        })}
      </svg>
      <Tooltip tip={tip} />
    </div>
  );
}

function Fraction({ hits, total }: Recall) {
  return <span className="num">{hits}/{total}</span>;
}

export function Diagnostics({ data }: { data: DiagnosticsData }) {
  const stage = useHashParam("stage");
  const active = data.stages.find((s) => s.stage === stage) ?? data.stages[0];
  return (
    <Card title="Five stages of retrieval failure" unit="directed queries" id="retrieval-diagnostics"
      kicker={`Blind 11 · inspection budget ${data.budget}`} footnote={<Sources sources={data.sources} />}>
      <div className="run-stack">
        <div className="run-recall">
          <div>All hits <Fraction {...data.overall} /></div>
          <div>Same author <Fraction {...data.same_author} /></div>
          <div>Declared parent <Fraction {...data.declared_parent} /></div>
          <div>Cross-lab <Fraction {...data.cross_lab} /></div>
          <div data-testid="audio-gap">Audio <Fraction {...data.audio} /></div>
        </div>
        <p className="lab-note">
          The union retrieved <Fraction {...data.lineage} /> same-author siblings and declared derivatives published by another author.
          {data.cross_lab.total > 0 && <> Cross-lab recall was <span className="num">{fmtPct(100 * data.cross_lab.hits / data.cross_lab.total, 1)}</span>, including audio.</>}
        </p>
        <div className="run-split">
          <FailureFunnel data={data} active={active} />
          <div className="run-readout" aria-live="polite">
            <strong>{humanize(active.stage)} · <span className="num">{active.count}</span> {active.count === 1 ? "miss" : "misses"}</strong>
            {active.queries.length === 0 && <p className="lab-note">No misses were attributed to this stage.</p>}
            <ul>
              {active.queries.map((q) => (
                <li key={q.from + q.to}>
                  <a href={`#/ledger?focus=${encodeURIComponent(q.obs_id)}`}>{q.from} → {q.to}</a>
                  {q.obs_id === data.refuted && <strong> · refuted label</strong>}
                </li>
              ))}
            </ul>
          </div>
        </div>
        <p className="lab-note">Each miss is assigned to one primary stage. Select a row to see its directed queries and open their ledger records.</p>
        <div className="lab-alert">
          <strong>v1.0.1 erratum · contested.</strong> The hubness flag fired on <span className="num">{data.elevated_hubness}/{data.overall.total}</span> queries.
          {data.refuted && <> The original audio denominator includes both directions of the{" "}
            <a href={`#/ledger?focus=${encodeURIComponent(data.refuted)}`}>refuted Inflect–Kokoro label</a>.</>}
        </div>
      </div>
    </Card>
  );
}
