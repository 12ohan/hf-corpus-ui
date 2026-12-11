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

/** Everything the Detail Inspector drawer can show. */
export type InspectorItem =
  | { kind: "funnel_stage"; stage: FunnelStage; index: number; prev: FunnelStage | null; hub: number }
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

interface InspectorCtx {
  item: InspectorItem | null;
  open: (item: InspectorItem) => void;
  close: () => void;
}

const Ctx = createContext<InspectorCtx | null>(null);

export function InspectorProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<InspectorItem | null>(null);
  const open = useCallback((it: InspectorItem) => setItem(it), []);
  const close = useCallback(() => setItem(null), []);
  const value = useMemo(() => ({ item, open, close }), [item, open, close]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useInspector(): InspectorCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error("useInspector outside provider");
  return c;
}
