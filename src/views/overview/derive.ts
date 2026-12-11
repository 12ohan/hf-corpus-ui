import type { CorpusSummary, FunnelStage, ObservationsFile } from "../../types/corpus";

/** Locate a funnel stage by a fragment of its label (labels are the stable identifiers in the JSON). */
export function findStage(s: CorpusSummary, fragment: string): FunnelStage {
  const hit = s.funnel.find((f) => f.stage.includes(fragment));
  if (!hit) throw new Error(`Funnel stage containing "${fragment}" not found in corpus_summary.json`);
  return hit;
}

export function hubStage(s: CorpusSummary): FunnelStage {
  return s.funnel[0];
}

export interface LedgerStats {
  untagged: number;
  supersessions: number;
  reclassifications: number;
  errataEvents: number;
  errataByReviewer: [string, number][];
  contestedOrRefuted: number;
  contested: number;
  refuted: number;
}

/** Errata = ledger events appended by an errata reviewer pass (reviewer id contains "errat"). */
export function ledgerStats(d: ObservationsFile): LedgerStats {
  const errata = d.events.filter((e) => /errat/i.test(e.reviewer));
  const byRev = new Map<string, number>();
  errata.forEach((e) => byRev.set(e.reviewer, (byRev.get(e.reviewer) ?? 0) + 1));
  return {
    untagged: d.observations.filter((o) => o.effective_verification_status === null).length,
    supersessions: d.events.filter((e) => e.record_kind === "supersession").length,
    reclassifications: d.events.filter((e) => e.record_kind === "cohort_reclassification").length,
    errataEvents: errata.length,
    errataByReviewer: [...byRev.entries()].sort((a, b) => b[1] - a[1]),
    contested: d.observations.filter((o) => o.effective_verification_status === "contested").length,
    refuted: d.observations.filter((o) => o.effective_verification_status === "refuted").length,
    contestedOrRefuted: d.observations.filter(
      (o) => o.effective_verification_status === "contested" || o.effective_verification_status === "refuted",
    ).length,
  };
}

export function sum(xs: number[]): number {
  return xs.reduce((a, b) => a + b, 0);
}
