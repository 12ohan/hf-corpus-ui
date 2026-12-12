/** Schema 1 of the two static workbench exports. */
export interface Source {
  path: string;
  status: string;
  timestamp: string;
  timestamp_kind?: "input_receipt" | "run_created";
  event_id?: string;
  target?: string;
}

export type PrecisionMode = "fp32" | "bf16_autocast" | "bf16_weights";
export type PrecisionModel = "gated_identity_row_softmax" | "row_softmax_T0" | "bvn_soft_perm_T0" | "std_res_matched_params";
export type PrecisionScore = {
  model: PrecisionModel;
  mean_val_bpb: number;
  std_val_bpb: number;
} & ({ mode: "fp32" } | {
  mode: Exclude<PrecisionMode, "fp32">;
  delta_bpb: number;
  ci95: [number, number];
  p: number;
});

export interface PrecisionData {
  sources: Source[];
  rows: PrecisionScore[];
  seeds: number[];
  shared_seeds: number[];
  resolved: boolean;
  sha256: string;
  erratum: { event_id: string; target: string; reason: string } | null;
  drift_warnings: { mode: PrecisionMode; drift: number; limit: number }[];
}

export interface Checkpoint {
  step: number;
  heads: number;
  layers: number;
  k: number;
  weight_rank: number;
  activation_rank: number;
  calibration_kl: number;
  induction_delta_bpb: number;
  pooled: number;
  within: number | null;
  conditional_p: number | null;
}

export interface Trajectory {
  masked: boolean;
  sources: Source[];
  models: {
    repo_id: string;
    mask: { total_tokens: number; valid_tokens: number; excluded_padding: number } | null;
    steps: Checkpoint[];
  }[];
}

export interface Spectrum {
  name: string;
  count: number;
  formula: string | null;
  median: number;
  unscaled_median: number | null;
  fractions: number[];
}

export interface CapacityData {
  trajectories: Trajectory[];
  zamba: { branches: Spectrum[]; source: Source };
  audit: {
    source: Source;
    rows: { attempted: number; audited: number; confirmed: number; with_semantics: number }[];
  };
  erratum: Source | null;
}

export interface Contrast {
  bpb: number;
  delta: number;
  ci95: [number, number];
  p: number;
}

export interface Trial {
  width: number;
  heads: number;
  context: number;
  kda: number;
  scalar: Contrast;
  g2: Contrast;
}

export interface MemoryData {
  source: Source;
  notes: Source[];
  head_dim: number;
  seeds: number;
  reused: number;
  rows: Trial[];
  docs: { head_dim: number; context: number; kda: number; g4: Contrast };
}

export type Metric = "tok_s" | "tau" | "speedup";
export type Decode = Record<Metric, number>;
export interface Regime {
  cohort: "dev" | "sealed";
  method: "fused" | "legacy" | "greedy";
  temperature: number;
  prompts: number;
  k: number | null;
  branches: number[] | null;
  flat: Decode | null;
  tree: Decode | null;
}

export interface ScalingData {
  source: Source;
  notes: Source[];
  resolved: boolean;
  fineweb_docs: number | null;
  models: { name: string; rows: Regime[]; fp32_kv: boolean; bf16_kv: boolean; scalar_calls: number | null }[];
}

export interface Mode {
  name: string;
  niches: number;
  mutual_pairs: number | null;
  clustered: number;
  unclustered_connected: number;
  isolated: number;
  insufficient_evidence: number;
  not_evaluated: number;
}

export interface Run {
  run_id: string;
  name: string;
  scope: string;
  representatives_only: boolean;
  reference_mode: string | null;
  items: number;
  lineages: number;
  modes: Mode[];
  mechanism_resonators: number | null;
  full_mode_outliers: number;
  resonant_niches: number | null;
  fallback_niches: number | null;
  legacy_scope: boolean;
  sources: Source[];
}

export interface ChladniData {
  runs: Run[];
  incomplete: string[];
  erratum: Source | null;
}

export interface Recall { hits: number; total: number }
export interface Stage {
  stage: string;
  count: number;
  queries: { from: string; to: string; obs_id: string }[];
}

export interface DiagnosticsData {
  budget: number;
  overall: Recall;
  same_author: Recall;
  declared_parent: Recall;
  lineage: Recall;
  cross_lab: Recall;
  audio: Recall;
  elevated_hubness: number;
  stages: Stage[];
  refuted: string | null;
  sources: Source[];
}

export type Panel<T> = T | { unavailable: true; status: "contested" };

export interface LabExperiments {
  schema_version: 1;
  m7: Panel<PrecisionData>;
  m4: Panel<CapacityData>;
  m5: Panel<MemoryData>;
  m6: Panel<ScalingData>;
  diagnostics: Panel<DiagnosticsData>;
}

export type ChladniSummary = { schema_version: 1 } & Panel<ChladniData>;
