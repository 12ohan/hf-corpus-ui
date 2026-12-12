import { Boxes, Waypoints } from "lucide-react";
import { useCorpusFile } from "../../data/client";
import { navigate, useFocusParam, useHashParam } from "../../lib/router";
import { ErrorNote, Loading } from "../../components/primitives";
import { NicheExplorer } from "./NicheExplorer";
import { BundleExplorer } from "./BundleExplorer";

type Sub = "niches" | "bundles";

/** Sub-tab from the hash: explicit `tab`, else a bundle-id focus (no `:`) opens Bundles. */
function useSub(): { sub: Sub; focus: string | null; focusSeq: number } {
  const tab = useHashParam("tab");
  const { value, seq } = useFocusParam();
  const focus = value || null;
  const sub: Sub = tab === "bundles" || tab === "niches" ? tab : focus && !focus.includes(":") ? "bundles" : "niches";
  return { sub, focus, focusSeq: seq };
}

function Niches({ focus, focusSeq }: { focus: string | null; focusSeq: number }) {
  const st = useCorpusFile("niches");
  if (st.status === "loading") return <Loading label="niches" />;
  if (st.status === "error") return <ErrorNote error={st.error} onRetry={st.retry} />;
  return <NicheExplorer d={st.data} focus={focus} focusSeq={focusSeq} />;
}

function Bundles({ focus, focusSeq }: { focus: string | null; focusSeq: number }) {
  const st = useCorpusFile("bundles");
  const code = useCorpusFile("code_samples");
  const sum = useCorpusFile("corpus_summary");
  if (st.status === "loading" || code.status === "loading") return <Loading label="bundles" />;
  if (st.status === "error") return <ErrorNote error={st.error} onRetry={st.retry} />;
  return (
    <BundleExplorer
      d={st.data}
      code={code.status === "ready" ? code.data : null}
      summary={sum.status === "ready" ? sum.data : null}
      focus={focus}
      focusSeq={focusSeq}
    />
  );
}

export default function NichesView() {
  const { sub, focus, focusSeq } = useSub();
  const tabs: { id: Sub; label: string; icon: typeof Boxes; file: string }[] = [
    { id: "niches", label: "Niches", icon: Waypoints, file: "niches.json" },
    { id: "bundles", label: "Bundles", icon: Boxes, file: "bundles.json" },
  ];
  return (
    <div className="view" data-testid="view-niches" data-sub={sub}>
      <header className="view__head">
        <div className="view__kicker">
          <span className="phase-badge">04</span> Chladni Niches &amp; Architecture Explorer
        </div>
        <h2 className="view__title">Structural niches and the curated bundle slice</h2>
        <p className="view__lede">
          Niches group architecture lineages by shared AST and config structure. Bundles are a curated slice of <code>clean_arch</code>{" "}
          bundles. Both are exports, not the full corpus, so every count below is shown against the corpus total.
        </p>
      </header>
      <div className="subtabs explorer-tabs" role="tablist" aria-label="Niches and bundles">
        {tabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={sub === t.id}
              className={`subtab ${sub === t.id ? "is-on" : ""}`}
              onClick={() => navigate("niches", { tab: t.id })}
              data-testid={`subtab-${t.id}`}
            >
              <Icon size={14} aria-hidden /> {t.label} <code className="subtab__f">{t.file}</code>
            </button>
          );
        })}
      </div>
      {sub === "niches" ? <Niches focus={focus} focusSeq={focusSeq} /> : <Bundles focus={focus} focusSeq={focusSeq} />}
    </div>
  );
}
