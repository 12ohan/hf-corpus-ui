import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type {
  Bundle,
  CodeSample,
  FunnelStage,
  HygieneTier,
  Mechanism,
  ModalityFlow,
  ModalityScope,
  MutualPair,
  Niche,
  Observation,
  RowProvenance,
  TaskSkewRow,
  YearlyAuditRow,
} from "../types/corpus";
import type { FunnelTransition } from "../lib/funnel";

/** Everything the Detail Inspector drawer can show. */
export type InspectorItem =
  | { kind: "funnel_stage"; stage: FunnelStage; index: number; prev: FunnelStage | null; hub: number; transition: FunnelTransition | null }
  | { kind: "hygiene_tier"; tier: HygieneTier; totalBundles: number; totalRepos: number }
  | { kind: "task_skew"; row: TaskSkewRow }
  | { kind: "flow"; flow: ModalityFlow; v1Total: number; allTotal: number }
  | {
      kind: "modality_node";
      side: "v1" | "v2";
      scope: ModalityScope;
      total: number;
      flows: ModalityFlow[];
      allTotal: number;
    }
  | { kind: "yearly"; row: YearlyAuditRow }
  | { kind: "provenance"; row: RowProvenance; rowsSum: number; hub: number }
  | { kind: "mechanism"; item: Mechanism }
  | { kind: "observation"; item: Observation }
  | { kind: "niche"; item: Niche }
  | { kind: "bundle"; item: Bundle }
  | { kind: "pair"; item: MutualPair }
  | { kind: "code_sample"; item: CodeSample };

/** Short plain-text label for Back buttons and breadcrumbs. */
export function itemLabel(it: InspectorItem): string {
  switch (it.kind) {
    case "funnel_stage":
      return `Funnel stage ${it.index + 1}`;
    case "hygiene_tier":
      return it.tier.tier;
    case "task_skew":
      return it.row.pipeline_tag;
    case "flow":
      return `${it.flow.from} → ${it.flow.to}`;
    case "modality_node":
      return `${it.side} ${it.scope}`;
    case "yearly":
      return String(it.row.year);
    case "provenance":
      return it.row.row_source;
    case "mechanism":
      return it.item.mechanism_id;
    case "observation":
      return it.item.obs_id;
    case "niche":
      return `niche ${it.item.niche_id}`;
    case "bundle":
      return it.item.representative_repo_id;
    case "pair":
      return `${it.item.src_example_qualname} ↔ ${it.item.dst_example_qualname}`;
    case "code_sample":
      return it.item.canonical_rfilename;
  }
}

interface InspectorCtx {
  /** Top of the history stack (what is shown). */
  item: InspectorItem | null;
  stack: InspectorItem[];
  /** Open fresh: replaces the history. Used by charts, lists, the palette. */
  open: (item: InspectorItem) => void;
  /** Follow a cross-link from inside the inspector: pushes onto history. */
  push: (item: InspectorItem) => void;
  back: () => void;
  close: () => void;
}

const Ctx = createContext<InspectorCtx | null>(null);

export function InspectorProvider({ children }: { children: ReactNode }) {
  const [stack, setStack] = useState<InspectorItem[]>([]);
  const open = useCallback((it: InspectorItem) => setStack([it]), []);
  const push = useCallback((it: InspectorItem) => setStack((s) => [...s, it]), []);
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const close = useCallback(() => setStack([]), []);
  const value = useMemo(
    () => ({ item: stack.length ? stack[stack.length - 1] : null, stack, open, push, back, close }),
    [stack, open, push, back, close],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useInspector(): InspectorCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useInspector outside provider");
  return c;
}
