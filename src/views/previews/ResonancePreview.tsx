import { useCorpusFile } from "../../data/client";
import { fmtInt } from "../../lib/format";
import { PreviewLayout } from "./PreviewLayout";

export default function ResonancePreview() {
  const st = useCorpusFile("mutual_pairs");
  return (
    <PreviewLayout
      id="resonance"
      state={st}
      files={["mutual_pairs.json"]}
      stats={(d) => {
        const authors = new Set(d.pairs.flatMap((p) => [p.src_author, p.dst_author])).size;
        const slices = new Set(d.pairs.map((p) => p.scope_role_slice)).size;
        return [
          { label: "Pairs exported", value: fmtInt(d.exported_count), unit: "pairs", note: `of ${fmtInt(d.total_component_mutual_pairs)} component mutual pairs` },
          { label: "Cross-modality", value: fmtInt(d.pairs.filter((p) => p.is_cross_modality).length), unit: "pairs" },
          { label: "Distinct authors", value: fmtInt(authors), unit: "authors (in exported pairs)" },
          { label: "Scope/role slices", value: fmtInt(slices), unit: "slices" },
        ];
      }}
    />
  );
}
