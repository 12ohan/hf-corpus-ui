import { useCorpusFile } from "../../data/client";
import { fmtInt } from "../../lib/format";
import { PreviewLayout } from "./PreviewLayout";

export default function CodePreview() {
  const st = useCorpusFile("code_samples");
  return (
    <PreviewLayout
      id="code"
      state={st}
      files={["code_samples.json"]}
      stats={(d) => [
        { label: "Code files", value: fmtInt(d.exported_count), unit: "code files (.py)" },
        { label: "Total LOC", value: fmtInt(d.samples.reduce((a, s) => a + s.loc, 0)), unit: "lines of code" },
        { label: "Added classes", value: fmtInt(d.samples.reduce((a, s) => a + s.added_classes.length, 0)), unit: "classes" },
        { label: "Truncated for preview", value: fmtInt(d.samples.filter((s) => s.truncated_for_preview).length), unit: "code files (.py)" },
      ]}
    />
  );
}
