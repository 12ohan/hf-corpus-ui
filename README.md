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

## Data & Immutability

All datasets live as static, read-only JSON snapshots under `public/data/` (~4.9 MB total). Every data fetch goes through `src/data/client.ts` (lazy-fetched and Promise-cached), making it straightforward to swap static JSON for a self-hosted read-only DuckDB API later.

## Local Development & Self-Hosting

```bash
npm ci
npm run dev       # http://localhost:5173
npm run build     # tsc --noEmit && vite build -> dist/
npm run test:e2e  # Playwright suite at 1440×900 and 390×844
```

Because `vite.config.ts` sets `base: "./"` and routing is hash-based (`#/...`), `dist/` deploys identically to GitHub Pages subpaths or any static web server (Nginx, Caddy, or `python3 -m http.server`).
