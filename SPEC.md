# SPEC.md — HF-Corpus Atlas (Interactive Architectural Research Workbench)

Build a publication-grade, static React + TypeScript interactive web application for exploring **HF-Corpus** — a neutral, un-anchored Hugging Face neural-architecture research corpus (`3.31M` Hub models → `27,999` clean custom-code architecture bundles, `2,537` structural niches, `20` mechanism cards, and `271` append-only epistemic ledger records).

All data lives locally as verified static JSON under `public/data/` (no backend required). Design a clean data layer (`src/data/client.ts`) with lazy per-view fetching and in-memory caching so it could later be swapped to a live local DuckDB API with minimal changes.

---

## Visual & UX Direction

- **Aesthetic:** Editorial scientific drafting-table workbench (think Distill.pub / architectural monograph / `glassweights`). Crisp light mode by default (`#F7F8FA` warm alabaster paper, `#FFFFFF` cards with hairline `1px` `#E2E6EC` borders, deep slate ink `#111827`, muted technical secondary ink `#526071`), with an optional clean dark-mode toggle.
- **Typography:** Crisp geometric sans for UI + monospace (`ui-monospace`, tabular numerals `font-variant-numeric: tabular-nums`) for all counts, percentages, SHA hashes, similarity scores, and code.
- **Palette Semantics (consistent across every chart & badge):**
  - Modalities: distinct, colorblind-friendly mineral palette (`text_lm`, `multimodal_vlm`, `vision_diffusion`, `audio_speech`, `robotics_rl`, `science_bio_other`, `text_encoder_embed`, `unknown`).
  - Epistemic statuses: `replicated`/`supported` (emerald), `observed` (indigo/slate), `provisional` (amber), `contested` (burnt orange), `refuted` (crimson), `superseded` (muted violet/strikethrough), `untagged_legacy` (neutral gray).
- **Layout:** Persistent left navigation rail (collapses cleanly to bottom/top drawer on `390×844` mobile) + global Command Palette (`⌘K` / `/`) searching across mechanisms, observations, niches, bundles, and code samples + slide-over Detail Inspector drawer that preserves scroll & filter state.
- **Custom SVG / Canvas visualizations:** Build crisp, zero-bloat interactive `<svg>` / `<canvas>` charts directly (no heavy bloated chart frameworks needed) with hover tooltips, click-to-filter, and keyboard accessibility.

---

## Verified Static Datasets (`public/data/`)

Inspect the actual JSON files before coding types — every file is already populated on disk:

1. **`public/data/corpus_summary.json`** (~17 KiB)
   - `snapshot`: as-of timestamp, `canonical_snapshot_id`, `sha256_reuse_rate`, `unique_code_files`, `experiment_run_count`.
   - `funnel`: 7-stage selection funnel from `3,306,378` Hub models down to `46,360` clean-arch repos (`27,999` bundles / `17,507` implementations / `18,125` authors), with exact notes.
   - `clean_arch_stats`: includes `code_truncated_bundles` (`20,807` / `74.31%`).
   - `hygiene_tiers`: all 5 tiers across `55,716` Layer 3 bundles.
   - `acquisition_audit_ag2`: regex blind spot (`77,374 / 135,007 = 57.31%` weight-bearing `.py` repos missed), `max_per_author_file=5` suppression (`32,887` / `21.61%`), v1→v2 modality counts.
   - `task_skew`: per-`pipeline_tag` breakdown with `hub_share_pct`, `has_py_rate_pct`, `collection_capture_of_py_pct`, `bundle_enrichment_ratio`, `repo_enrichment_ratio`.
   - `modality_v1_to_v2_flows`: all `(from, to, bundles, changed)` flows across `55,716` bundles.
   - `yearly_audit`: `2022–2026` counts including `epoch_20220302_models` (`29,549`), `created_after_modified` (`28,294`), `daily_only_missing_l0` (`27,023`), and `readme_pct_tagged_l0` vs `readme_pct_untagged_l0` (showing the 2025–2026 `pipeline_tag` collider bias).
   - `row_provenance`: `hub_stats_only`, `hub_stats_updated_by_daily`, `daily_only_new` with exact column completeness (`has_mlx_nonnull_pct` `49.12%` vs `100%`, `repo_sha`, `gated`, etc.).

2. **`public/data/mechanisms.json`** (~137 KiB)
   - All **20 Mechanism Registry cards** (`mechanisms[]`) from `iter11.mechanism_registry.v2`, with `mechanism_id`, `name`, `family_axis`, `verification_status`, `computational_interface`, `invariants`, `learned_parameter_observations`, `failure_modes`, `epistemic_boundaries`, `verified_repo_examples`, `linked_observation_ids`, `potentially_complementary_mechanisms`, `limitations`, `discriminating_followups`.

3. **`public/data/observations.json`** (~653 KiB)
   - All **169 observations** + **102 events** (`supersession` and `cohort_reclassification`) with pre-resolved `effective_verification_status`, `effective_eval_cohort`, `effective_claim_type`, and `applied_events[]`.

4. **`public/data/niches.json`** (~530 KiB)
   - Curated top `view1_niches` across all modality scopes and both `coarse` & `fine` resolutions (`auto_label`, `size_lineages`, `size_bundles`, `distinct_authors`, `cohesion_mean_sim`, `external_separation`, `mean_novelty_frac`, `medoid_repo_id`, `top_features`, `top_rare_keys`, `top_classes`, `exemplar_repos`, `modality_breakdown`).

5. **`public/data/bundles.json`** (~2.2 MiB)
   - Curated slice of `800` high-signal `clean_arch` bundles (all mechanism/observation-referenced bundles + stratified top-liked, structural outliers, and custom-kernel bundles across all v2 modalities), including `v1_modality_scope`, `v2_modality_scope`, `modality_changed`, `fit_status`, `min_baseline_similarity`, `nearest_baseline_file`, `added_classes`, `rare_config_keys`, `is_code_truncated`, `has_custom_kernel`, `param_total`, `max_likes`, `ast_novelty_frac`, `local_nn1_sim`, `global_nn1_sim`, `primary_file_sha256`.

6. **`public/data/mutual_pairs.json`** (~198 KiB)
   - `270` cross-author reciprocal `component_mutual_pairs` (`src_example_qualname`, `dst_example_qualname`, `src_example_repo_id`, `dst_example_repo_id`, `sim`, `evidence_overlap`, `is_cross_modality`, `src_known_modalities`, `dst_known_modalities`, `scope_role_slice`).

7. **`public/data/code_samples.json`** (~1.18 MiB)
   - `45` real deduplicated `.py` architecture files with `canonical_rfilename`, `repo_id`, `nearest_baseline_file`, `baseline_similarity`, `added_classes`, `added_methods`, `imports`, `source_text`, `truncated_for_preview`.

---

## Required Views (6 Primary Tabs)

### 1. **Overview & Corpus Diagnostics** (Landing Page)
- Top KPI strip with exact counting units (`3,306,378` Hub repos · `53,093` code-collected repos · `27,999` clean-arch bundles / `17,507` implementations · `20` mechanism cards · `271` ledger lines).
- **Interactive Horizontal Selection Funnel** (log/linear toggle) showing exact drop-offs and hover notes at each of the 7 stages.
- **Task Skew Decomposition Chart** (`task_skew`): interactive toggle switching between **Per-Bundle Ratio**, **Per-Repo Ratio**, **Hub `.py` Rate (`P(has_py)`)**, and **Layer 1 Capture Rate (`P(collected | has_py)`)** — visually separating Hub reality from filter bias!
- **Modality v1 → v2 Alluvial / Flow Diagram** (`modality_v1_to_v2_flows`): custom SVG ribbons showing the `2,412` (`4.33%`) reassignments across all `55,716` bundles (with a toggle to show "Changed Only" vs "All Flows").
- **Data Integrity & Temporal Audit Panel**:
  - `2022–2026` yearly chart flagging the `29,549` `2022-03-02` backfill epoch + `28,294` `createdAt > lastModified` anomalies.
  - **Tagged vs. Untagged README Collider Chart** (`readme_pct_tagged_l0` jumping to `99.6% / 99.9%` in `2025–2026` while untagged drops to `44.1%`).
  - **Row Provenance & Completeness Matrix** (`row_provenance`) highlighting the `has_mlx` `49.12%` vs `100%` SQL NULL discrepancy and `27,023` daily-only rows.
  - **AG-2 Acquisition Blind Spot Card** (`57.31%` weight-bearing `.py` repos missed; `21.61%` author-cap suppression; `74.31%` `clean_arch` code truncation).

### 2. **Mechanism Registry** (20 Cards + Complementarity Graph)
- Filterable grid/table of all 20 mechanism cards by `verification_status`, `family_axis`, and search query.
- **Interactive Complementarity Network (`<svg>`)** linking `potentially_complementary_mechanisms` across the 20 cards; clicking a node opens its full dossier.
- **Mechanism Dossier Drawer / Split View**: computational interface, invariants, learned parameter observations, failure modes, epistemic boundaries, limitations, discriminating follow-ups, clickable `verified_repo_examples` (cross-linking straight to Bundles / Code Inspector when present), and clickable `linked_observation_ids` (cross-linking straight to the Claims Ledger).

### 3. **Epistemic Claims Ledger & Errata Timeline** (`observations.json`)
- Filter by `effective_verification_status` (`replicated`, `observed`, `provisional`, `contested`, `refuted`, `superseded`, `untagged_legacy`), `effective_claim_type`, `unit_of_analysis`, `reviewer`, and a one-click **"v1.0.1 Errata & Contested/Refuted Only"** filter pill.
- Visual **Status Transition & Event History** on every observation showing original status → every appended `supersession` / `cohort_reclassification` event with timestamp, reviewer, and full reason text.
- Summary bar showing effective status breakdown + legacy untagged count (`64/169`).

### 4. **Chladni Niches & Architecture Explorer** (`niches.json` + `bundles.json`)
- Sub-tab A — **Niche Explorer (`niches.json`):** Filter by `niche_scope` and `resolution` (`coarse` vs `fine`), sort by `size_lineages`, `distinct_authors`, `mean_novelty_frac`, or `external_separation`. Interactive **Cohesion vs. External Separation Scatterplot (`<svg>`)** colored by scope and sized by lineages; clicking any point opens the niche card (medoid, top AST features, top rare config keys, top classes, exemplar repos, modality breakdown bar).
- Sub-tab B — **Bundle Explorer (`bundles.json`):** Filter across the `800` curated `clean_arch` bundles by `v2_modality_scope`, `fit_status`, `has_custom_kernel`, `is_code_truncated`, `modality_changed`, `is_featured_ref`, and search by repo/class/rare key. Includes an interactive **Baseline Similarity vs. AST Novelty / Log-Likes Scatterplot (`<svg>`)** with click-to-inspect detail drawer and direct **"View Source Code"** link if the bundle's `primary_file_sha256` exists in `code_samples.json`.

### 5. **Cross-Lab Component Resonance** (`mutual_pairs.json`)
- Interactive **Force/Circular/Bipartite Network Graph (`<svg>` or `<canvas>`)** + filterable table of the `270` cross-author reciprocal component pairs.
- Filters: `All` vs `Cross-Modality Only`, `scope_role_slice`, similarity threshold slider (`0.45–1.00`), and author/qualname search.
- Selecting any edge shows both sides side-by-side (`src_example_qualname` @ `src_example_repo_id` ↔ `dst_example_qualname` @ `dst_example_repo_id`, similarity, evidence overlap, modalities, and mutual rank).

### 6. **Custom Architecture Code Inspector** (`code_samples.json`)
- Left sidebar listing all `45` real custom `.py` files with modality badge, `baseline_similarity` pill, LOC, and `added_classes` count.
- Main viewer with lightweight clean Python syntax highlighting (keywords, strings, comments, `class`/`def` declarations — no heavy Monaco bundle needed), sticky line numbers, clickable jump-to-class outline for `added_classes` / `added_methods`, baseline comparison header (`nearest_baseline_file` + similarity meter + `added_classes` / `added_methods` / `imports` chips), and in-file search highlight.

---

## Verification & Quality Bar

1. `npm run typecheck` (`tsc --noEmit`) — zero errors.
2. `npm run build` — clean production bundle, lazy code-splitting where appropriate.
3. Expand `tests/` with comprehensive Playwright E2E tests verifying:
   - Every one of the 6 views loads cleanly with real data from `public/data/*.json` and zero console/page errors.
   - Interactive filters, search / `⌘K` command palette, drawer cross-links (Mechanism → Observation, Bundle → Code Inspector), and chart toggles work.
   - Both desktop (`1440×900`) and mobile (`390×844`) viewports render cleanly with zero horizontal page overflow.
   - Save verification screenshots to `playwright-report/` (gitignored) and visually inspect if helpful.
