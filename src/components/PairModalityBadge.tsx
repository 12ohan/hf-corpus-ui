import { PAIR_MODALITY_LABEL, pairModalityOf } from "../lib/keys";
import type { MutualPair } from "../types/corpus";

/** Badge for the four-state pair modality; `short` shows the key (`cross`/`overlap`/`same`/`unknown`). */
export function PairModalityBadge({ p, short = false, testId }: { p: MutualPair; short?: boolean; testId?: string }) {
  const k = pairModalityOf(p);
  return (
    <span className={`cross-badge is-${k}`} data-testid={testId} data-modality={k} title={PAIR_MODALITY_LABEL[k]}>
      {short ? k : PAIR_MODALITY_LABEL[k]}
    </span>
  );
}
