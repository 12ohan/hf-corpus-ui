import { useCorpusFile } from "../data/client";
import { fmtInt } from "../lib/format";
import { ErrorNote, Loading } from "../components/primitives";
import { KpiStrip } from "./overview/KpiStrip";
import { FunnelChart } from "./overview/FunnelChart";
import { HygieneTiers } from "./overview/HygieneTiers";
import { TaskSkewChart } from "./overview/TaskSkewChart";
import { AlluvialChart } from "./overview/AlluvialChart";
import { AuditGrid } from "./overview/AuditGrid";
import { findStage, hubStage } from "./overview/derive";

export default function Overview() {
  const st = useCorpusFile("corpus_summary");
  if (st.status === "loading") return <Loading label="corpus summary" />;
  if (st.status === "error") return <ErrorNote error={st.error} onRetry={st.retry} />;
  const s = st.data;
  const hub = hubStage(s);
  const collected = findStage(s, "fetch_status='ok'");
  const ca = s.clean_arch_stats;
  return (
    <div className="view" data-testid="view-overview">
      <header className="view__head">
        <div className="view__kicker">
          <span className="phase-badge">01</span> Overview &amp; Corpus Diagnostics
        </div>
        <h2 className="view__title">What the corpus can and cannot see</h2>
        <p className="view__lede">
          From <span className="num">{fmtInt(hub.repos)}</span> Hub repos to{" "}
          <span className="num">{fmtInt(collected.repos)}</span> code-collected repos and{" "}
          <span className="num">{fmtInt(ca.bundles)}</span> clean custom-code bundles (
          <span className="num">{fmtInt(ca.repos)}</span> repos). Every figure is read live from{" "}
          <code>corpus_summary.json</code>; each chart states its counting unit.
        </p>
      </header>

      <KpiStrip s={s} />

      <h3 className="section-h">
        <span className="section-h__n">§1</span> Selection
      </h3>
      <FunnelChart s={s} />
      <HygieneTiers s={s} />

      <h3 className="section-h">
        <span className="section-h__n">§2</span> Hub reality vs. filter bias
      </h3>
      <TaskSkewChart s={s} />

      <h3 className="section-h">
        <span className="section-h__n">§3</span> Modality reassignment
      </h3>
      <AlluvialChart s={s} />

      <h3 className="section-h">
        <span className="section-h__n">§4</span> Data integrity &amp; temporal audit
      </h3>
      <AuditGrid s={s} />
    </div>
  );
}
