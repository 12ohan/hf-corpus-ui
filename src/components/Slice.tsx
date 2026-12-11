import type { ReactNode } from "react";
import { fmtInt, fmtPct, pctOf } from "../lib/format";

/** "Exported slice vs full corpus total" figure, used on every Phase 3 view. */
export function SliceFigure({
  exported,
  total,
  unit,
  totalLabel,
  testId,
}: {
  exported: number;
  total: number;
  unit: string;
  totalLabel: ReactNode;
  testId: string;
}) {
  const pct = pctOf(exported, total);
  return (
    <div className="slice" data-testid={testId}>
      <div className="slice__fig">
        <span className="slice__v num" data-testid={`${testId}-exported`}>
          {fmtInt(exported)}
        </span>
        <span className="slice__of">
          of <span className="num" data-testid={`${testId}-total`}>{fmtInt(total)}</span> {unit}
        </span>
      </div>
      <div className="slice__track" aria-hidden>
        <span className="slice__fill" style={{ width: `${Math.max(pct, 0.6)}%` }} />
      </div>
      <div className="slice__l">
        <span className="num">{fmtPct(pct, 2)}</span> exported · {totalLabel}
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
