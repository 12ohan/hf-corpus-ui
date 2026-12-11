import { ArrowRight, GitCommitVertical } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import { fmtDateTime, fmtInt } from "../../lib/format";
import { eventsFor, isSuperseded, originalStatus } from "../../lib/ledger";
import type { EvidenceRef, LedgerEvent, Observation } from "../../types/corpus";
import { useInspector } from "../../state/inspector";
import { InlineCode, StatusBadge } from "../primitives";
import { KV, List, MechLink, ObsLink, RepoRefs, Section, TextList, useRepoIndex } from "./shared";

export function StatusTransition({ o }: { o: Observation }) {
  const orig = originalStatus(o);
  const eff = o.effective_verification_status;
  const changed = orig !== eff;
  return (
    <span className="transition" data-testid="status-transition" data-original={orig ?? "untagged_legacy"} data-effective={eff ?? "untagged_legacy"}>
      {changed && (
        <>
          <span className="transition__orig">
            <StatusBadge status={orig} />
          </span>
          <ArrowRight size={12} aria-label="became" className="transition__arrow" />
        </>
      )}
      <StatusBadge status={eff} />
      {isSuperseded(o) && <StatusBadge status="superseded" />}
    </span>
  );
}

function EvidenceItem({ r }: { r: EvidenceRef }) {
  const loc =
    r.line_start !== undefined ? `L${r.line_start}${r.line_end !== undefined ? `–${r.line_end}` : ""}` : r.lines ? `L${r.lines}` : "";
  return (
    <div className="evref">
      {r.repo_id && <code>{r.repo_id}</code>}
      {r.rfilename && (
        <>
          {" "}
          / <code>{r.rfilename}</code>
        </>
      )}
      {loc && <span className="num muted small"> {loc}</span>}
      {r.qualname && (
        <>
          {" "}
          · <code>{r.qualname}</code>
        </>
      )}
      {r.artifact && (
        <div>
          artifact <code>{r.artifact}</code>
          {r.section && <span className="muted"> § {r.section}</span>}
          {r.index && <span className="muted"> · index {r.index}</span>}
        </div>
      )}
      {r.schema && (
        <div className="small muted">
          schema <code>{r.schema}</code>
        </div>
      )}
      {r.source && (
        <div className="small">
          {r.source}: <code>{r.query}</code>
        </div>
      )}
      {r.note && (
        <div className="small muted">
          <InlineCode text={r.note} />
        </div>
      )}
      {r.file_sha256 && (
        <div className="small muted">
          sha256 <code title={r.file_sha256}>{r.file_sha256.slice(0, 12)}…</code>
        </div>
      )}
    </div>
  );
}

function EventCard({ e, obsById }: { e: LedgerEvent; obsById: Map<string, Observation> }) {
  const { push } = useInspector();
  const sup = e.superseded_by_obs_id ? obsById.get(e.superseded_by_obs_id) : undefined;
  return (
    <li className={`tl__item tl__item--${e.record_kind}`} data-testid="timeline-event" data-event={e.event_id}>
      <span className="tl__dot" aria-hidden />
      <div className="tl__head">
        <code className="tl__kind">{e.record_kind}</code>
        <span className="num small">line {fmtInt(e.line_no)}</span>
        <span className="num small muted">{fmtDateTime(e.created_at_utc)}</span>
        <code className="small">{e.reviewer}</code>
      </div>
      <div className="tl__changes">
        {e.new_verification_status && (
          <span>
            status → <StatusBadge status={e.new_verification_status} />
          </span>
        )}
        {e.new_claim_type && (
          <span>
            claim_type → <code>{e.new_claim_type}</code>
          </span>
        )}
        {e.new_eval_cohort && (
          <span>
            eval_cohort → <code>{e.new_eval_cohort}</code>
          </span>
        )}
        {e.superseded_by_obs_id && (
          <span>
            superseded by{" "}
            {sup ? (
              <button type="button" className="xlink" onClick={() => push({ kind: "observation", item: sup })} data-testid="xlink-superseded-by">
                {e.superseded_by_obs_id}
              </button>
            ) : (
              <code>{e.superseded_by_obs_id}</code>
            )}
          </span>
        )}
      </div>
      <p className="tl__reason">
        <InlineCode text={e.reason} />
      </p>
      {(
        [
          ["Alternative explanations", e.alternative_explanations],
          ["Negative results", e.negative_results],
          ["Uncertainty notes", e.uncertainty_notes],
          ["Discriminating experiments", e.discriminating_experiments],
        ] as const
      ).map(([t, xs]) =>
        xs.length ? (
          <div key={t} className="tl__arr">
            <div className="tl__arr-t">{t}</div>
            <TextList items={[...xs]} />
          </div>
        ) : null,
      )}
    </li>
  );
}

export function ObservationDossier({ o }: { o: Observation }) {
  const obsFile = useCorpusFile("observations");
  const mechs = useCorpusFile("mechanisms");
  const { push } = useInspector();
  const data = obsFile.status === "ready" ? obsFile.data : null;
  const eventsById = new Map(data ? data.events.map((e) => [e.event_id, e] as const) : []);
  const obsById = new Map(data ? data.observations.map((x) => [x.obs_id, x] as const) : []);
  const events = eventsFor(o, eventsById);
  const supersedes = data
    ? data.events.filter((e) => e.superseded_by_obs_id === o.obs_id).map((e) => obsById.get(e.target_obs_id)).filter((x): x is Observation => !!x)
    : [];
  const linkedMechs = mechs.status === "ready" ? mechs.data.mechanisms.filter((m) => m.linked_observation_ids.includes(o.obs_id)) : [];
  const idx = useRepoIndex();
  const origClaim = o.claim_type ?? null;
  const origCohort = o.eval_cohort ?? null;

  return (
    <div className="dossier" data-testid="observation-dossier" data-obs={o.obs_id}>
      <div className="insp-badges">
        <StatusTransition o={o} />
        <code className="chip">{o.obs_id}</code>
      </div>
      <p>
        <InlineCode text={o.summary} />
      </p>
      <KV
        rows={[
          ["Research question", <code>{o.research_question}</code>],
          ["Category", <code>{o.category}</code>],
          ["Role", <code>{o.observation_role}</code>],
          ["Unit of analysis", <code>{o.unit_of_analysis}</code>],
          ["Representation scope", <code>{o.representation_scope}</code>],
          ["Discovery level", <code>{o.discovery_level ?? "—"}</code>],
          [
            "Claim type",
            origClaim !== o.effective_claim_type ? (
              <>
                <code>{origClaim ?? "untagged_legacy"}</code> → <code>{o.effective_claim_type ?? "untagged_legacy"}</code>
              </>
            ) : (
              <code>{o.effective_claim_type ?? "untagged_legacy"}</code>
            ),
          ],
          [
            "Eval cohort",
            origCohort !== o.effective_eval_cohort ? (
              <>
                <code>{origCohort ?? "—"}</code> → <code>{o.effective_eval_cohort ?? "—"}</code>
              </>
            ) : (
              <code>{o.effective_eval_cohort ?? "—"}</code>
            ),
          ],
          ["Confidence", <code>{o.confidence}</code>],
          ["Reviewer", <code>{o.reviewer}</code>],
          ["Experiment run", <code>{o.experiment_run_id}</code>],
          ["Regression expectation", <code>{o.regression_expectation ?? "—"}</code>],
          ["Created", <span className="num">{fmtDateTime(o.created_at_utc)}</span>],
          ["Ledger line", <span className="num">{fmtInt(o.line_no)}</span>],
        ]}
      />

      <Section title="Event timeline" count={events.length} testId="obs-timeline">
        <ol className="tl">
          <li className="tl__item tl__item--origin" data-testid="timeline-origin">
            <span className="tl__dot" aria-hidden />
            <div className="tl__head">
              <GitCommitVertical size={12} aria-hidden />
              <code className="tl__kind">{o.record_kind}</code>
              <span className="num small">line {fmtInt(o.line_no)}</span>
              <span className="num small muted">{fmtDateTime(o.created_at_utc)}</span>
              <code className="small">{o.reviewer}</code>
            </div>
            <div className="tl__changes">
              <span>
                original status <StatusBadge status={originalStatus(o)} />
              </span>
            </div>
          </li>
          {events.map((e) => (
            <EventCard key={e.event_id} e={e} obsById={obsById} />
          ))}
          {events.length > 0 && (
            <li className="tl__item tl__item--now">
              <span className="tl__dot" aria-hidden />
              <div className="tl__changes">
                <span>
                  effective status <StatusBadge status={o.effective_verification_status} />
                </span>
              </div>
            </li>
          )}
        </ol>
      </Section>

      {supersedes.length > 0 && (
        <Section title="Supersedes" count={supersedes.length}>
          <List items={supersedes.map((x) => <ObsLink key={x.obs_id} obs={x} />)} />
        </Section>
      )}
      {linkedMechs.length > 0 && (
        <Section title="Linked from mechanism cards" count={linkedMechs.length}>
          <List items={linkedMechs.map((m) => <MechLink key={m.mechanism_id} mech={m} />)} />
        </Section>
      )}

      {(
        [
          ["Alternative explanations", o.alternative_explanations],
          ["Negative results", o.negative_results],
          ["Uncertainty notes", o.uncertainty_notes],
          ["Discriminating experiments", o.discriminating_experiments],
          ["Unresolved questions", o.unresolved_questions],
        ] as const
      ).map(([t, xs]) =>
        xs && xs.length ? (
          <Section key={t} title={t} count={xs.length}>
            <TextList items={[...xs]} />
          </Section>
        ) : null,
      )}

      {o.conditional_expectations.length > 0 && (
        <Section title="Conditional expectations" count={o.conditional_expectations.length}>
          <List
            items={o.conditional_expectations.map((c, i) => (
              <div key={i}>
                <code>{c.representation_scope}</code> · <code>{c.unit_of_analysis}</code> → <b>{c.expectation}</b>
                {c.rationale && (
                  <div className="small muted">
                    <InlineCode text={c.rationale} />
                  </div>
                )}
              </div>
            ))}
          />
        </Section>
      )}

      <Section title="Repos" count={o.repo_ids.length}>
        <RepoRefs repos={o.repo_ids} />
      </Section>
      {o.bundle_ids.length > 0 && (
        <Section title="Bundles" count={o.bundle_ids.length}>
          <div className="repo-refs">
            {o.bundle_ids.map((id) => {
              const b = idx.bundlesById.get(id);
              return (
                <div key={id} className={`repo-ref ${b ? "is-matched" : ""}`}>
                  <code className="repo-ref__id" title={id}>
                    {id.slice(0, 12)}…
                  </code>
                  {b ? (
                    <button type="button" className="xlink xlink--bundle" onClick={() => push({ kind: "bundle", item: b })}>
                      {b.representative_repo_id}
                    </button>
                  ) : (
                    <span className="repo-ref__hub">{idx.ready ? "not in curated slice" : "matching…"}</span>
                  )}
                </div>
              );
            })}
          </div>
        </Section>
      )}
      <Section title="Evidence references" count={o.evidence_refs.length}>
        <List items={o.evidence_refs.map((r, i) => <EvidenceItem key={i} r={r} />)} />
      </Section>
    </div>
  );
}
