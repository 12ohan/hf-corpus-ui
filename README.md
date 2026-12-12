# HF-Corpus Atlas

Static React + TypeScript interactive architectural research workbench for **HF-Corpus** — exploring `3,306,378` Hugging Face Hub repositories down to `27,999` clean custom-code architecture bundles, `2,537` structural niches, `20` mechanism cards (`iter11.mechanism_registry.v2`), and `271` append-only epistemic ledger records (`169` observations + `102` events).

**Live site:** https://12ohan.github.io/hf-corpus-ui/

## Views

1. **Overview & Corpus Diagnostics** — 7-stage selection funnel (Log₁₀ / Linear), Layer 3 hygiene tiers, 21-tag task skew decomposition, v1 → v2 modality alluvial flow diagram, and a 2×2 data-integrity & acquisition audit grid.
2. **Mechanism Registry** — 20 evidence-grounded mechanism cards with errata upfront, deterministic vertical-arc complementarity network (24 directed links), and full dossiers cross-linked to observations, bundles, and source code.
3. **Epistemic Claims Ledger & Errata** — All 169 observations and 102 append-only events (`supersession` and `cohort_reclassification`) with original → effective status transitions, chronological timelines, and a one-click `v1.0.1 Errata & Contested/Refuted` filter.
4. **Chladni Niches & Architecture Explorer** — Curated slices of structural niches (`277 / 2,537`) and `clean_arch` bundles (`800 / 27,999`) with custom SVG scatterplots and direct links to source files.
5. **Cross-Lab Component Resonance** — Author-clustered circular chord network and side-by-side comparison inspector over `270 / 110,991` cross-author reciprocal component pairs.
6. **Custom Architecture Code Inspector** — `45` deduplicated `.py` files with baseline comparison, byte-exact preview truncation notices, symbol-jump outline, in-file search, and lightweight single-pass Python syntax highlighting.
7. **Empirical Lab & Chladni Workbench** — M7 precision and its validation erratum, M4 capacity trajectories and decay spectra, M5 memory and M6 decoding comparisons, Chladni run inspections and Blind 11 retrieval failures. Open `#/lab` and use the arrow keys on the tabs. Select a chart mark to update the readout and share the resulting URL.

## Data & Immutability

All datasets live as static, read-only JSON snapshots under `public/data/` (~4.9 MB total). Every data fetch goes through `src/data/client.ts` (lazy-fetched and Promise-cached), making it straightforward to swap static JSON for a self-hosted read-only DuckDB API later.

### Refreshing the empirical lab

The two workbench snapshots are checked in. Building and serving the app requires only the UI checkout. To refresh them, use Python 3.10+ with the sibling corpus at `../hf-corpus/corpus/layer3/`.

```bash
python3 scripts/export_lab_data.py           # regenerate only the two View 7 JSON files
python3 scripts/export_lab_data.py --check   # compare bytes without writing snapshots
python3 -m pytest -q scripts/tests           # requires pytest
```

The standard-library exporter reads completed JSON and JSONL receipts. It verifies model cohorts and paired statistics, matches resolution audits by SHA-256, and checks directed retrieval totals against the atlas. A missing or inconsistent receipt can produce a contested panel. Where a complete archived run is available for Pythia or decoding, its original path and date identify the fallback. Undated audits use the linked input's timestamp, and inspection files use the run creation time. The UI labels both cases.

`lab_experiments.json` and `chladni_summary.json` use schema version 1, defined in `src/types/lab.ts`. The exporter checks the combined size against a 500,000-byte limit and replaces changed files atomically. The seven original snapshots stay untouched. Browser QA writes both themes and viewport sizes to `.local/qa-view7/`.

## Local Development & Self-Hosting

```bash
npm ci
npm run dev       # http://localhost:5173
npm run build     # tsc --noEmit && vite build -> dist/
npm run test:e2e  # Playwright suite at 1440×900 and 390×844
```

Because `vite.config.ts` sets `base: "./"` and routing is hash-based (`#/...`), `dist/` deploys identically to GitHub Pages subpaths or any static web server (Nginx, Caddy, or `python3 -m http.server`).
