import { useMemo, type ReactNode } from "react";
import { Boxes, FileCode2, FlaskConical, ScrollText } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import type { Bundle, CodeSample, JsonValue, Mechanism, Observation } from "../../types/corpus";
import { useInspector } from "../../state/inspector";
import { InlineCode, StatusBadge } from "../primitives";

export type Row = [ReactNode, ReactNode];

export function KV({ rows, testId }: { rows: Row[]; testId?: string }) {
  return (
    <dl className="kv" data-testid={testId}>
      {rows.map(([k, v], i) => (
        <div className="kv__row" key={i}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Section({
  title,
  count,
  children,
  testId,
}: {
  title: string;
  count?: number;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <section className="insp-sec" data-testid={testId}>
      <h4 className="insp-sec__t">
        {title}
        {count !== undefined && <span className="insp-sec__n num">{count}</span>}
      </h4>
      {children}
    </section>
  );
}

export function List({ items }: { items: ReactNode[] }) {
  if (!items.length) return <p className="muted small">— none recorded —</p>;
  return (
    <ul className="insp-list">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

/** A list of free-text strings (backticks rendered as code). */
export function TextList({ items }: { items: string[] }) {
  return <List items={items.map((x, i) => <InlineCode key={i} text={x} />)} />;
}

export function Chips({ items }: { items: string[] }) {
  if (!items.length) return <p className="muted small">— none —</p>;
  return (
    <div className="chips">
      {items.map((x) => (
        <code key={x} className="chip">
          {x}
        </code>
      ))}
    </div>
  );
}

export function JsonView({ v }: { v: JsonValue }): ReactNode {
  if (v === null) return <span className="muted">null</span>;
  if (Array.isArray(v)) return <List items={v.map((x, i) => <JsonView key={i} v={x} />)} />;
  if (typeof v === "object")
    return <KV rows={Object.entries(v).map(([k, x]) => [<code key={k}>{k}</code>, <JsonView key={k} v={x} />])} />;
  if (typeof v === "string") return <InlineCode text={v} />;
  return <span className="num">{String(v)}</span>;
}

/* ─────────────── Lazy repo matching (bundles / code_samples) ─────────────── */

export interface RepoIndex {
  ready: boolean;
  bundlesByRepo: Map<string, Bundle[]>;
  bundlesById: Map<string, Bundle>;
  codeByRepo: Map<string, CodeSample[]>;
  codeBySha: Map<string, CodeSample>;
}

/** Loads `bundles.json` + `code_samples.json` only when a component that needs them mounts. */
export function useRepoIndex(): RepoIndex {
  const b = useCorpusFile("bundles");
  const c = useCorpusFile("code_samples");
  return useMemo(() => {
    const bundlesByRepo = new Map<string, Bundle[]>();
    const bundlesById = new Map<string, Bundle>();
    const codeByRepo = new Map<string, CodeSample[]>();
    const codeBySha = new Map<string, CodeSample>();
    if (b.status === "ready")
      for (const x of b.data.bundles) {
        bundlesById.set(x.observed_bundle_id, x);
        bundlesByRepo.set(x.representative_repo_id, [...(bundlesByRepo.get(x.representative_repo_id) ?? []), x]);
      }
    if (c.status === "ready")
      for (const x of c.data.samples) {
        codeBySha.set(x.file_sha256, x);
        codeByRepo.set(x.repo_id, [...(codeByRepo.get(x.repo_id) ?? []), x]);
      }
    return {
      ready: b.status !== "loading" && c.status !== "loading",
      bundlesByRepo,
      bundlesById,
      codeByRepo,
      codeBySha,
    };
  }, [b, c]);
}

/**
 * Code samples reachable from a repo: files exported under that repo id, plus the primary file of any curated
 * bundle represented by the repo (deduplicated files are exported once, under one repo, so a bundle's
 * `primary_file_sha256` can resolve to a sample listed under another repo). Deduplicated by `file_sha256`.
 */
export function codeForRepo(idx: RepoIndex, repo: string): { code: CodeSample; shared: boolean }[] {
  const out = new Map<string, { code: CodeSample; shared: boolean }>();
  for (const c of idx.codeByRepo.get(repo) ?? []) out.set(c.file_sha256, { code: c, shared: false });
  for (const b of idx.bundlesByRepo.get(repo) ?? []) {
    const c = idx.codeBySha.get(b.primary_file_sha256);
    if (c && !out.has(c.file_sha256)) out.set(c.file_sha256, { code: c, shared: c.repo_id !== repo });
  }
  return [...out.values()];
}

export type RepoProvenance = "slice" | "corpus-artifact" | "not-in-slice";

/** Where a referenced id lives when it has no curated Bundle/Code match. */
export function repoProvenance(repo: string, matched: boolean): RepoProvenance {
  if (matched) return "slice";
  return repo.startsWith("corpus/") ? "corpus-artifact" : "not-in-slice";
}
export const PROVENANCE_LABEL: Record<Exclude<RepoProvenance, "slice">, string> = {
  "corpus-artifact": "corpus artifact",
  "not-in-slice": "not in curated slice",
};

/** Bundle + Code cross-link buttons for one repo id, or its provenance label when nothing matches. */
export function RepoLinks({ repo, idx, onBundle, onCode }: {
  repo: string;
  idx: RepoIndex;
  onBundle: (b: Bundle) => void;
  onCode: (c: CodeSample) => void;
}) {
  const bundles = idx.bundlesByRepo.get(repo) ?? [];
  const code = codeForRepo(idx, repo);
  const prov = repoProvenance(repo, bundles.length + code.length > 0);
  return (
    <>
      {bundles.map((b) => (
        <button
          key={b.observed_bundle_id}
          type="button"
          className="xlink xlink--bundle"
          onClick={() => onBundle(b)}
          data-testid="xlink-bundle"
          data-bundle={b.observed_bundle_id}
        >
          <Boxes size={11} aria-hidden /> Bundle
        </button>
      ))}
      {code.map(({ code: c, shared }) => (
        <button
          key={c.file_sha256}
          type="button"
          className="xlink xlink--code"
          onClick={() => onCode(c)}
          data-testid="xlink-code"
          data-sha={c.file_sha256}
          data-shared={shared ? "1" : "0"}
          title={shared ? `Same file (sha256) exported under ${c.repo_id}: ${c.canonical_rfilename}` : c.canonical_rfilename}
        >
          <FileCode2 size={11} aria-hidden /> {shared ? "Code · shared file" : "Code"}
        </button>
      ))}
      {prov !== "slice" && (
        <span className="repo-ref__hub" data-testid="repo-provenance" data-provenance={idx.ready ? prov : "pending"}>
          {idx.ready ? PROVENANCE_LABEL[prov] : "matching…"}
        </span>
      )}
    </>
  );
}

/** Repo chips that become Bundle / Code cross-links when the repo exists in the curated slices. */
export function RepoRefs({ repos, testId }: { repos: string[]; testId?: string }) {
  const idx = useRepoIndex();
  const { push } = useInspector();
  const uniq = [...new Set(repos)];
  if (!uniq.length) return <p className="muted small">— none —</p>;
  return (
    <div className="repo-refs" data-testid={testId}>
      {uniq.map((r) => {
        const matched = (idx.bundlesByRepo.get(r)?.length ?? 0) + codeForRepo(idx, r).length > 0;
        return (
          <div key={r} className={`repo-ref ${matched ? "is-matched" : ""}`} data-testid="repo-ref" data-repo={r}>
            <code className="repo-ref__id">{r}</code>
            <RepoLinks
              repo={r}
              idx={idx}
              onBundle={(b) => push({ kind: "bundle", item: b })}
              onCode={(c) => push({ kind: "code_sample", item: c })}
            />
          </div>
        );
      })}
    </div>
  );
}

export function ObsLink({ obs, note, errata, via }: { obs: Observation; note?: ReactNode; errata?: boolean; via?: string }) {
  const { push } = useInspector();
  return (
    <button
      type="button"
      className={`xrow ${errata ? "xrow--errata" : ""}`}
      onClick={() => push({ kind: "observation", item: obs })}
      data-testid="xlink-obs"
      data-obs={obs.obs_id}
      data-status={obs.effective_verification_status ?? "untagged_legacy"}
      data-errata={errata === undefined ? undefined : errata ? "1" : "0"}
      data-via={via}
    >
      <ScrollText size={12} aria-hidden className="xrow__icon" />
      <StatusBadge status={obs.effective_verification_status} />
      {errata && (
        <span className="errata-chip" data-testid="errata-chip">
          errata
        </span>
      )}
      <span className="xrow__t">
        <InlineCode text={obs.title} />
        {note}
      </span>
      <code className="xrow__id">{obs.obs_id}</code>
    </button>
  );
}

export function MechLink({ mech, children, via }: { mech: Mechanism; children?: ReactNode; via?: string }) {
  const { push } = useInspector();
  return (
    <button
      type="button"
      className="xrow"
      onClick={() => push({ kind: "mechanism", item: mech })}
      data-testid="xlink-mech"
      data-mech={mech.mechanism_id}
      data-status={mech.verification_status}
      data-via={via}
    >
      <FlaskConical size={12} aria-hidden className="xrow__icon" />
      <StatusBadge status={mech.verification_status} />
      <span className="xrow__t">
        {mech.name}
        {children}
      </span>
    </button>
  );
}

export function ShaChip({ label, sha }: { label: string; sha: string }) {
  return (
    <span className="sha-chip" title={sha}>
      <span className="sha-chip__k">{label}</span>
      <code>{sha.length > 16 ? `${sha.slice(0, 12)}…` : sha}</code>
    </span>
  );
}
