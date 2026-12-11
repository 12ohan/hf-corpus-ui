import { useCorpusFile } from "../../data/client";
import { fmtInt, humanize } from "../../lib/format";
import { STATUS_ORDER } from "../../theme/tokens";
import { Card, StatusBadge } from "../../components/primitives";
import { useInspector } from "../../state/inspector";
import { PreviewLayout } from "./PreviewLayout";

export default function MechanismsPreview() {
  const st = useCorpusFile("mechanisms");
  const { open } = useInspector();
  return (
    <PreviewLayout
      id="mechanisms"
      state={st}
      files={["mechanisms.json"]}
      stats={(d) => {
        const contested = d.mechanisms.filter((m) => m.verification_status === "contested").length;
        const fam = new Set(d.mechanisms.map((m) => m.family_axis)).size;
        const edges = d.mechanisms.reduce((a, m) => a + m.potentially_complementary_mechanisms.length, 0);
        return [
          { label: "Mechanism cards", value: fmtInt(d.mechanisms.length), unit: "mechanism cards", note: <code>{d.schema_version}</code> },
          { label: "Contested cards", value: fmtInt(contested), unit: "mechanism cards", note: "v1.0.1 erratum-updated registry" },
          { label: "Family axes", value: fmtInt(fam), unit: "family axes" },
          { label: "Complementarity links", value: fmtInt(edges), unit: "directed links" },
        ];
      }}
    >
      {(d) => {
        const counts = new Map<string, number>();
        d.mechanisms.forEach((m) => counts.set(m.verification_status, (counts.get(m.verification_status) ?? 0) + 1));
        const sorted = [...d.mechanisms].sort(
          (a, b) => STATUS_ORDER.indexOf(a.verification_status) - STATUS_ORDER.indexOf(b.verification_status),
        );
        return (
          <Card title="All cards by verification status" unit="mechanism cards">
            <div className="badge-row">
              {STATUS_ORDER.filter((s) => counts.has(s)).map((s) => (
                <StatusBadge key={s} status={s} count={counts.get(s)} />
              ))}
            </div>
            <ul className="preview-list">
              {sorted.map((m) => (
                <li key={m.mechanism_id}>
                  <button type="button" className="link-row" onClick={() => open({ kind: "mechanism", item: m })}>
                    <StatusBadge status={m.verification_status} />
                    <span className="link-row__t">{m.name}</span>
                    <span className="muted small">{humanize(m.family_axis)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        );
      }}
    </PreviewLayout>
  );
}
