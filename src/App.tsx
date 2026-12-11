import { lazy, Suspense, useCallback, useEffect, useState } from "react";
import {
  Boxes,
  FileCode2,
  FlaskConical,
  Gauge,
  Menu,
  Moon,
  Network,
  ScrollText,
  Search,
  Sun,
  X,
} from "lucide-react";
import { useCorpusFile } from "./data/client";
import { fmtDateTime } from "./lib/format";
import { useRoute, VIEWS, type ViewId } from "./lib/router";
import { InspectorProvider, useInspector } from "./state/inspector";
import { THEME_STORAGE_KEY } from "./theme/tokens";
import { CommandPalette } from "./components/CommandPalette";
import { InspectorDrawer } from "./components/Inspector";
import { Loading } from "./components/primitives";
import Overview from "./views/Overview";

const Previews = {
  mechanisms: lazy(() => import("./views/previews/MechanismsPreview")),
  ledger: lazy(() => import("./views/previews/LedgerPreview")),
  niches: lazy(() => import("./views/previews/NichesPreview")),
  resonance: lazy(() => import("./views/previews/ResonancePreview")),
  code: lazy(() => import("./views/previews/CodePreview")),
} as const;

const ICONS: Record<ViewId, typeof Gauge> = {
  overview: Gauge,
  mechanisms: FlaskConical,
  ledger: ScrollText,
  niches: Boxes,
  resonance: Network,
  code: FileCode2,
};

type Theme = "light" | "dark";

function useTheme(): [Theme, () => void] {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light",
  );
  useEffect(() => {
    if (theme === "dark") document.documentElement.setAttribute("data-theme", "dark");
    else document.documentElement.removeAttribute("data-theme");
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      /* storage unavailable: theme still applies for this session */
    }
  }, [theme]);
  return [theme, () => setTheme((t) => (t === "dark" ? "light" : "dark"))];
}

function SnapshotMeta() {
  const s = useCorpusFile("corpus_summary");
  if (s.status !== "ready") return <div className="rail__snap muted">snapshot…</div>;
  const snap = s.data.snapshot;
  return (
    <div className="rail__snap" data-testid="rail-snapshot">
      <div>
        <span className="muted">snapshot</span> <code>{snap.canonical_snapshot_id}</code>
      </div>
      <div className="num muted">{fmtDateTime(snap.as_of_utc)}</div>
    </div>
  );
}

function Shell() {
  const route = useRoute();
  const [theme, toggleTheme] = useTheme();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [navOpen, setNavOpen] = useState(false);
  const { item: inspectorItem } = useInspector();
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((o) => !o);
      } else if (e.key === "/" && !typing && !paletteOpen) {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === "Escape" && navOpen && !inspectorItem) {
        setNavOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, navOpen, inspectorItem]);

  useEffect(() => {
    setNavOpen(false);
    window.scrollTo({ top: 0 });
  }, [route]);

  const view = VIEWS.find((v) => v.id === route) ?? VIEWS[0];
  const PreviewView = route === "overview" ? null : Previews[route];

  return (
    <div className="app">
      <header className="topbar" data-testid="topbar">
        <button
          type="button"
          className="icon-btn"
          aria-label="Open navigation"
          aria-expanded={navOpen}
          onClick={() => setNavOpen(true)}
          data-testid="nav-open"
        >
          <Menu size={18} />
        </button>
        <a href="#/overview" className="topbar__brand">
          HF-Corpus <span className="wordmark__atlas">Atlas</span>
        </a>
        <button
          type="button"
          className="icon-btn"
          aria-label="Open command palette"
          onClick={() => setPaletteOpen(true)}
          data-testid="palette-trigger-mobile"
        >
          <Search size={18} />
        </button>
      </header>

      <div
        className={`rail-backdrop ${navOpen ? "is-open" : ""}`}
        onClick={() => setNavOpen(false)}
        aria-hidden
      />
      <nav className={`rail ${navOpen ? "is-open" : ""}`} aria-label="Primary" data-testid="rail">
        <div className="rail__top">
          <h1 className="wordmark">
            HF-Corpus <span className="wordmark__atlas">Atlas</span>
          </h1>
          <button
            type="button"
            className="icon-btn rail__close"
            aria-label="Close navigation"
            onClick={() => setNavOpen(false)}
          >
            <X size={18} />
          </button>
        </div>
        <p className="rail__tag">Architectural research workbench</p>
        <SnapshotMeta />
        <button type="button" className="cmdk" onClick={() => setPaletteOpen(true)} data-testid="palette-trigger">
          <Search size={14} aria-hidden />
          <span>Search…</span>
          <kbd>⌘K</kbd>
        </button>
        <ol className="rail__nav">
          {VIEWS.map((v, i) => {
            const Icon = ICONS[v.id];
            return (
              <li key={v.id}>
                <a
                  href={`#/${v.id}`}
                  className={`rail__link ${route === v.id ? "is-active" : ""}`}
                  aria-current={route === v.id ? "page" : undefined}
                  data-testid={`tab-${v.id}`}
                >
                  <span className="rail__idx num">{String(i + 1).padStart(2, "0")}</span>
                  <Icon size={15} aria-hidden />
                  <span>{v.short}</span>
                </a>
              </li>
            );
          })}
        </ol>
        <div className="rail__foot">
          <button type="button" className="theme-toggle" onClick={toggleTheme} data-testid="theme-toggle">
            {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            <span>{theme === "dark" ? "Light" : "Dark"} mode</span>
          </button>
          <p className="muted small">Static snapshot · read-only JSON · offline</p>
        </div>
      </nav>

      <main className="main" id="main" data-view={route}>
        {route === "overview" ? (
          <Overview />
        ) : (
          PreviewView && (
            <Suspense fallback={<Loading label={view.short} />}>
              <PreviewView />
            </Suspense>
          )
        )}
      </main>

      <CommandPalette open={paletteOpen} onClose={closePalette} />
      <InspectorDrawer />
    </div>
  );
}

export default function App() {
  return (
    <InspectorProvider>
      <Shell />
    </InspectorProvider>
  );
}
