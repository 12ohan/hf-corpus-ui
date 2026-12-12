import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentType, type LazyExoticComponent } from "react";
import {
  Boxes,
  FileCode2,
  FlaskConical,
  Gauge,
  Menu,
  Microscope,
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
import { ErrorBoundary, Loading, useMediaQuery } from "./components/primitives";
import { useFocusTrap } from "./lib/useFocusTrap";
import Overview from "./views/Overview";

const LOADERS = {
  mechanisms: () => import("./views/mechanisms/MechanismsView"),
  ledger: () => import("./views/ledger/LedgerView"),
  niches: () => import("./views/niches/NichesView"),
  resonance: () => import("./views/resonance/ResonanceView"),
  code: () => import("./views/code/CodeView"),
  lab: () => import("./views/LabWorkbenchView"),
} as const;
type LazyId = keyof typeof LOADERS;

/**
 * One React.lazy per view, re-created on "Try again": a lazy component keeps a failed import forever, so a
 * dropped chunk request could otherwise never be retried without a full reload.
 */
const lazyViews = new Map<LazyId, LazyExoticComponent<ComponentType>>();
function lazyView(id: LazyId, fresh = false): LazyExoticComponent<ComponentType> {
  let v = lazyViews.get(id);
  if (!v || fresh) {
    v = lazy(LOADERS[id]);
    lazyViews.set(id, v);
  }
  return v;
}

/** `?focus=`, `?pair=` or `?sha=` with a value: the view scrolls to its target itself. */
const hasFocusTarget = (hash: string) => /[?&](focus|pair|sha)=[^&]/.test(hash);

const ICONS: Record<ViewId, typeof Gauge> = {
  overview: Gauge,
  mechanisms: FlaskConical,
  ledger: ScrollText,
  niches: Boxes,
  resonance: Network,
  code: FileCode2,
  lab: Microscope,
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
  const [viewAttempt, setViewAttempt] = useState(0);
  const { item: inspectorItem, close: closeInspector } = useInspector();
  const mobileNav = useMediaQuery("(max-width: 900px)");
  const railRef = useRef<HTMLElement | null>(null);
  const closePalette = useCallback(() => setPaletteOpen(false), []);
  /** Opening the palette always closes the mobile rail (one modal at a time, focus handed over cleanly). */
  const openPalette = useCallback(() => {
    setNavOpen(false);
    setPaletteOpen(true);
  }, []);

  useFocusTrap(railRef, navOpen && mobileNav);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (paletteOpen) setPaletteOpen(false);
        else openPalette();
      } else if (e.key === "/" && !typing && !paletteOpen) {
        e.preventDefault();
        openPalette();
      } else if (e.key === "Escape") {
        // One Escape closes exactly one layer, top-most first: palette, then inspector, then the mobile rail.
        if (paletteOpen) setPaletteOpen(false);
        else if (inspectorItem) closeInspector();
        else if (navOpen) setNavOpen(false);
        else return;
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [paletteOpen, navOpen, inspectorItem, closeInspector, openPalette]);

  // A new view (link, Back/Forward, ⌘K view jump): close the rail and the inspector; start at the top unless
  // the view is about to reveal a `?focus=` / `?sha=` target (scrolling here would race it back to 0).
  useEffect(() => {
    setNavOpen(false);
    closeInspector();
    if (!hasFocusTarget(window.location.hash)) window.scrollTo({ top: 0 });
  }, [route, closeInspector]);

  const view = VIEWS.find((v) => v.id === route) ?? VIEWS[0];
  const LazyView = route === "overview" ? null : lazyView(route);
  const retryView = () => {
    if (route !== "overview") lazyView(route, true);
    setViewAttempt((a) => a + 1);
  };

  return (
    <div className="app">
      <header className="topbar" data-testid="topbar">
        <button
          type="button"
          className="icon-btn"
          aria-label="Open navigation"
          aria-expanded={navOpen}
          aria-controls="primary-nav"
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
          onClick={openPalette}
          data-testid="palette-trigger-mobile"
        >
          <Search size={18} />
        </button>
      </header>

      <div
        className={`rail-backdrop ${navOpen ? "is-open" : ""}`}
        onClick={() => setNavOpen(false)}
        aria-hidden
        data-trap-ignore
      />
      <nav
        ref={railRef}
        id="primary-nav"
        className={`rail ${navOpen ? "is-open" : ""}`}
        aria-label="Primary"
        role={mobileNav ? "dialog" : undefined}
        aria-modal={mobileNav ? true : undefined}
        data-testid="rail"
      >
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
        <button type="button" className="cmdk" onClick={openPalette} data-testid="palette-trigger">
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

      <main className="main" id="main" data-view={route} tabIndex={-1}>
        <ErrorBoundary resetKey={`${route}:${viewAttempt}`} label={view.short} onRetry={retryView}>
          {route === "overview" ? (
            <Overview />
          ) : (
            LazyView && (
              <Suspense fallback={<Loading label={view.short} />}>
                <LazyView />
              </Suspense>
            )
          )}
        </ErrorBoundary>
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
