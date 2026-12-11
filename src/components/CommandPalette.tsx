import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Boxes, FileCode2, FlaskConical, LayoutGrid, Network, ScrollText, Search, Waypoints } from "lucide-react";
import { ENTITY_FILES, isLoaded, load, peek, subscribe } from "../data/client";
import { navigate, VIEWS } from "../lib/router";
import { plain } from "../lib/format";
import { useInspector, type InspectorItem } from "../state/inspector";
import { InlineCode, StatusBadge } from "./primitives";

type HitType = "view" | "mechanism" | "observation" | "niche" | "bundle" | "pair" | "code";

interface Entry {
  key: string;
  type: HitType;
  title: string;
  sub: string;
  status?: string | null;
  hay: string;
  run: () => void;
}

const TYPE_LABEL: Record<HitType, string> = {
  view: "Views",
  mechanism: "Mechanisms",
  observation: "Observations",
  niche: "Niches",
  bundle: "Bundles",
  pair: "Mutual pairs",
  code: "Code samples",
};

const TYPE_ICON: Record<HitType, typeof Search> = {
  view: LayoutGrid,
  mechanism: FlaskConical,
  observation: ScrollText,
  niche: Waypoints,
  bundle: Boxes,
  pair: Network,
  code: FileCode2,
};

const MAX_PER_TYPE = 8;

function useLoadedVersion(): number {
  const ver = useRef(0);
  return useSyncExternalStore(
    (cb) =>
      subscribe(() => {
        ver.current += 1;
        cb();
      }),
    () => ver.current,
  );
}

function buildIndex(open: (i: InspectorItem) => void, close: () => void): Entry[] {
  const out: Entry[] = [];
  const go = (it: InspectorItem) => () => {
    close();
    open(it);
  };
  for (const v of VIEWS) {
    out.push({
      key: `view:${v.id}`,
      type: "view",
      title: v.label,
      sub: `#/${v.id} · ${v.description}`,
      hay: `${v.label} ${v.short} ${v.id} ${v.description}`.toLowerCase(),
      run: () => {
        close();
        navigate(v.id);
      },
    });
  }
  const mech = peek("mechanisms");
  mech?.mechanisms.forEach((m) =>
    out.push({
      key: `m:${m.mechanism_id}`,
      type: "mechanism",
      title: m.name,
      sub: `${m.mechanism_id} · ${m.family_axis}`,
      status: m.verification_status,
      hay: `${m.name} ${m.mechanism_id} ${m.family_axis} ${m.verification_status}`.toLowerCase(),
      run: go({ kind: "mechanism", item: m }),
    }),
  );
  const obs = peek("observations");
  obs?.observations.forEach((o) =>
    out.push({
      key: `o:${o.obs_id}`,
      type: "observation",
      title: o.title,
      sub: `${o.obs_id} · ${o.unit_of_analysis}`,
      status: o.effective_verification_status,
      hay: `${o.title} ${o.obs_id} ${o.category} ${o.effective_verification_status ?? "untagged_legacy"} ${o.repo_ids.join(" ")}`.toLowerCase(),
      run: go({ kind: "observation", item: o }),
    }),
  );
  const niches = peek("niches");
  niches?.niches.forEach((x) =>
    out.push({
      key: `n:${x.niche_scope}:${x.resolution}:${x.niche_id}`,
      type: "niche",
      title: x.auto_label,
      sub: `${x.niche_scope} · ${x.resolution} · niche ${x.niche_id} · ${x.medoid_repo_id}`,
      hay: `${x.auto_label} ${x.niche_scope} ${x.resolution} ${x.medoid_repo_id} ${x.top_classes.join(" ")}`.toLowerCase(),
      run: go({ kind: "niche", item: x }),
    }),
  );
  const bundles = peek("bundles");
  bundles?.bundles.forEach((b) =>
    out.push({
      key: `b:${b.observed_bundle_id}`,
      type: "bundle",
      title: b.representative_repo_id,
      sub: `${b.v2_modality_scope} · ${b.model_type ?? "—"} · ${b.fit_status}`,
      hay: `${b.representative_repo_id} ${b.model_type ?? ""} ${b.v2_modality_scope} ${b.added_classes.join(" ")}`.toLowerCase(),
      run: go({ kind: "bundle", item: b }),
    }),
  );
  const pairs = peek("mutual_pairs");
  pairs?.pairs.forEach((x, i) =>
    out.push({
      key: `p:${i}`,
      type: "pair",
      title: `${x.src_example_qualname} ↔ ${x.dst_example_qualname}`,
      sub: `${x.src_example_repo_id} ↔ ${x.dst_example_repo_id} · sim ${x.sim}`,
      hay: `${x.src_example_qualname} ${x.dst_example_qualname} ${x.src_example_repo_id} ${x.dst_example_repo_id} ${x.scope_role_slice}`.toLowerCase(),
      run: go({ kind: "pair", item: x }),
    }),
  );
  const code = peek("code_samples");
  code?.samples.forEach((c) =>
    out.push({
      key: `c:${c.file_sha256}`,
      type: "code",
      title: `${c.repo_id}/${c.canonical_rfilename}`,
      sub: `${c.modality} · ${c.loc} LOC · ${c.nearest_baseline_file}`,
      hay: `${c.repo_id} ${c.canonical_rfilename} ${c.modality} ${c.added_classes.join(" ")}`.toLowerCase(),
      run: go({ kind: "code_sample", item: c }),
    }),
  );
  return out;
}

function search(index: Entry[], q: string): Entry[] {
  const terms = q.toLowerCase().trim().split(/\s+/).filter(Boolean);
  const perType = new Map<HitType, { e: Entry; s: number }[]>();
  for (const e of index) {
    let score = 0;
    if (terms.length) {
      let ok = true;
      for (const t of terms) {
        const i = e.hay.indexOf(t);
        if (i < 0) {
          ok = false;
          break;
        }
        score += i === 0 ? 3 : e.title.toLowerCase().includes(t) ? 2 : 1;
      }
      if (!ok) continue;
    } else if (e.type !== "view") continue;
    const arr = perType.get(e.type) ?? [];
    arr.push({ e, s: score });
    perType.set(e.type, arr);
  }
  const order: HitType[] = ["view", "mechanism", "observation", "niche", "bundle", "pair", "code"];
  return order.flatMap((t) =>
    (perType.get(t) ?? [])
      .sort((a, b) => b.s - a.s)
      .slice(0, MAX_PER_TYPE)
      .map((x) => x.e),
  );
}

export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { open: openInspector } = useInspector();
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const version = useLoadedVersion();
  const hydrated = ENTITY_FILES.every(isLoaded);

  useEffect(() => {
    if (!open) return;
    setQ("");
    setActive(0);
    // Lazy hydration: entity files are only fetched once the palette is used.
    ENTITY_FILES.forEach((f) => void load(f).catch(() => undefined));
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  const index = useMemo(() => buildIndex(openInspector, onClose), [openInspector, onClose, version]);
  const results = useMemo(() => search(index, q), [index, q]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!open) return null;

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(results.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      results[active]?.run();
    } else if (e.key === "Escape") {
      e.preventDefault();
      onClose();
    }
  };

  let lastType: HitType | null = null;
  return (
    <div className="palette-root" data-testid="palette">
      <div className="palette-backdrop" onClick={onClose} />
      <div className="palette" role="dialog" aria-modal="true" aria-label="Command palette" onKeyDown={onKey}>
        <div className="palette__input">
          <Search size={16} aria-hidden />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search views, mechanisms, observations, niches, bundles, code…"
            aria-label="Search"
            role="combobox"
            aria-expanded="true"
            aria-controls="palette-list"
            aria-activedescendant={results[active] ? `pal-${active}` : undefined}
            data-testid="palette-input"
          />
          <kbd>esc</kbd>
        </div>
        <div className="palette__status" data-testid="palette-status">
          {hydrated ? (
            <>
              Indexed <span className="num">{index.length.toLocaleString("en-US")}</span> entries
            </>
          ) : (
            <>Hydrating entity indexes…</>
          )}
        </div>
        <div className="palette__list" id="palette-list" role="listbox" ref={listRef}>
          {results.length === 0 && <div className="palette__empty">No matches.</div>}
          {results.map((r, i) => {
            const header = r.type !== lastType;
            lastType = r.type;
            const Icon = TYPE_ICON[r.type];
            return (
              <div key={r.key}>
                {header && <div className="palette__group">{TYPE_LABEL[r.type]}</div>}
                <div
                  id={`pal-${i}`}
                  data-idx={i}
                  role="option"
                  aria-selected={i === active}
                  className={`palette__item ${i === active ? "is-active" : ""}`}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => r.run()}
                  data-testid="palette-item"
                  data-type={r.type}
                >
                  <Icon size={14} className="palette__icon" aria-hidden />
                  <div className="palette__txt">
                    <div className="palette__title" title={plain(r.title)}>
                      <InlineCode text={r.title} />
                    </div>
                    <div className="palette__sub">{r.sub}</div>
                  </div>
                  {r.status !== undefined && <StatusBadge status={r.status} />}
                </div>
              </div>
            );
          })}
        </div>
        <div className="palette__foot">
          <span>
            <kbd>↑</kbd>
            <kbd>↓</kbd> navigate
          </span>
          <span>
            <kbd>↵</kbd> open
          </span>
          <span>
            <kbd>⌘K</kbd>/<kbd>/</kbd> toggle
          </span>
        </div>
      </div>
    </div>
  );
}
