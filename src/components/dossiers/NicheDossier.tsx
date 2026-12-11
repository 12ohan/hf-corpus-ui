import { AlertTriangle, Boxes } from "lucide-react";
import { peek } from "../../data/client";
import { fmtInt, fmtParams, fmtPct, fmtScore, pctOf } from "../../lib/format";
import { nicheKey } from "../../lib/keys";
import { MINERAL_NAMES, MODALITIES, modalityVar } from "../../theme/tokens";
import type { ModalityScope, Niche } from "../../types/corpus";
import { useInspector } from "../../state/inspector";
import { ModalityChip } from "../primitives";
import { StackBar } from "../Scatter";
import { Chips, KV, RepoRefs, Section, ShaChip, useRepoIndex } from "./shared";

/** Modality breakdown entries in canonical palette order. */
export function breakdownParts(n: Niche) {
  return MODALITIES.filter((m) => (n.modality_breakdown[m] ?? 0) > 0).map((m: ModalityScope) => ({
    key: m,
    value: n.modality_breakdown[m] ?? 0,
    color: modalityVar(m),
    label: `${m} (${MINERAL_NAMES[m]})`,
  }));
}

export function NicheDossier({ n }: { n: Niche }) {
  const idx = useRepoIndex();
  const { push } = useInspector();
  const file = peek("niches");
  const medoid = idx.bundlesById.get(n.medoid_bundle_id);
  const parts = breakdownParts(n);
  const total = parts.reduce((a, p) => a + p.value, 0);
  const num = (v: number) => <span className="num">{fmtInt(v)}</span>;
  const score = (v: number) => <span className="num">{fmtScore(v)}</span>;

  return (
    <div className="dossier" data-testid="niche-dossier" data-niche={nicheKey(n)}>
      <div className="insp-badges">
        <ModalityChip scope={n.niche_scope} />
        <code className="chip">resolution: {n.resolution}</code>
        <code className="chip">niche_id: {n.niche_id}</code>
        {file && (
          <span className="muted small num">
            one of {fmtInt(file.exported_count)} exported / {fmtInt(file.total_niches_in_corpus)} niches in corpus
          </span>
        )}
      </div>

      {n.external_separation < 0 && (
        <p className="callout callout--contested" data-testid="niche-negative">
          <AlertTriangle size={13} aria-hidden /> <b>Negative external separation</b> (
          <span className="num">{fmtScore(n.external_separation)}</span>): on this metric the niche is not separated
          from the rest of its scope. It is plotted below the 0 line, not clamped to it.
        </p>
      )}

      <Section title="Size & spread">
        <KV
          rows={[
            ["Lineages (size_lineages)", num(n.size_lineages)],
            ["Bundles", num(n.size_bundles)],
            ["Repos", num(n.size_repos)],
            ["Distinct authors", num(n.distinct_authors)],
            ["Distinct implementations", num(n.distinct_implementations)],
            ["Distinct model types", num(n.distinct_model_types)],
            [
              "Median params",
              n.median_params === null ? (
                <span className="muted" data-testid="niche-median-params">— (no parameter count)</span>
              ) : (
                <span className="num" data-testid="niche-median-params" title={fmtInt(n.median_params)}>
                  {fmtParams(n.median_params)} <span className="muted">({fmtInt(n.median_params)})</span>
                </span>
              ),
            ],
          ]}
        />
      </Section>

      <Section title="Geometry">
        <KV
          rows={[
            ["Cohesion (cohesion_mean_sim)", score(n.cohesion_mean_sim)],
            [
              "External separation",
              <span className={`num ${n.external_separation < 0 ? "hot" : ""}`} data-testid="niche-sep">
                {fmtScore(n.external_separation)}
              </span>,
            ],
            ["Mean novelty frac", score(n.mean_novelty_frac)],
            ["Mean evidence overlap", score(n.mean_evidence_overlap)],
          ]}
        />
      </Section>

      <Section title="Medoid" testId="niche-medoid">
        <div className="repo-ref">
          <code className="repo-ref__id">{n.medoid_repo_id}</code>
          {medoid ? (
            <button
              type="button"
              className="xlink xlink--bundle"
              onClick={() => push({ kind: "bundle", item: medoid })}
              data-testid="niche-medoid-bundle"
            >
              <Boxes size={11} aria-hidden /> Medoid bundle
            </button>
          ) : (
            <span className="repo-ref__hub" data-testid="niche-medoid-missing">
              {idx.ready ? "not in the curated bundle slice" : "matching…"}
            </span>
          )}
        </div>
        <ShaChip label="medoid_bundle_id" sha={n.medoid_bundle_id} />
      </Section>

      <Section title="Modality breakdown" count={total} testId="niche-breakdown">
        <StackBar parts={parts} total={total} testId="niche-breakdown-bar" />
        <ul className="breakdown-legend">
          {parts.map((p) => (
            <li key={p.key}>
              <ModalityChip scope={p.key} />
              <span className="num">{fmtInt(p.value)}</span>
              <span className="num muted">{fmtPct(pctOf(p.value, total), 1)}</span>
            </li>
          ))}
        </ul>
        <p className="muted small">
          Unit: lineages · sums to <span className="num">{fmtInt(total)}</span> of{" "}
          <span className="num">{fmtInt(n.size_lineages)}</span> size_lineages.
        </p>
      </Section>

      <Section title="Top features" count={n.top_features.length}>
        <Chips items={n.top_features} />
      </Section>
      <Section title="Top rare config keys" count={n.top_rare_keys.length}>
        <Chips items={n.top_rare_keys} />
      </Section>
      <Section title="Top classes" count={n.top_classes.length}>
        <Chips items={n.top_classes} />
      </Section>
      <Section title="Exemplar repos" count={n.exemplar_repos.length}>
        <RepoRefs repos={n.exemplar_repos} testId="niche-exemplars" />
      </Section>
    </div>
  );
}
