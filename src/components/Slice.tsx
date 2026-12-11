import type { ReactNode } from "react";
import { fmtInt, fmtPct, pctOf } from "../lib/format";

/** "Exported slice vs full corpus total" figure, used on every Phase 3 view. */
export function SliceFigure({
  exported,
  total,
  unit,
  totalLabel,
  testId,
  pendingLabel = "corpus total loading…",
}: {
  exported: number;
  /** Corpus total; `null` while it loads (or if its file failed) — never substitute the exported count. */
  total: number | null;
  unit: string;
  totalLabel: ReactNode;
  testId: string;
  /** Shown instead of the share while `total` is null. */
  pendingLabel?: string;
}) {
  const pct = total === null ? null : pctOf(exported, total);
  return (
    <div className="slice" data-testid={testId} data-state={total === null ? "pending" : "ready"}>
      <div className="slice__fig">
        <span className="slice__v num" data-testid={`${testId}-exported`}>
          {fmtInt(exported)}
        </span>
        <span className="slice__of">
          of{" "}
          <span className="num" data-testid={`${testId}-total`}>
            {total === null ? "…" : fmtInt(total)}
          </span>{" "}
          {unit}
        </span>
      </div>
      <div className="slice__track" aria-hidden>
        {pct !== null && <span className="slice__fill" style={{ width: `${Math.max(pct, 0.6)}%` }} />}
      </div>
      <div className="slice__l">
        {pct === null ? <span className="muted">{pendingLabel}</span> : <span className="num">{fmtPct(pct, 2)}</span>} exported ·{" "}
        {totalLabel}
      </div>
    </div>
  );
}

/** Small labelled number for slice readouts. */
export function Stat({ v, label, testId, tone }: { v: ReactNode; label: ReactNode; testId?: string; tone?: "warn" | "crit" }) {
  return (
    <div className={`stat ${tone ? `stat--${tone}` : ""}`}>
      <div className="stat__v num" data-testid={testId}>
        {v}
      </div>
      <div className="stat__l">{label}</div>
    </div>
  );
}
