/**
 * Strict, zero-`any` types for the read-only JSON snapshots in `public/data/`.
 * Shapes were derived by inspecting the files on disk; do not add fields that are not there.
 */

/** Recursive JSON value, used for the heterogeneous mechanism interface objects. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type ModalityScope =
  | "text_lm"
  | "multimodal_vlm"
  | "vision_diffusion"
  | "audio_speech"
  | "robotics_rl"
  | "science_bio_other"
  | "text_encoder_embed"
  | "unknown";

/** Niche scope adds the cross-modality `global` scope. */
export type NicheScope = ModalityScope | "global";

/* ───────────────────────── corpus_summary.json ───────────────────────── */

export interface Snapshot {
  as_of_utc: string;
  hub_stats_last_modified: string;
  last_daily_run_id: string;
  canonical_snapshot_id: string;
  sha256_reuse_rate: number;
  experiment_run_count: number;
  unique_code_files: number;
  configs_indexed: number;
}

export interface FunnelStage {
  stage: string;
  repos: number;
  pct_of_hub: number;
  note: string;
}

export interface CleanArchStats {
  bundles: number;
  implementations: number;
  repos: number;
  all_member_authors: number;
  representative_authors: number;
  code_truncated_bundles: number;
  code_truncated_pct: number;
}

export interface HygieneTier {
  tier: string;
  bundles: number;
  repos: number;
}

export interface RegexBlindSpot {
  py_repos_total: number;
  weight_bearing_py_repos: number;
  weight_bearing_missed_completely: number;
  weight_bearing_missed_pct: number;
  weight_bearing_with_unmatched_py: number;
  weight_bearing_with_unmatched_pct: number;
}

export interface AuthorFileCapSuppression {
  max_per_author_file: number;
  total_author_filename_pairs: number;
  total_matched_repo_files: number;
  suppressed_repo_files: number;
  suppressed_pct: number;
  pairs_exceeding_cap: number;
}

export interface AcquisitionAuditAg2 {
  regex_blind_spot: RegexBlindSpot;
  author_file_cap_suppression: AuthorFileCapSuppression;
  modality_reassigned_bundles: number;
  modality_reassigned_pct: number;
  v1_scope_counts: Record<ModalityScope, number>;
  v2_scope_counts: Record<ModalityScope, number>;
}

export interface TaskSkewRow {
  pipeline_tag: string;
  hub_repos: number;
  hub_share_pct: number;
  has_py_repos: number;
  has_py_rate_pct: number;
  has_auto_map_repos: number;
  collected_ok_repos: number;
  collection_capture_of_py_pct: number;
  clean_arch_bundles: number;
  clean_arch_repos: number;
  bundle_enrichment_ratio: number;
  repo_enrichment_ratio: number;
}

export interface ModalityFlow {
  from: ModalityScope;
  to: ModalityScope;
  bundles: number;
  changed: boolean;
}

export interface YearlyAuditRow {
  year: number;
  total_models: number;
  epoch_20220302_models: number;
  created_after_modified: number;
  daily_only_missing_l0: number;
  readme_pct_tagged_l0: number;
  readme_pct_untagged_l0: number;
}

export interface RowProvenance {
  row_source: string;
  rows: number;
  has_mlx_nonnull_pct: number;
  repo_sha_nonnull_pct: number;
  gated_nonnull_pct: number;
  pipeline_tag_nonnull_pct: number;
  param_total_nonnull_pct: number;
}

export interface CorpusSummary {
  snapshot: Snapshot;
  funnel: FunnelStage[];
  clean_arch_stats: CleanArchStats;
  hygiene_tiers: HygieneTier[];
  acquisition_audit_ag2: AcquisitionAuditAg2;
  task_skew: TaskSkewRow[];
  modality_v1_to_v2_flows: ModalityFlow[];
  yearly_audit: YearlyAuditRow[];
  row_provenance: RowProvenance[];
}

/* ───────────────────────── mechanisms.json ───────────────────────── */

export type MechanismStatus = "replicated" | "supported" | "contested" | "preliminary";

export interface LearnedParameterObservation {
  repo_id: string;
  finding: string;
  artifact?: string;
  pinned_sha?: string;
  weights_sha256?: string;
}

export interface FailureMode {
  mode: string;
  mechanism: string;
}

export interface ComplementaryMechanism {
  target_mechanism_id: string;
  discriminating_criterion: string;
}

export interface Mechanism {
  mechanism_id: string;
  name: string;
  family_axis: string;
  verification_status: MechanismStatus;
  computational_interface: JsonObject;
  interface_and_assumptions: JsonObject;
  invariants: string[];
  learned_parameter_observations: LearnedParameterObservation[];
  failure_modes: FailureMode[];
  alternative_explanations: string[];
  epistemic_boundaries: string[];
  potentially_complementary_mechanisms: ComplementaryMechanism[];
  verified_repo_examples: string[];
  linked_observation_ids: string[];
  updated_at_utc: string;
  source_iterations: string[];
  useful_behavior: string[];
  resource_optimization_tradeoffs: string[];
  tested_conditions: string[];
  limitations: string[];
  unresolved_alternatives: string[];
  discriminating_followups: string[];
}

export interface MechanismsFile {
  schema_version: string;
  updated_at_utc: string;
  policy: string;
  mechanism_count: number;
  notes: string;
  mechanisms: Mechanism[];
}

/* ───────────────────────── observations.json ───────────────────────── */

/** Effective statuses present in the ledger. `null` means untagged legacy (pre-schema) record. */
export type ObservationStatus = "replicated" | "observed" | "provisional" | "contested" | "refuted";

export type EventKind = "supersession" | "cohort_reclassification";

export interface EvidenceRef {
  artifact?: string;
  section?: string;
  note?: string;
  schema?: string;
  file_sha256?: string;
  repo_id?: string;
  rfilename?: string;
  line_start?: number;
  line_end?: number;
  lines?: string;
  qualname?: string;
  query?: string;
  source?: string;
  index?: string;
}

export interface ConditionalExpectation {
  representation_scope: string;
  unit_of_analysis: string;
  expectation: string;
  rationale?: string;
}

export interface AppliedEvent {
  record_kind: EventKind;
  event_id: string;
  created_at_utc: string;
  reviewer: string;
  reason: string;
  new_eval_cohort: string | null;
  new_verification_status: ObservationStatus | null;
  superseded_by_obs_id: string | null;
}

export interface Observation {
  obs_id: string;
  created_at_utc: string;
  experiment_run_id: string;
  observation_role: string;
  category: string;
  discovery_level: string | null;
  research_question: string;
  unit_of_analysis: string;
  representation_scope: string;
  title: string;
  summary: string;
  bundle_ids: string[];
  repo_ids: string[];
  evidence_refs: EvidenceRef[];
  regression_expectation: string | null;
  conditional_expectations: ConditionalExpectation[];
  confidence: string;
  reviewer: string;
  unresolved_questions: string[];
  line_no: number;
  record_kind: string;
  /** `null` = untagged legacy record (no tagged status). */
  effective_verification_status: ObservationStatus | null;
  effective_eval_cohort: string | null;
  effective_claim_type: string | null;
  applied_events: AppliedEvent[];
  /** Present only on tagged (schema v2) records. */
  eval_cohort?: string;
  claim_type?: string;
  verification_status?: ObservationStatus;
  alternative_explanations?: string[];
  negative_results?: string[];
  uncertainty_notes?: string[];
  discriminating_experiments?: string[];
}

export interface LedgerEvent {
  record_kind: EventKind;
  event_id: string;
  target_obs_id: string;
  created_at_utc: string;
  reviewer: string;
  reason: string;
  new_eval_cohort: string | null;
  new_verification_status: ObservationStatus | null;
  new_claim_type: string | null;
  superseded_by_obs_id: string | null;
  alternative_explanations: string[];
  negative_results: string[];
  uncertainty_notes: string[];
  discriminating_experiments: string[];
  line_no: number;
}

export interface ObservationsFile {
  total_lines: number;
  observation_count: number;
  event_count: number;
  status_counts: Record<string, number>;
  claim_type_counts: Record<string, number>;
  unit_counts: Record<string, number>;
  observations: Observation[];
  events: LedgerEvent[];
}

/* ───────────────────────── niches.json ───────────────────────── */

export interface Niche {
  niche_scope: NicheScope;
  resolution: "coarse" | "fine";
  niche_id: number;
  auto_label: string;
  size_lineages: number;
  size_bundles: number;
  size_repos: number;
  distinct_authors: number;
  distinct_implementations: number;
  distinct_model_types: number;
  mean_novelty_frac: number;
  cohesion_mean_sim: number;
  external_separation: number;
  mean_evidence_overlap: number;
  medoid_bundle_id: string;
  medoid_repo_id: string;
  median_params: number | null;
  top_features: string[];
  top_rare_keys: string[];
  top_classes: string[];
  exemplar_repos: string[];
  modality_breakdown: Partial<Record<ModalityScope, number>>;
}

export interface NichesFile {
  total_niches_in_corpus: number;
  exported_count: number;
  niches: Niche[];
}

/* ───────────────────────── bundles.json ───────────────────────── */

export interface Bundle {
  observed_bundle_id: string;
  implementation_id: string;
  representative_repo_id: string;
  representative_author: string;
  model_type: string | null;
  pipeline_tag: string | null;
  framework: string;
  hygiene_tier: string;
  bundle_kind: string;
  v1_modality_scope: ModalityScope;
  v2_modality_scope: ModalityScope;
  modality_changed: boolean;
  repo_count: number;
  author_count: number;
  max_likes: number;
  total_downloads: number;
  param_total: number | null;
  total_code_loc: number;
  py_files_indexed: number;
  py_files_total_max: number;
  is_code_truncated: boolean;
  has_custom_kernel: boolean;
  has_weights_any: boolean;
  has_auto_map: boolean;
  min_baseline_similarity: number;
  nearest_baseline_file: string;
  added_classes: string[];
  rare_config_keys: string[];
  clean_arxiv_ids: string[];
  fit_status: string;
  unexpectedness_high: boolean;
  uncertainty_high: boolean;
  evidence_richness: number;
  ast_novelty_frac: number;
  global_nn1_sim: number;
  local_nn1_sim: number;
  cross_domain_transfer: boolean;
  local_coarse_label: string | null;
  global_coarse_label: string | null;
  top_ast_features: string[];
  top_delta_features: string[];
  rfilenames: string[];
  earliest_created_at: string;
  is_featured_ref: boolean;
  primary_file_sha256: string;
}

export interface BundlesFile {
  total_clean_arch_bundles: number;
  exported_count: number;
  selection_note: string;
  bundles: Bundle[];
}

/* ───────────────────────── mutual_pairs.json ───────────────────────── */

export interface MutualPair {
  scope_role_slice: string;
  sim: number;
  evidence_overlap: number;
  mutual_rank: number;
  src_example_qualname: string;
  dst_example_qualname: string;
  src_example_repo_id: string;
  dst_example_repo_id: string;
  src_author: string;
  dst_author: string;
  is_cross_modality: boolean;
  src_known_modalities: ModalityScope[];
  dst_known_modalities: ModalityScope[];
  src_scope_role: string;
  dst_scope_role: string;
  src_repo_count: number;
  dst_repo_count: number;
}

export interface MutualPairsFile {
  total_component_mutual_pairs: number;
  exported_count: number;
  pairs: MutualPair[];
}

/* ───────────────────────── code_samples.json ───────────────────────── */

export interface CodeSample {
  file_sha256: string;
  canonical_rfilename: string;
  repo_id: string;
  bundle_id: string;
  modality: ModalityScope;
  repo_count: number;
  loc: number;
  bytes: number;
  nearest_baseline_file: string;
  baseline_similarity: number;
  added_classes: string[];
  added_methods: string[];
  imports: string[];
  top_level_functions: string[];
  truncated_for_preview: boolean;
  source_text: string;
}

export interface CodeSamplesFile {
  exported_count: number;
  samples: CodeSample[];
}

/* ───────────────────────── registry ───────────────────────── */

export interface CorpusFiles {
  lab_experiments: import("./lab").LabExperiments;
  chladni_summary: import("./lab").ChladniSummary;
  corpus_summary: CorpusSummary;
  mechanisms: MechanismsFile;
  observations: ObservationsFile;
  niches: NichesFile;
  bundles: BundlesFile;
  mutual_pairs: MutualPairsFile;
  code_samples: CodeSamplesFile;
}

export type CorpusFileName = keyof CorpusFiles;
