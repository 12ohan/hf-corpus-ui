import { useEffect, useRef, type ReactNode } from "react";
import { ArrowLeft, Boxes, ExternalLink, FileCode2, X } from "lucide-react";
import { itemLabel, useInspector, type InspectorItem } from "../state/inspector";
import { fmtInt, fmtPct, fmtPct2, fmtRatio, humanize, pctOf } from "../lib/format";
import { goToCode, navigate, type ViewId } from "../lib/router";
import { nicheKey } from "../lib/keys";
import { peek } from "../data/client";
import type { CodeSample } from "../types/corpus";
import { InlineCode, ModalityChip, UnitPill } from "./primitives";
import { Chips, KV, Section, useRepoIndex } from "./dossiers/shared";
import { MechanismDossier } from "./dossiers/MechanismDossier";
import { ObservationDossier } from "./dossiers/ObservationDossier";
import { NicheDossier } from "./dossiers/NicheDossier";
import { BundleDossier } from "./dossiers/BundleDossier";
import { PairPanel } from "../views/resonance/PairPanel";
import { useFocusTrap } from "../lib/useFocusTrap";

function CodeSampleActions({ c }: { c: CodeSample }) {
  const idx = useRepoIndex();
  const { push, close } = useInspector();
  const b = idx.bundlesById.get(c.bundle_id);
  return (
    <div className="repo-ref">
      <button
        type="button"
        className="code-btn"
        onClick={() => {
          close();
          goToCode(c.file_sha256);
        }}
        data-testid="view-source"
        data-sha={c.file_sha256}
      >
        <FileCode2 size={12} aria-hidden /> View Source Code
      </button>
      {b && (
        <button type="button" className="xlink xlink--bundle" onClick={() => push({ kind: "bundle", item: b })} data-testid="xlink-bundle">
          <Boxes size={11} aria-hidden /> Bundle
        </button>
      )}
    </div>
  );
}

/** Where "Open in tab" jumps for entity kinds. */
function tabTarget(it: InspectorItem): { view: ViewId; params?: Record<string, string> } | null {
  switch (it.kind) {
    case "mechanism":
      return { view: "mechanisms", params: { focus: it.item.mechanism_id } };
    case "observation":
      return { view: "ledger", params: { focus: it.item.obs_id } };
    case "bundle":
      return { view: "niches", params: { tab: "bundles", focus: it.item.observed_bundle_id } };
    case "niche":
      return { view: "niches", params: { tab: "niches", focus: nicheKey(it.item) } };
    case "pair": {
      const i = peek("mutual_pairs")?.pairs.indexOf(it.item) ?? -1;
      return { view: "resonance", params: i >= 0 ? { focus: String(i) } : undefined };
    }
    case "code_sample":
      return { view: "code", params: { sha: it.item.file_sha256 } };
    default:
      return null;
  }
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
                  !item.prev || !item.transition ? (
                    "— (first stage)"
                  ) : item.transition.retention !== null ? (
                    <span className="num" data-testid="funnel-retention">
                      {fmtPct2(item.transition.retention)} of {fmtInt(item.prev.repos)}
                    </span>
                  ) : (
                    <span data-testid="funnel-retention">— (non-nested)</span>
                  ),
                ],
                [
                  "Dropped vs previous",
                  !item.prev || !item.transition ? (
                    "—"
                  ) : item.transition.dropped !== null ? (
                    n(item.transition.dropped)
                  ) : (
                    <span data-testid="funnel-dropped">— (non-nested)</span>
                  ),
                ],
              ]}
            />
            {item.transition && !item.transition.nested && item.transition.reason && (
              <p className="callout callout--provisional" data-testid="funnel-nonnested-callout">
                <b>
                  Stage {item.transition.from}→{item.transition.to} is not nested.
                </b>{" "}
                <InlineCode text={item.transition.reason} /> The ratio of the two counts is not a retention rate.
              </p>
            )}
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
        body: <MechanismDossier m={m} />,
      };
    }
    case "observation": {
      const o = item.item;
      return {
        kicker: `${o.category} · ${o.unit_of_analysis}`,
        title: <InlineCode text={o.title} />,
        unit: "observation · ledger events",
        body: <ObservationDossier o={o} />,
      };
    }
    case "niche": {
      const x = item.item;
      return {
        kicker: `${x.niche_scope} · ${x.resolution} · niche ${x.niche_id}`,
        title: <InlineCode text={x.auto_label} />,
        unit: "niche · lineages · bundles",
        body: <NicheDossier n={x} />,
      };
    }
    case "bundle": {
      const b = item.item;
      return {
        kicker: "clean_arch bundle · curated slice",
        title: <code>{b.representative_repo_id}</code>,
        unit: "bundle",
        body: <BundleDossier b={b} />,
      };
    }
    case "pair": {
      const x = item.item;
      const file = peek("mutual_pairs");
      const i = file ? file.pairs.indexOf(x) : -1;
      return {
        kicker: `Component mutual pair · ${x.scope_role_slice}`,
        title: (
          <>
            <code>{x.src_example_qualname}</code> ↔ <code>{x.dst_example_qualname}</code>
          </>
        ),
        unit: "pair",
        body: (
          <>
            {file && (
              <p className="muted small num">
                One of {fmtInt(file.exported_count)} exported / {fmtInt(file.total_component_mutual_pairs)} component mutual pairs.
              </p>
            )}
            <PairPanel p={x} index={i >= 0 ? i : null} mode="pinned" inDrawer />
          </>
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
            <CodeSampleActions c={c} />
            <KV
              rows={[
                ["LOC", n(c.loc)],
                ["Bytes", n(c.bytes)],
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
  const { item, stack, close, back, jump } = useInspector();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const isOpen = item !== null;

  // Modal focus: Tab stays in the drawer, the page behind is inert, focus returns to the opener on close.
  // Escape is handled once, by the app shell's modal stack (palette first, then this drawer).
  useFocusTrap(rootRef, isOpen);

  // Each history step starts at the top of the drawer.
  useEffect(() => {
    if (!item || !panelRef.current) return;
    panelRef.current.scrollTop = 0;
    panelRef.current.focus({ preventScroll: true });
  }, [item]);

  if (!item) return null;
  const r = render(item);
  const prev = stack.length > 1 ? stack[stack.length - 2] : null;
  const tab = tabTarget(item);
  return (
    <div className="drawer-root" data-testid="inspector" data-kind={item.kind} data-depth={stack.length} ref={rootRef}>
      <div className="drawer-backdrop" data-testid="inspector-backdrop" onClick={close} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Detail inspector" ref={panelRef} tabIndex={-1}>
        <div className="drawer__nav">
          {prev ? (
            <button type="button" className="drawer__back" onClick={back} data-testid="inspector-back" title={`Back to ${itemLabel(prev)}`}>
              <ArrowLeft size={14} aria-hidden />
              <span className="drawer__back-l">{itemLabel(prev)}</span>
            </button>
          ) : (
            <span />
          )}
          <div className="drawer__nav-r">
            {tab && (
              <button
                type="button"
                className="drawer__tab"
                data-testid="inspector-open-tab"
                onClick={() => {
                  close();
                  navigate(tab.view, tab.params);
                }}
              >
                <ExternalLink size={13} aria-hidden /> Open in tab
              </button>
            )}
            <button type="button" className="icon-btn" onClick={close} aria-label="Close inspector">
              <X size={16} />
            </button>
          </div>
        </div>
        {stack.length > 1 && (
          <ol className="drawer__crumbs" aria-label="Inspector history" data-testid="inspector-crumbs">
            {stack.map((s, i) =>
              i === stack.length - 1 ? (
                <li key={i} className="is-current" aria-current="step" data-testid="inspector-crumb" data-depth={i + 1}>
                  {itemLabel(s)}
                </li>
              ) : (
                <li key={i}>
                  <button
                    type="button"
                    className="drawer__crumb"
                    onClick={() => jump(i)}
                    title={`Back to ${itemLabel(s)}`}
                    data-testid="inspector-crumb"
                    data-depth={i + 1}
                  >
                    {itemLabel(s)}
                  </button>
                </li>
              ),
            )}
          </ol>
        )}
        <header className="drawer__head">
          <div className="drawer__kicker">
            <span>Detail Inspector · {r.kicker}</span>
            <UnitPill unit={r.unit} />
          </div>
        </header>
        <h2 className="drawer__title">{r.title}</h2>
        <div className="drawer__body">{r.body}</div>
      </aside>
    </div>
  );
}
