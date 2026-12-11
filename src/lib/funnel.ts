import type { CorpusSummary, FunnelStage } from "../types/corpus";
import { fmtInt } from "./format";

/**
 * Funnel nesting. `corpus_summary.json` gives repo counts per stage but not whether a stage is a *subset* of the
 * previous one, so "step retention" (stage ÷ previous) is only meaningful where it is. The stages are selection
 * definitions over different tables; this module records which adjacent definitions nest (a structural fact,
 * no counts) keyed by each stage's backticked identifier. Unknown transitions default to non-nested so an
 * unverified ratio is never presented as retention.
 */

/** Identifier of a funnel stage: its first backticked token (e.g. `model_facts`, `.py`), else the full label. */
export function stageKey(st: FunnelStage): string {
  const m = /`([^`]+)`/.exec(st.stage);
  return m ? m[1] : st.stage;
}

const edge = (a: string, b: string) => `${a}→${b}`;

/** Adjacent transitions where every repo of the later stage is in the earlier one. */
const NESTED: ReadonlySet<string> = new Set([
  edge("model_facts", ".py"),
  edge("repo_code_map", "fetch_status='ok'"),
  edge("fetch_status='ok'", "clean_arch"),
]);

export interface FunnelTransition {
  /** 1-based stage numbers. */
  from: number;
  to: number;
  nested: boolean;
  /** stage ÷ previous stage in percent — only for nested transitions. */
  retention: number | null;
  /** previous − stage — only for nested transitions. */
  dropped: number | null;
  /** Why a non-nested ratio is not a retention rate (plain text; backticks mark code). */
  reason: string | null;
}

function nonNestedReason(s: CorpusSummary, prev: FunnelStage, cur: FunnelStage): string {
  const a = stageKey(prev);
  const b = stageKey(cur);
  if (a === ".py" && b === "arch_bundles") {
    const co = s.hygiene_tiers.find((t) => t.tier === "config_only_arch");
    return co
      ? `Layer 3 includes ${fmtInt(co.repos)} \`config_only_arch\` repos (config-only bundles, no .py code), so it is not a subset of the previous stage.`
      : "Layer 3 includes config-only bundles without .py code, so it is not a subset of the previous stage.";
  }
  if (b === "config.auto_map") return `\`config.auto_map\` is not a subset of \`${a}\` (stage note: ${cur.note}).`;
  if (a === "config.auto_map") return `\`${b}\` is not a subset of \`config.auto_map\`; the two selections cross.`;
  return `Nesting of \`${b}\` within \`${a}\` is not established, so no retention rate is shown.`;
}

/** One entry per stage: `null` for the first, otherwise the transition from the previous stage. */
export function funnelTransitions(s: CorpusSummary): (FunnelTransition | null)[] {
  return s.funnel.map((cur, i) => {
    if (i === 0) return null;
    const prev = s.funnel[i - 1];
    const nested = NESTED.has(edge(stageKey(prev), stageKey(cur)));
    return {
      from: i,
      to: i + 1,
      nested,
      retention: nested && prev.repos > 0 ? (cur.repos / prev.repos) * 100 : null,
      dropped: nested ? prev.repos - cur.repos : null,
      reason: nested ? null : nonNestedReason(s, prev, cur),
    };
  });
}

/** "1→2, 5→6, 6→7" for the nested transitions. */
export function nestedSummary(ts: (FunnelTransition | null)[]): string {
  return ts
    .filter((t): t is FunnelTransition => !!t && t.nested)
    .map((t) => `${t.from}→${t.to}`)
    .join(", ");
}
