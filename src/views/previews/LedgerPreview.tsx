import { useCorpusFile } from "../../data/client";
import { fmtInt } from "../../lib/format";
import { STATUS_ORDER } from "../../theme/tokens";
import { Card, StatusBadge } from "../../components/primitives";
import { PreviewLayout } from "./PreviewLayout";
import { ledgerStats } from "../overview/derive";

export default function LedgerPreview() {
  const st = useCorpusFile("observations");
  return (
    <PreviewLayout
      id="ledger"
      state={st}
      files={["observations.json"]}
      stats={(d) => {
        const l = ledgerStats(d);
        return [
          { label: "Ledger lines", value: fmtInt(d.total_lines), unit: "ledger lines", note: `${fmtInt(d.observation_count)} observations + ${fmtInt(d.event_count)} events` },
          { label: "Observations", value: fmtInt(d.observation_count), unit: "observations" },
          { label: "Events", value: fmtInt(d.event_count), unit: "events", note: `${fmtInt(l.supersessions)} supersession · ${fmtInt(l.reclassifications)} cohort_reclassification` },
          { label: "Untagged legacy", value: fmtInt(l.untagged), unit: "observations", note: <>effective status <code>null</code></> },
        ];
      }}
    >
      {(d) => {
        const counts = new Map<string, number>();
        d.observations.forEach((o) => {
          const s = o.effective_verification_status ?? "untagged_legacy";
          counts.set(s, (counts.get(s) ?? 0) + 1);
        });
        return (
          <Card title="Effective verification status" unit="observations">
            <div className="badge-row">
              {STATUS_ORDER.filter((s) => counts.has(s)).map((s) => (
                <StatusBadge key={s} status={s === "untagged_legacy" ? null : s} count={counts.get(s)} />
              ))}
            </div>
          </Card>
        );
      }}
    </PreviewLayout>
  );
}
