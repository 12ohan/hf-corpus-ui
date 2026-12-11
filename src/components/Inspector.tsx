import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { useInspector, type InspectorItem } from "../state/inspector";
import { fmtDateTime, fmtInt, fmtPct, fmtRatio, humanize, pctOf } from "../lib/format";
import type { JsonValue } from "../types/corpus";
import { InlineCode, ModalityChip, StatusBadge, UnitPill } from "./primitives";

type Row = [ReactNode, ReactNode];

function KV({ rows }: { rows: Row[] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v], i) => (
        <div className="kv__row" key={i}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="insp-sec">
      <h4 className="insp-sec__t">{title}</h4>
      {children}
    </section>
  );
}

function List({ items }: { items: ReactNode[] }) {
  if (!items.length) return <p className="muted">— none recorded —</p>;
  return (
    <ul className="insp-list">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

function Chips({ items }: { items: string[] }) {
  if (!items.length) return <p className="muted">— none —</p>;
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

function JsonView({ v }: { v: JsonValue }): ReactNode {
  if (v === null) return <span className="muted">null</span>;
  if (Array.isArray(v)) return <List items={v.map((x, i) => <JsonView key={i} v={x} />)} />;
  if (typeof v === "object")
    return <KV rows={Object.entries(v).map(([k, x]) => [<code key={k}>{k}</code>, <JsonView key={k} v={x} />])} />;
  if (typeof v === "string") return <InlineCode text={v} />;
  return <span className="num">{String(v)}</span>;
}

const n = (x: number) => <span className="num">{fmtInt(x)}</span>;
const p = (x: number) => <span className="num">{fmtPct(x)}</span>;

function render(item: InspectorItem): { kicker: string; title: ReactNode; unit: string; body: ReactNode } {
  switch (item.kind) {
    case "funnel_stage": {
      const s = item.stage;
      return {
        kicker: `Funnel stage ${item.index + 1}`,
        title: <InlineCode text={s.stage} />,
        unit: "repos",
        body: (
          <>
            <KV
              rows={[
                ["Repos", n(s.repos)],
                ["% of full Hub", p(s.pct_of_hub)],
                [
                  "Step retention",
                  item.prev ? (
                    <span className="num">
                      {fmtPct(pctOf(s.repos, item.prev.repos))} of {fmtInt(item.prev.repos)}
                    </span>
                  ) : (
                    "— (first stage)"
                  ),
                ],
                ["Dropped vs previous", item.prev ? n(item.prev.repos - s.repos) : "—"],
              ]}
            />
            <Section title="Note">
              <p>
                <InlineCode text={s.note} />
              </p>
            </Section>
          </>
        ),
      };
    }
    case "hygiene_tier": {
      const t = item.tier;
      return {
        kicker: "Layer 3 hygiene tier",
        title: <code>{t.tier}</code>,
        unit: "bundles · repos (all L3)",
        body: (
          <KV
            rows={[
              ["Bundles", n(t.bundles)],
              ["Share of all L3 bundles", <span className="num">{fmtPct(pctOf(t.bundles, item.totalBundles))} of {fmtInt(item.totalBundles)}</span>],
              ["Repos", n(t.repos)],
              ["Share of all L3 repos", <span className="num">{fmtPct(pctOf(t.repos, item.totalRepos))} of {fmtInt(item.totalRepos)}</span>],
            ]}
          />
        ),
      };
    }
    case "task_skew": {
      const r = item.row;
      return {
        kicker: "Task skew · pipeline_tag",
        title: <code>{r.pipeline_tag}</code>,
        unit: "repos · bundles · ratios",
        body: (
          <>
            <Section title="Hub reality">
              <KV
                rows={[
                  ["Hub repos", n(r.hub_repos)],
                  ["Hub share", p(r.hub_share_pct)],
                  ["Repos with .py", n(r.has_py_repos)],
                  [<>P(has_py)</>, p(r.has_py_rate_pct)],
                  ["Has auto_map", n(r.has_auto_map_repos)],
                ]}
              />
            </Section>
            <Section title="Filter / collection bias">
              <KV
                rows={[
                  ["Collected ok repos", n(r.collected_ok_repos)],
                  [<>P(collected | has_py)</>, p(r.collection_capture_of_py_pct)],
                  ["clean_arch bundles", n(r.clean_arch_bundles)],
                  ["clean_arch repos", n(r.clean_arch_repos)],
                  ["Bundle enrichment", <span className="num">{fmtRatio(r.bundle_enrichment_ratio)}</span>],
                  ["Repo enrichment", <span className="num">{fmtRatio(r.repo_enrichment_ratio)}</span>],
                ]}
              />
              {r.collection_capture_of_py_pct > 100 && (
                <p className="callout callout--warn">
                  Capture rate exceeds 100%: more repos were collected than were counted as having a
                  <code> .py</code> file in the Hub snapshot for this tag — the two counts come from different
                  sources and are not strictly nested.
                </p>
              )}
            </Section>
          </>
        ),
      };
    }
    case "flow": {
      const f = item.flow;
      return {
        kicker: f.changed ? "Modality reassignment v1 → v2" : "Unchanged modality v1 → v2",
        title: (
          <span className="flow-title">
            <ModalityChip scope={f.from} /> → <ModalityChip scope={f.to} />
          </span>
        ),
        unit: `bundles (all ${fmtInt(item.allTotal)} L3)`,
        body: (
          <KV
            rows={[
              ["Bundles", n(f.bundles)],
              ["Changed", f.changed ? "yes" : "no"],
              ["Share of v1 source", <span className="num">{fmtPct(pctOf(f.bundles, item.v1Total))} of {fmtInt(item.v1Total)}</span>],
              ["Share of all L3 bundles", <span className="num">{fmtPct(pctOf(f.bundles, item.allTotal), 3)}</span>],
            ]}
          />
        ),
      };
    }
    case "modality_node": {
      const sorted = [...item.flows].sort((a, b) => b.bundles - a.bundles);
      return {
        kicker: `${item.side} modality scope`,
        title: <ModalityChip scope={item.scope} />,
        unit: "bundles",
        body: (
          <>
            <KV rows={[["Bundles in displayed flows", n(item.total)]]} />
            <Section title={item.side === "v1" ? "Outgoing flows" : "Incoming flows"}>
              <table className="mini-table">
                <tbody>
                  {sorted.map((f) => (
                    <tr key={`${f.from}-${f.to}`}>
                      <td>
                        <ModalityChip scope={item.side === "v1" ? f.to : f.from} />
                      </td>
                      <td className="num r">{fmtInt(f.bundles)}</td>
                      <td className="num r muted">{fmtPct(pctOf(f.bundles, item.total))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </Section>
          </>
        ),
      };
    }
    case "yearly": {
      const r = item.row;
      return {
        kicker: "Yearly temporal audit",
        title: <span className="num">{r.year}</span>,
        unit: "models (Hub rows)",
        body: (
          <KV
            rows={[
              ["Total models", n(r.total_models)],
              ["2022-03-02 epoch models", n(r.epoch_20220302_models)],
              ["createdAt > lastModified", n(r.created_after_modified)],
              ["Daily-only, missing from L0", n(r.daily_only_missing_l0)],
              ["README % (tagged, L0)", p(r.readme_pct_tagged_l0)],
              ["README % (untagged, L0)", p(r.readme_pct_untagged_l0)],
            ]}
          />
        ),
      };
    }
    case "provenance": {
      const r = item.row;
      return {
        kicker: "Row provenance",
        title: <code>{r.row_source}</code>,
        unit: "rows (model_facts)",
        body: (
          <>
            <KV
              rows={[
                ["Rows", n(r.rows)],
                ["has_mlx non-null", p(r.has_mlx_nonnull_pct)],
                ["repo_sha non-null", p(r.repo_sha_nonnull_pct)],
                ["gated non-null", p(r.gated_nonnull_pct)],
                ["pipeline_tag non-null", p(r.pipeline_tag_nonnull_pct)],
                ["param_total non-null", p(r.param_total_nonnull_pct)],
              ]}
            />
            <p className="muted small">
              Provenance rows sum to <span className="num">{fmtInt(item.rowsSum)}</span> vs the funnel's{" "}
              <span className="num">{fmtInt(item.hub)}</span> Hub models (Δ{" "}
              <span className="num">{fmtInt(item.rowsSum - item.hub)}</span>).
            </p>
          </>
        ),
      };
    }
    case "mechanism": {
      const m = item.item;
      return {
        kicker: humanize(m.family_axis),
        title: m.name,
        unit: "mechanism card",
        body: (
          <>
            <div className="insp-badges">
              <StatusBadge status={m.verification_status} />
              <code className="chip">{m.mechanism_id}</code>
            </div>
            <Section title="Computational interface">
              <JsonView v={m.computational_interface} />
            </Section>
            <Section title="Invariants">
              <List items={m.invariants.map((x) => <InlineCode key={x} text={x} />)} />
            </Section>
            <Section title="Failure modes">
              <List
                items={m.failure_modes.map((f) => (
                  <>
                    <code>{f.mode}</code> — <InlineCode text={f.mechanism} />
                  </>
                ))}
              />
            </Section>
            <Section title="Epistemic boundaries">
              <List items={m.epistemic_boundaries.map((x) => <InlineCode key={x} text={x} />)} />
            </Section>
            <Section title="Limitations">
              <List items={m.limitations.map((x) => <InlineCode key={x} text={x} />)} />
            </Section>
            <Section title="Verified repo examples">
              <Chips items={m.verified_repo_examples} />
            </Section>
            <Section title="Linked observations">
              <Chips items={m.linked_observation_ids} />
            </Section>
          </>
        ),
      };
    }
    case "observation": {
      const o = item.item;
      return {
        kicker: o.category,
        title: <InlineCode text={o.title} />,
        unit: "observation",
        body: (
          <>
            <div className="insp-badges">
              <StatusBadge status={o.effective_verification_status} />
              <code className="chip">{o.obs_id}</code>
            </div>
            <p>
              <InlineCode text={o.summary} />
            </p>
            <KV
              rows={[
                ["Unit of analysis", <code>{o.unit_of_analysis}</code>],
                ["Claim type", <code>{o.effective_claim_type ?? "untagged_legacy"}</code>],
                ["Eval cohort", <code>{o.effective_eval_cohort ?? "—"}</code>],
                ["Reviewer", <code>{o.reviewer}</code>],
                ["Created", <span className="num">{fmtDateTime(o.created_at_utc)}</span>],
                ["Ledger line", n(o.line_no)],
              ]}
            />
            <Section title={`Applied events (${o.applied_events.length})`}>
              <List
                items={o.applied_events.map((e) => (
                  <div className="evt">
                    <div className="evt__h">
                      <code>{e.record_kind}</code> · <span className="num">{fmtDateTime(e.created_at_utc)}</span> ·{" "}
                      <code>{e.reviewer}</code>
                      {e.new_verification_status && <StatusBadge status={e.new_verification_status} />}
                    </div>
                    <p className="small">
                      <InlineCode text={e.reason} />
                    </p>
                  </div>
                ))}
              />
            </Section>
          </>
        ),
      };
    }
    case "niche": {
      const x = item.item;
      return {
        kicker: `${x.niche_scope} · ${x.resolution} · niche ${x.niche_id}`,
        title: <InlineCode text={x.auto_label} />,
        unit: "lineages · bundles",
        body: (
          <>
            <KV
              rows={[
                ["Lineages", n(x.size_lineages)],
                ["Bundles", n(x.size_bundles)],
                ["Repos", n(x.size_repos)],
                ["Distinct authors", n(x.distinct_authors)],
                ["Cohesion (mean sim)", <span className="num">{x.cohesion_mean_sim}</span>],
                ["External separation", <span className="num">{x.external_separation}</span>],
                ["Mean novelty frac", <span className="num">{x.mean_novelty_frac}</span>],
                ["Medoid repo", <code>{x.medoid_repo_id}</code>],
              ]}
            />
            <Section title="Top classes">
              <Chips items={x.top_classes} />
            </Section>
            <Section title="Exemplar repos">
              <Chips items={x.exemplar_repos} />
            </Section>
          </>
        ),
      };
    }
    case "bundle": {
      const b = item.item;
      return {
        kicker: "clean_arch bundle (curated slice)",
        title: <code>{b.representative_repo_id}</code>,
        unit: "bundle",
        body: (
          <>
            <div className="insp-badges">
              <ModalityChip scope={b.v2_modality_scope} />
              <code className="chip">{b.fit_status}</code>
              {b.modality_changed && <code className="chip">v1: {b.v1_modality_scope}</code>}
            </div>
            <KV
              rows={[
                ["model_type", <code>{b.model_type ?? "—"}</code>],
                ["Repos", n(b.repo_count)],
                ["Max likes", n(b.max_likes)],
                ["Nearest baseline", <code>{b.nearest_baseline_file}</code>],
                ["Min baseline similarity", <span className="num">{b.min_baseline_similarity}</span>],
                ["AST novelty frac", <span className="num">{b.ast_novelty_frac}</span>],
                ["Code truncated", b.is_code_truncated ? "yes" : "no"],
                ["Custom kernel", b.has_custom_kernel ? "yes" : "no"],
              ]}
            />
            <Section title="Added classes">
              <Chips items={b.added_classes} />
            </Section>
          </>
        ),
      };
    }
    case "pair": {
      const x = item.item;
      return {
        kicker: `Component mutual pair · ${x.scope_role_slice}`,
        title: (
          <>
            <code>{x.src_example_qualname}</code> ↔ <code>{x.dst_example_qualname}</code>
          </>
        ),
        unit: "pair",
        body: (
          <KV
            rows={[
              ["Source", <code>{x.src_example_repo_id}</code>],
              ["Target", <code>{x.dst_example_repo_id}</code>],
              ["Similarity", <span className="num">{x.sim}</span>],
              ["Evidence overlap", <span className="num">{x.evidence_overlap}</span>],
              ["Mutual rank", n(x.mutual_rank)],
              ["Cross-modality", x.is_cross_modality ? "yes" : "no"],
            ]}
          />
        ),
      };
    }
    case "code_sample": {
      const c = item.item;
      return {
        kicker: c.repo_id,
        title: <code>{c.canonical_rfilename}</code>,
        unit: "code file",
        body: (
          <>
            <div className="insp-badges">
              <ModalityChip scope={c.modality} />
            </div>
            <KV
              rows={[
                ["LOC", n(c.loc)],
                ["Nearest baseline", <code>{c.nearest_baseline_file}</code>],
                ["Baseline similarity", <span className="num">{c.baseline_similarity}</span>],
                ["Added classes", n(c.added_classes.length)],
                ["Added methods", n(c.added_methods.length)],
                ["Truncated for preview", c.truncated_for_preview ? "yes" : "no"],
              ]}
            />
            <Section title="Added classes">
              <Chips items={c.added_classes} />
            </Section>
          </>
        ),
      };
    }
  }
}

export function InspectorDrawer() {
  const { item, close } = useInspector();
  const panelRef = useRef<HTMLDivElement | null>(null);
  const lastFocus = useRef<Element | null>(null);

  useEffect(() => {
    if (!item) return;
    lastFocus.current = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const lf = lastFocus.current;
      if (lf instanceof HTMLElement || lf instanceof SVGElement) lf.focus({ preventScroll: true });
    };
  }, [item, close]);

  if (!item) return null;
  const r = render(item);
  return (
    <div className="drawer-root" data-testid="inspector">
      <div className="drawer-backdrop" data-testid="inspector-backdrop" onClick={close} />
      <aside
        className="drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Detail inspector"
        ref={panelRef}
        tabIndex={-1}
      >
        <header className="drawer__head">
          <div className="drawer__kicker">
            <span>Detail Inspector · {r.kicker}</span>
            <UnitPill unit={r.unit} />
          </div>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close inspector">
            <X size={16} />
          </button>
        </header>
        <h2 className="drawer__title">{r.title}</h2>
        <div className="drawer__body">{r.body}</div>
      </aside>
    </div>
  );
}
