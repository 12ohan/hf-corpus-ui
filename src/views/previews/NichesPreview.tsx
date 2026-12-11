import { useCorpusFile } from "../../data/client";
import { fmtInt } from "../../lib/format";
import { Card, ModalityChip } from "../../components/primitives";
import { MODALITIES } from "../../theme/tokens";
import { both, PreviewLayout } from "./PreviewLayout";

export default function NichesPreview() {
  const st = both(useCorpusFile("niches"), useCorpusFile("bundles"));
  return (
    <PreviewLayout
      id="niches"
      state={st}
      files={["niches.json", "bundles.json"]}
      stats={([n, b]) => [
        { label: "Niches exported", value: fmtInt(n.exported_count), unit: "niches", note: `of ${fmtInt(n.total_niches_in_corpus)} niches in corpus` },
        { label: "Coarse / fine", value: `${fmtInt(n.niches.filter((x) => x.resolution === "coarse").length)} / ${fmtInt(n.niches.filter((x) => x.resolution === "fine").length)}`, unit: "niches" },
        { label: "Bundles exported", value: fmtInt(b.exported_count), unit: "bundles (curated slice)", note: `of ${fmtInt(b.total_clean_arch_bundles)} clean_arch bundles` },
        { label: "Modality changed", value: fmtInt(b.bundles.filter((x) => x.modality_changed).length), unit: "bundles (curated slice)", note: "v1 → v2 reassigned" },
      ]}
    >
      {([, b]) => {
        const counts = new Map<string, number>();
        b.bundles.forEach((x) => counts.set(x.v2_modality_scope, (counts.get(x.v2_modality_scope) ?? 0) + 1));
        return (
          <Card title="Curated bundles by v2 modality" unit="bundles (curated slice)">
            <div className="badge-row">
              {MODALITIES.filter((m) => counts.has(m)).map((m) => (
                <span key={m} className="mod-count">
                  <ModalityChip scope={m} /> <span className="num">{fmtInt(counts.get(m) ?? 0)}</span>
                </span>
              ))}
            </div>
          </Card>
        );
      }}
    </PreviewLayout>
  );
}
