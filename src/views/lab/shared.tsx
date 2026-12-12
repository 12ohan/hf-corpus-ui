import { FileText } from "lucide-react";
import type { Source } from "../../types/lab";

export function Sources({ sources }: { sources: Source[] }) {
  return (
    <ul className="lab-sources" aria-label="Source receipts">
      {sources.map(({ status, path, timestamp, timestamp_kind, event_id, target }) => (
        <li key={event_id ?? path} data-testid="lab-source">
          <span className="lab-status" data-tone={/refuted/.test(status) ? "refuted" : /contested|erratum/.test(status) ? "warn" : /resolved/.test(status) ? "ok" : ""}>
            {status}
          </span>
          <span className="lab-path">
            <FileText size={13} aria-hidden />
            {target ? (
              <a href={`#/ledger?focus=${encodeURIComponent(target)}`} className="mono" title={event_id}
                aria-label={`Open ${event_id} in the Claims Ledger`}>{path}</a>
            ) : (
              <span className="mono">{path.split("/").map((part, index) => (
                <span key={index}>{index > 0 && <>/<wbr /></>}{part}</span>
              ))}</span>
            )}
          </span>
          <time className="num" dateTime={timestamp}>
            {timestamp_kind === "input_receipt" && "Input receipt · "}
            {timestamp_kind === "run_created" && "Run created · "}
            {timestamp.replace("T", " ").replace(/(Z|\+00:00)$/, " UTC")}
          </time>
        </li>
      ))}
    </ul>
  );
}
