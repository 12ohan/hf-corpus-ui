# CLAUDE.md — Operating Rules for `hf-corpus-ui`

1. **Read `SPEC.md` first** before designing or editing anything.
2. **Zero invented numbers or mock data.** Every metric, count, percentage, repo ID, mechanism card, observation, niche, mutual pair, and code snippet MUST come strictly from the verified JSON files in `public/data/`. Never hardcode approximate counts or fabricate examples.
3. **Never modify `public/data/*.json`.** Those files are immutable, read-only ground-truth snapshots exported from `hf-corpus`.
4. **Epistemic honesty in the UI:**
   - Clearly display the exact counting unit on every chart and metric (`repos`, `bundles`, `implementations`, `authors`, `observations`, `pairs`).
   - Distinguish the full Hub (`3,306,378` models), collected code (`53,093` repos), all Layer 3 bundles (`55,716`), and clean custom-code bundles (`27,999` bundles / `46,360` repos), plus curated exported slices (`800` bundles, `270` pairs, `45` code files).
   - Surface `contested`, `refuted`, `superseded`, and `provisional` statuses prominently on mechanisms and observations—never hide errata.
5. **First-run setup in container:** Run `npm install` once if `node_modules` is empty.
6. **Definition of done:**
   - `npm run build` (`tsc --noEmit && vite build`) passes with zero errors.
   - `npm run test:e2e` (Playwright) passes at both desktop (`1440×900`) and mobile (`390×844`) viewports with zero console/page errors and zero horizontal overflow.
