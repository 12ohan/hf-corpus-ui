import { ArrowLeftRight, Boxes, FileCode2, Pin, X } from "lucide-react";
import type { ModalityScope, MutualPair } from "../../types/corpus";
import { fmtInt, fmtScore } from "../../lib/format";
import { useInspector } from "../../state/inspector";
import { ModalityChip } from "../../components/primitives";
import { codeForRepo, PROVENANCE_LABEL, repoProvenance, useRepoIndex } from "../../components/dossiers/shared";
import { goToCode } from "../../lib/router";
import { PairModalityBadge } from "../../components/PairModalityBadge";

function Side({
  label,
  qualname,
  repo,
  author,
  mods,
  role,
  repoCount,
  testId,
  inDrawer,
}: {
  label: string;
  qualname: string;
  repo: string;
  author: string;
  mods: ModalityScope[];
  role: string;
  repoCount: number;
  testId: string;
  inDrawer: boolean;
}) {
  const idx = useRepoIndex();
  const { open, push, close } = useInspector();
  const bundles = idx.bundlesByRepo.get(repo) ?? [];
  const code = codeForRepo(idx, repo);
  const prov = repoProvenance(repo, bundles.length + code.length > 0);
  return (
    <div className="pair-side" data-testid={testId}>
      <div className="pair-side__k">{label}</div>
      <code className="pair-side__q" data-testid={`${testId}-qualname`}>
        {qualname}
      </code>
      <dl className="pair-side__dl">
        <div>
          <dt>repo</dt>
          <dd>
            <code className="pair-side__repo">{repo}</code>
          </dd>
        </div>
        <div>
          <dt>author</dt>
          <dd>
            <code>{author}</code>
          </dd>
        </div>
        <div>
          <dt>modalities</dt>
          <dd className="pair-side__mods">
            {mods.length ? (
              mods.map((m) => <ModalityChip key={m} scope={m} />)
            ) : (
              <>
                <ModalityChip scope="unknown" /> <span className="muted small">no known modality</span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>scope role</dt>
          <dd>
            <code>{role}</code>
          </dd>
        </div>
        <div>
          <dt>repos sharing it</dt>
          <dd className="num">{fmtInt(repoCount)}</dd>
        </div>
      </dl>
      <div className="pair-side__links">
        {bundles.map((b) => (
          <button
            key={b.observed_bundle_id}
            type="button"
            className="xlink xlink--bundle"
            data-testid="pair-bundle-link"
            onClick={() => (inDrawer ? push({ kind: "bundle", item: b }) : open({ kind: "bundle", item: b }))}
          >
            <Boxes size={11} aria-hidden /> Bundle
          </button>
        ))}
        {code.map(({ code: c, shared }) => (
          <button
            key={c.file_sha256}
            type="button"
            className="xlink xlink--code"
            data-testid="pair-code-link"
            data-sha={c.file_sha256}
            data-shared={shared ? "1" : "0"}
            title={shared ? `Same file (sha256) exported under ${c.repo_id}: ${c.canonical_rfilename}` : c.canonical_rfilename}
            onClick={() => {
              // Inside the inspector: stay in the drawer and keep Back history. On the Resonance page: jump.
              if (inDrawer) push({ kind: "code_sample", item: c });
              else {
                close();
                goToCode(c.file_sha256);
              }
            }}
          >
            <FileCode2 size={11} aria-hidden /> {shared ? "Code · shared file" : "Code"}
          </button>
        ))}
        {prov !== "slice" && (
          <span className="repo-ref__hub" data-testid="repo-provenance" data-provenance={idx.ready ? prov : "pending"}>
            {idx.ready ? PROVENANCE_LABEL[prov] : "matching…"}
          </span>
        )}
      </div>
    </div>
  );
}

/** Side-by-side view of one reciprocal pair. Used in the Resonance view and the inspector. */
export function PairPanel({
  p,
  index,
  mode,
  onClear,
  inDrawer = false,
}: {
  p: MutualPair | null;
  index: number | null;
  mode: "hover" | "pinned";
  onClear?: () => void;
  inDrawer?: boolean;
}) {
  if (!p)
    return (
      <div className="pair-panel is-empty" data-testid="pair-panel" data-state="empty">
        <ArrowLeftRight size={18} aria-hidden />
        <p>Hover or click a chord, or click a table row, to compare both sides of a pair.</p>
      </div>
    );
  return (
    <div className="pair-panel" data-testid="pair-panel" data-state={mode} data-pair={index ?? undefined}>
      {!inDrawer && (
        <div className="pair-panel__bar">
          <span className={`pair-panel__mode ${mode === "pinned" ? "is-pinned" : ""}`}>
            {mode === "pinned" ? (
              <>
                <Pin size={11} aria-hidden /> pinned
              </>
            ) : (
              "preview (hover)"
            )}
          </span>
          {index !== null && <code className="small muted">pair #{index}</code>}
          {onClear && mode === "pinned" && (
            <button type="button" className="icon-btn icon-btn--sm" aria-label="Clear selection" onClick={onClear} data-testid="pair-clear">
              <X size={13} />
            </button>
          )}
        </div>
      )}
      <div className="pair-panel__meta">
        <code className="chip">{p.scope_role_slice}</code>
        <PairModalityBadge p={p} testId="pair-cross" />
      </div>
      <div className="pair-metrics">
        <div className="pair-metric">
          <span className="pair-metric__l">sim</span>
          <span className="pair-metric__v num" data-testid="pair-sim">
            {fmtScore(p.sim)}
          </span>
          <span className="meter__track pair-metric__track" aria-hidden>
            <span className="meter__fill" style={{ width: `${p.sim * 100}%` }} />
          </span>
        </div>
        <div className="pair-metric">
          <span className="pair-metric__l">evidence_overlap</span>
          <span className="pair-metric__v num" data-testid="pair-overlap">
            {fmtScore(p.evidence_overlap)}
          </span>
          <span className="meter__track pair-metric__track" aria-hidden>
            <span className="meter__fill" style={{ width: `${p.evidence_overlap * 100}%` }} />
          </span>
        </div>
        <div className="pair-metric">
          <span className="pair-metric__l">mutual_rank</span>
          <span className="pair-metric__v num" data-testid="pair-rank">
            {fmtInt(p.mutual_rank)}
          </span>
        </div>
      </div>
      <div className="pair-sides">
        <Side
          label="src"
          qualname={p.src_example_qualname}
          repo={p.src_example_repo_id}
          author={p.src_author}
          mods={p.src_known_modalities}
          role={p.src_scope_role}
          repoCount={p.src_repo_count}
          testId="pair-src"
          inDrawer={inDrawer}
        />
        <div className="pair-sides__mid" aria-hidden>
          <ArrowLeftRight size={16} />
        </div>
        <Side
          label="dst"
          qualname={p.dst_example_qualname}
          repo={p.dst_example_repo_id}
          author={p.dst_author}
          mods={p.dst_known_modalities}
          role={p.dst_scope_role}
          repoCount={p.dst_repo_count}
          testId="pair-dst"
          inDrawer={inDrawer}
        />
      </div>
    </div>
  );
}
