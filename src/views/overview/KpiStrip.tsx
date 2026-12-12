import { useCorpusFile } from "../../data/client";
import { fmtDateTime, fmtInt, fmtPct } from "../../lib/format";
import { STATUS_ORDER } from "../../theme/tokens";
import type { CorpusSummary } from "../../types/corpus";
import { ErrorNote, InlineCode, StatusBadge, UnitPill } from "../../components/primitives";
import { findStage, hubStage, ledgerStats } from "./derive";
import type { ReactNode } from "react";

function Kpi({
  id,
  label,
  unit,
  value,
  children,
}: {
  id: string;
  label: string;
  unit: string;
  value: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="kpi" data-testid={`kpi-${id}`}>
      <header className="kpi__head">
        <span className="kpi__label">{label}</span>
        <UnitPill unit={unit} />
      </header>
      <div className="kpi__value num">{value}</div>
      {children && <div className="kpi__detail">{children}</div>}
    </article>
  );
}

function MechanismsKpi() {
  const st = useCorpusFile("mechanisms");
  if (st.status === "error") return <ErrorNote error={st.error} onRetry={st.retry} />;
  if (st.status !== "ready")
    return (
      <Kpi id="mechanisms" label="Mechanism registry" unit="mechanism cards" value="…">
        loading
      </Kpi>
    );
  const counts = new Map<string, number>();
  st.data.mechanisms.forEach((m) => counts.set(m.verification_status, (counts.get(m.verification_status) ?? 0) + 1));
  return (
    <Kpi id="mechanisms" label="Mechanism registry" unit="mechanism cards" value={fmtInt(st.data.mechanism_count)}>
      <div className="badge-row badge-row--tight">
        {STATUS_ORDER.filter((s) => counts.has(s)).map((s) => (
          <StatusBadge key={s} status={s} count={counts.get(s)} />
        ))}
      </div>
    </Kpi>
  );
}

function LedgerKpi() {
  const st = useCorpusFile("observations");
  if (st.status === "error") return <ErrorNote error={st.error} onRetry={st.retry} />;
  if (st.status !== "ready")
    return (
      <Kpi id="ledger" label="Epistemic ledger" unit="ledger lines" value="…">
        loading
      </Kpi>
    );
  const d = st.data;
  const l = ledgerStats(d);
  return (
    <Kpi id="ledger" label="Epistemic ledger" unit="ledger lines" value={fmtInt(d.total_lines)}>
      <dl className="kpi__dl">
        <div>
          <dt>observations</dt>
          <dd className="num">{fmtInt(d.observation_count)}</dd>
        </div>
        <div>
          <dt>events</dt>
          <dd className="num">{fmtInt(d.event_count)}</dd>
        </div>
        <div className="is-warn" title={l.errataByReviewer.map(([r, n]) => `${r}: ${n}`).join(" · ")}>
          <dt>errata events</dt>
          <dd className="num" data-testid="kpi-errata">
            {fmtInt(l.errataEvents)}
          </dd>
        </div>
        <div className="is-warn">
          <dt>contested obs</dt>
          <dd className="num" data-testid="kpi-contested">
            {fmtInt(l.contested)}
          </dd>
        </div>
        <div className="is-crit">
          <dt>refuted obs</dt>
          <dd className="num" data-testid="kpi-refuted">
            {fmtInt(l.refuted)}
          </dd>
        </div>
        <div>
          <dt>untagged legacy</dt>
          <dd className="num" data-testid="kpi-untagged">
            {fmtInt(l.untagged)}
          </dd>
        </div>
      </dl>
    </Kpi>
  );
}

export function KpiStrip({ s }: { s: CorpusSummary }) {
  const hub = hubStage(s);
  const collected = findStage(s, "fetch_status='ok'");
  const ca = s.clean_arch_stats;
  const snap = s.snapshot;
  return (
    <>
      <div className="kpis" data-testid="kpis">
        <Kpi id="hub" label="Full Hub" unit="repos" value={fmtInt(hub.repos)}>
          <InlineCode text={hub.note} />
        </Kpi>
        <Kpi id="collected" label="Code collected" unit="repos" value={fmtInt(collected.repos)}>
          <dl className="kpi__dl">
            <div>
              <dt>% of Hub</dt>
              <dd className="num">{fmtPct(collected.pct_of_hub)}</dd>
            </div>
            <div>
              <dt>unique .py files</dt>
              <dd className="num">{fmtInt(snap.unique_code_files)}</dd>
            </div>
            <div>
              <dt>configs indexed</dt>
              <dd className="num">{fmtInt(snap.configs_indexed)}</dd>
            </div>
          </dl>
        </Kpi>
        <Kpi id="clean" label="Clean architecture" unit="bundles" value={fmtInt(ca.bundles)}>
          <dl className="kpi__dl">
            <div>
              <dt>implementations</dt>
              <dd className="num">{fmtInt(ca.implementations)}</dd>
            </div>
            <div>
              <dt>repos</dt>
              <dd className="num">{fmtInt(ca.repos)}</dd>
            </div>
            <div>
              <dt>authors</dt>
              <dd className="num">{fmtInt(ca.all_member_authors)}</dd>
            </div>
            <div>
              <dt>rep. authors</dt>
              <dd className="num">{fmtInt(ca.representative_authors)}</dd>
            </div>
          </dl>
        </Kpi>
        <MechanismsKpi />
        <LedgerKpi />
      </div>
      <div className="snapbar" data-testid="snapbar">
        <span>
          <span className="muted">canonical_snapshot_id</span> <code>{snap.canonical_snapshot_id}</code>
        </span>
        <span>
          <span className="muted">as of</span> <span className="num">{fmtDateTime(snap.as_of_utc)}</span>
        </span>
        <span>
          <span className="muted">last daily run</span> <code>{snap.last_daily_run_id}</code>
        </span>
        <span>
          <span className="muted">experiment_run_count</span>{" "}
          <span className="num" data-testid="snap-runs">
            {fmtInt(snap.experiment_run_count)}
          </span>
        </span>
        <span>
          <span className="muted">sha256_reuse_rate</span>{" "}
          <span className="num" data-testid="snap-sha">
            {snap.sha256_reuse_rate.toFixed(2)}
          </span>
        </span>
      </div>
    </>
  );
}
