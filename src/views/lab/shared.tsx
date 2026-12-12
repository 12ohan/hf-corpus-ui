import { CircleCheck, FileText, History } from "lucide-react";
import { StatusMark } from "../../components/primitives";
import type { Source } from "../../types/lab";

export function ReceiptStatus({ status }: { status: string }) {
  const dispute = status.match(/refuted|contested/)?.[0];
  const [Icon, color] = status.includes("resolved") ? [CircleCheck, "var(--st-replicated)"] as const
    : status.includes("erratum") ? [History, "var(--st-contested)"] as const
    : [FileText, "var(--ink-2)"] as const;
  return (
    <span className="lab-status">
      {dispute ? <StatusMark status={dispute} /> : <Icon size={13} aria-hidden color={color} />}
      {status}
    </span>
  );
}

export function Sources({ sources }: { sources: Source[] }) {
  return (
    <ul className="lab-sources" aria-label="Source receipts">
      {sources.map(({ status, path, timestamp, timestamp_kind, event_id, target }) => (
        <li key={event_id ?? path} data-testid="lab-source">
          <ReceiptStatus status={status} />
          <span className="lab-path">
            {target ? (
              <a href={`#/ledger?focus=${encodeURIComponent(target)}`} title={event_id}
                aria-label={`Open ${event_id} in the Claims Ledger`}>
                <span className="mono">{path}</span> <span className="lab-ledger">Ledger →</span>
              </a>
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
