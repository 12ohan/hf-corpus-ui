import { AlertTriangle } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import { fmtDateTime, humanize } from "../../lib/format";
import { statusFamily } from "../../theme/tokens";
import type { Mechanism } from "../../types/corpus";
import { InlineCode, StatusBadge } from "../primitives";
import { useInspector } from "../../state/inspector";
import { Chips, JsonView, KV, List, MechLink, ObsLink, RepoLinks, RepoRefs, Section, ShaChip, TextList, useRepoIndex } from "./shared";

export function MechanismDossier({ m }: { m: Mechanism }) {
  const idx = useRepoIndex();
  const { push } = useInspector();
  const mechs = useCorpusFile("mechanisms");
  const obs = useCorpusFile("observations");
  const byId = new Map(mechs.status === "ready" ? mechs.data.mechanisms.map((x) => [x.mechanism_id, x] as const) : []);
  const obsById = new Map(obs.status === "ready" ? obs.data.observations.map((x) => [x.obs_id, x] as const) : []);
  const incoming =
    mechs.status === "ready"
      ? mechs.data.mechanisms.flatMap((x) =>
          x.potentially_complementary_mechanisms
            .filter((e) => e.target_mechanism_id === m.mechanism_id)
            .map((e) => ({ src: x, criterion: e.discriminating_criterion })),
        )
      : [];
  const fam = statusFamily(m.verification_status);

  return (
    <div className="dossier" data-testid="mechanism-dossier" data-mech={m.mechanism_id}>
      <div className="insp-badges">
        <StatusBadge status={m.verification_status} />
        <code className="chip">{m.mechanism_id}</code>
        <code className="chip">{m.family_axis}</code>
      </div>
      {(fam === "contested" || fam === "provisional") && (
        <p className={`callout callout--${fam}`} data-testid="mech-status-callout">
          <AlertTriangle size={13} aria-hidden /> This card is <b>{m.verification_status}</b> in the erratum-updated registry.
          Read its epistemic boundaries, limitations and unresolved alternatives before relying on it.
        </p>
      )}
      <KV
        rows={[
          ["Family axis", humanize(m.family_axis)],
          ["Updated", <span className="num">{fmtDateTime(m.updated_at_utc)}</span>],
          ["Source iterations", <Chips items={m.source_iterations} />],
        ]}
      />

      <Section title="Computational interface">
        <JsonView v={m.computational_interface} />
      </Section>
      <Section title="Interface & assumptions">
        <JsonView v={m.interface_and_assumptions} />
      </Section>
      <Section title="Useful behaviour" count={m.useful_behavior.length}>
        <TextList items={m.useful_behavior} />
      </Section>
      <Section title="Invariants" count={m.invariants.length}>
        <TextList items={m.invariants} />
      </Section>
      <Section title="Learned-parameter observations" count={m.learned_parameter_observations.length} testId="mech-lpo">
        <List
          items={m.learned_parameter_observations.map((p, i) => (
            <div key={i} className="lpo">
              <div className="lpo__h" data-testid="lpo-repo" data-repo={p.repo_id}>
                <code>{p.repo_id}</code>
                <RepoLinks
                  repo={p.repo_id}
                  idx={idx}
                  onBundle={(b) => push({ kind: "bundle", item: b })}
                  onCode={(c) => push({ kind: "code_sample", item: c })}
                />
                {p.pinned_sha && <ShaChip label="pinned_sha" sha={p.pinned_sha} />}
                {p.weights_sha256 && <ShaChip label="weights_sha256" sha={p.weights_sha256} />}
              </div>
              <InlineCode text={p.finding} />
              {p.artifact && (
                <div className="small muted">
                  artifact: <code>{p.artifact}</code>
                </div>
              )}
            </div>
          ))}
        />
      </Section>
      <Section title="Failure modes" count={m.failure_modes.length}>
        <List
          items={m.failure_modes.map((f) => (
            <>
              <code>{f.mode}</code> — <InlineCode text={f.mechanism} />
            </>
          ))}
        />
      </Section>
      <Section title="Resource / optimisation trade-offs" count={m.resource_optimization_tradeoffs.length}>
        <TextList items={m.resource_optimization_tradeoffs} />
      </Section>
      <Section title="Tested conditions" count={m.tested_conditions.length}>
        <TextList items={m.tested_conditions} />
      </Section>
      <Section title="Epistemic boundaries" count={m.epistemic_boundaries.length}>
        <TextList items={m.epistemic_boundaries} />
      </Section>
      <Section title="Limitations" count={m.limitations.length}>
        <TextList items={m.limitations} />
      </Section>
      <Section title="Alternative explanations" count={m.alternative_explanations.length}>
        <TextList items={m.alternative_explanations} />
      </Section>
      <Section title="Unresolved alternatives" count={m.unresolved_alternatives.length}>
        <TextList items={m.unresolved_alternatives} />
      </Section>
      <Section title="Discriminating follow-ups" count={m.discriminating_followups.length}>
        <TextList items={m.discriminating_followups} />
      </Section>

      <Section title="Potentially complementary → (outgoing)" count={m.potentially_complementary_mechanisms.length} testId="mech-complementary">
        <List
          items={m.potentially_complementary_mechanisms.map((e) => {
            const t = byId.get(e.target_mechanism_id);
            return (
              <div key={e.target_mechanism_id}>
                {t ? <MechLink mech={t} /> : <code>{e.target_mechanism_id}</code>}
                <p className="small muted xcrit">
                  <InlineCode text={e.discriminating_criterion} />
                </p>
              </div>
            );
          })}
        />
      </Section>
      {incoming.length > 0 && (
        <Section title="← Referenced as complementary by (incoming)" count={incoming.length}>
          <List
            items={incoming.map(({ src, criterion }) => (
              <div key={src.mechanism_id}>
                <MechLink mech={src} />
                <p className="small muted xcrit">
                  <InlineCode text={criterion} />
                </p>
              </div>
            ))}
          />
        </Section>
      )}

      <Section title="Linked observations" count={m.linked_observation_ids.length} testId="mech-linked-obs">
        {obs.status !== "ready" ? (
          <Chips items={m.linked_observation_ids} />
        ) : (
          <List
            items={m.linked_observation_ids.map((id) => {
              const o = obsById.get(id);
              return o ? <ObsLink key={id} obs={o} /> : <code key={id}>{id} (not in ledger)</code>;
            })}
          />
        )}
      </Section>
      <Section title="Verified repo examples" count={new Set(m.verified_repo_examples).size} testId="mech-repos">
        <p className="small muted">
          Repos present in the curated <code>bundles</code> / <code>code_samples</code> slices become cross-links; <code>corpus/</code>{" "}
          paths are marked as corpus artifacts, and other repos as not in the curated slice.
        </p>
        <RepoRefs repos={m.verified_repo_examples} />
      </Section>
    </div>
  );
}
