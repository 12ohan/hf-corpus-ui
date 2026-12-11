import { FileCode2, Waypoints } from "lucide-react";
import { peek, useCorpusFile } from "../../data/client";
import { fmtDate, fmtInt, fmtParams, fmtPct, fmtScore, pctOf } from "../../lib/format";
import { goToCode } from "../../lib/router";
import { nicheKey } from "../../lib/keys";
import type { Bundle, CodeSample } from "../../types/corpus";
import { useInspector } from "../../state/inspector";
import { ModalityChip } from "../primitives";
import { Chips, KV, MechLink, ObsLink, Section, ShaChip, useRepoIndex } from "./shared";

const yesNo = (b: boolean) => (b ? "yes" : "no");

/** "View Source Code" → `#/code?sha=<primary_file_sha256>` when the file is among the exported code samples. */
export function ViewSourceButton({
  code,
  compact,
  onBeforeNavigate,
}: {
  code: CodeSample;
  compact?: boolean;
  onBeforeNavigate?: () => void;
}) {
  return (
    <button
      type="button"
      className={`code-btn ${compact ? "code-btn--compact" : ""}`}
      data-testid="view-source"
      data-sha={code.file_sha256}
      title={`${code.repo_id}/${code.canonical_rfilename}`}
      onClick={(e) => {
        e.stopPropagation();
        onBeforeNavigate?.();
        goToCode(code.file_sha256);
      }}
    >
      <FileCode2 size={12} aria-hidden /> View Source Code
    </button>
  );
}

function ReferencedBy({ b }: { b: Bundle }) {
  const mech = useCorpusFile("mechanisms");
  const obs = useCorpusFile("observations");
  const niches = useCorpusFile("niches");
  const { push } = useInspector();
  if (mech.status === "loading" || obs.status === "loading" || niches.status === "loading")
    return <p className="muted small">Resolving references…</p>;
  const mechs = mech.status === "ready" ? mech.data.mechanisms.filter((m) => m.verified_repo_examples.includes(b.representative_repo_id)) : [];
  const os = obs.status === "ready" ? obs.data.observations.filter((o) => o.bundle_ids.includes(b.observed_bundle_id)) : [];
  const ns = niches.status === "ready" ? niches.data.niches.filter((n) => n.medoid_bundle_id === b.observed_bundle_id) : [];
  if (!mechs.length && !os.length && !ns.length)
    return <p className="muted small">Not referenced by any mechanism card, observation, or exported niche medoid.</p>;
  return (
    <div className="xrows" data-testid="bundle-refs">
      {mechs.map((m) => (
        <MechLink key={m.mechanism_id} mech={m} />
      ))}
      {os.map((o) => (
        <ObsLink key={o.obs_id} obs={o} />
      ))}
      {ns.map((n) => (
        <button key={nicheKey(n)} type="button" className="xrow" onClick={() => push({ kind: "niche", item: n })} data-testid="xlink-niche">
          <Waypoints size={12} aria-hidden className="xrow__icon" />
          <span className="xrow__t">Medoid of niche {n.niche_id}</span>
          <code className="xrow__id">
            {n.niche_scope} · {n.resolution}
          </code>
        </button>
      ))}
    </div>
  );
}

export function BundleDossier({ b }: { b: Bundle }) {
  const idx = useRepoIndex();
  const { close } = useInspector();
  const file = peek("bundles");
  const code = idx.codeBySha.get(b.primary_file_sha256);
  const num = (v: number) => <span className="num">{fmtInt(v)}</span>;
  const score = (v: number) => <span className="num">{fmtScore(v)}</span>;

  return (
    <div className="dossier" data-testid="bundle-dossier" data-bundle={b.observed_bundle_id}>
      <div className="insp-badges">
        <ModalityChip scope={b.v2_modality_scope} />
        {b.modality_changed && (
          <span className="transition small" data-testid="bundle-modality-change">
            <span className="muted">v1</span> <ModalityChip scope={b.v1_modality_scope} /> → <span className="muted">v2</span>{" "}
            <ModalityChip scope={b.v2_modality_scope} />
          </span>
        )}
        <code className="chip">fit_status: {b.fit_status}</code>
        {b.has_custom_kernel && <code className="chip flag-chip">custom kernel</code>}
        {b.is_code_truncated && <code className="chip flag-chip flag-chip--warn">code truncated</code>}
        {b.is_featured_ref && <code className="chip flag-chip">featured ref</code>}
        {b.unexpectedness_high && <code className="chip flag-chip">unexpectedness high</code>}
        {b.uncertainty_high && <code className="chip flag-chip flag-chip--warn">uncertainty high</code>}
        {b.cross_domain_transfer && <code className="chip flag-chip">cross-domain transfer</code>}
      </div>
      {file && (
        <p className="muted small num">
          One of {fmtInt(file.exported_count)} curated bundles exported from {fmtInt(file.total_clean_arch_bundles)} clean_arch
          bundles.
        </p>
      )}

      <Section title="Source code" testId="bundle-source">
        {!idx.ready ? (
          <p className="muted small">checking code samples…</p>
        ) : code ? (
          <div className="repo-ref">
            <ViewSourceButton code={code} onBeforeNavigate={close} />
            <code className="small">{code.canonical_rfilename}</code>
          </div>
        ) : (
          <p className="muted small" data-testid="bundle-no-code">
            Primary file is not among the exported code samples.
          </p>
        )}
        <ShaChip label="primary_file_sha256" sha={b.primary_file_sha256} />
      </Section>

      <Section title="Identity">
        <KV
          rows={[
            ["Representative author", <code>{b.representative_author}</code>],
            ["model_type", <code>{b.model_type ?? "—"}</code>],
            ["pipeline_tag", <code>{b.pipeline_tag ?? "—"}</code>],
            ["framework", <code>{b.framework}</code>],
            ["hygiene_tier", <code>{b.hygiene_tier}</code>],
            ["bundle_kind", <code>{b.bundle_kind}</code>],
            ["Earliest created", <span className="num">{fmtDate(b.earliest_created_at)}</span>],
            ["observed_bundle_id", <ShaChip label="bundle" sha={b.observed_bundle_id} />],
            ["implementation_id", <ShaChip label="impl" sha={b.implementation_id} />],
          ]}
        />
      </Section>

      <Section title="Reach">
        <KV
          rows={[
            ["Repos", num(b.repo_count)],
            ["Authors", num(b.author_count)],
            ["Max likes", num(b.max_likes)],
            ["Total downloads", num(b.total_downloads)],
            [
              "Params (param_total)",
              b.param_total === null ? <span className="muted">—</span> : <span className="num" title={fmtInt(b.param_total)}>{fmtParams(b.param_total)}</span>,
            ],
          ]}
        />
      </Section>

      <Section title="Code">
        <KV
          rows={[
            ["Total code LOC", num(b.total_code_loc)],
            [
              ".py files indexed",
              <span className="num">
                {fmtInt(b.py_files_indexed)} of {fmtInt(b.py_files_total_max)} (
                {fmtPct(pctOf(b.py_files_indexed, b.py_files_total_max), 1)})
              </span>,
            ],
            ["Code truncated", yesNo(b.is_code_truncated)],
            ["Custom kernel", yesNo(b.has_custom_kernel)],
            ["Has weights", yesNo(b.has_weights_any)],
            ["Has auto_map", yesNo(b.has_auto_map)],
          ]}
        />
        <Chips items={b.rfilenames} />
      </Section>

      <Section title="Baseline & novelty">
        <KV
          rows={[
            ["Nearest baseline file", <code>{b.nearest_baseline_file}</code>],
            ["Min baseline similarity", score(b.min_baseline_similarity)],
            ["AST novelty frac", score(b.ast_novelty_frac)],
            ["Global NN1 sim", score(b.global_nn1_sim)],
            ["Local NN1 sim", score(b.local_nn1_sim)],
            ["Evidence richness", score(b.evidence_richness)],
            ["Local coarse label", b.local_coarse_label ? <code>{b.local_coarse_label}</code> : <span className="muted">—</span>],
            ["Global coarse label", b.global_coarse_label ? <code>{b.global_coarse_label}</code> : <span className="muted">—</span>],
          ]}
        />
      </Section>

      <Section title="Added classes" count={b.added_classes.length}>
        <Chips items={b.added_classes} />
      </Section>
      <Section title="Rare config keys" count={b.rare_config_keys.length}>
        <Chips items={b.rare_config_keys} />
      </Section>
      <Section title="Top AST features" count={b.top_ast_features.length}>
        <Chips items={b.top_ast_features} />
      </Section>
      <Section title="Top delta features" count={b.top_delta_features.length}>
        <Chips items={b.top_delta_features} />
      </Section>
      <Section title="arXiv ids (as recorded, not linked)" count={b.clean_arxiv_ids.length}>
        <Chips items={b.clean_arxiv_ids} />
      </Section>
      <Section title="Referenced by">
        <ReferencedBy b={b} />
      </Section>
    </div>
  );
}
