import { useEffect, useState } from "react";

export type ViewId = "overview" | "mechanisms" | "ledger" | "niches" | "resonance" | "code" | "lab";

export interface ViewDef {
  id: ViewId;
  label: string;
  short: string;
  phase: string;
  description: string;
}

export const VIEWS: readonly ViewDef[] = [
  {
    id: "overview",
    label: "Overview & Corpus Diagnostics",
    short: "Overview",
    phase: "Phase 1",
    description: "Selection funnel, task skew, modality flows, data-integrity audit",
  },
  {
    id: "mechanisms",
    label: "Mechanism Registry",
    short: "Mechanisms",
    phase: "Phase 2",
    description: "Mechanism cards, complementarity graph, dossiers",
  },
  {
    id: "ledger",
    label: "Epistemic Claims Ledger",
    short: "Claims Ledger",
    phase: "Phase 2",
    description: "Observations, supersession & reclassification events, errata",
  },
  {
    id: "niches",
    label: "Chladni Niches & Architecture Explorer",
    short: "Niches & Bundles",
    phase: "Phase 3",
    description: "Structural niches and curated clean-arch bundles",
  },
  {
    id: "resonance",
    label: "Cross-Lab Component Resonance",
    short: "Resonance",
    phase: "Phase 3",
    description: "Cross-author reciprocal component pairs",
  },
  {
    id: "code",
    label: "Custom Architecture Code Inspector",
    short: "Code Inspector",
    phase: "Phase 3",
    description: "Deduplicated custom .py architecture files",
  },
  {
    id: "lab",
    label: "Empirical Lab & Chladni Workbench",
    short: "Empirical Lab",
    phase: "Phase 4",
    description: "M7 precision, M4 capacity, M5 memory, M6 decoding, Chladni runs and retrieval failures",
  },
];

function parse(hash: string): ViewId {
  const m = hash.replace(/^#\/?/, "").split(/[/?]/)[0];
  return (VIEWS.find((v) => v.id === m)?.id ?? "overview") as ViewId;
}

/** The view the current hash points at. */
export function currentRoute(): ViewId {
  return parse(window.location.hash);
}

/**
 * In-memory route events (never part of the URL):
 * - `params`: the hash query changed through `replaceParams` (history.replaceState fires no `hashchange`);
 * - `refocus`: `navigate()` was asked for the hash that is already current, so no `hashchange` will fire
 *   either; views re-run their `?focus=` handling (e.g. a repeated "Open in tab").
 */
const bus = new EventTarget();
let refocusSeq = 0;

export function navigate(id: ViewId, params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  const before = window.location.hash;
  window.location.hash = `#/${id}${q}`;
  if (window.location.hash === before) {
    refocusSeq += 1;
    bus.dispatchEvent(new Event("refocus"));
  }
}

function parseParams(hash: string): URLSearchParams {
  const i = hash.indexOf("?");
  return new URLSearchParams(i >= 0 ? hash.slice(i + 1) : "");
}

/**
 * Rewrite the current hash's query in place (history.replaceState: no new history entry, no `hashchange`).
 * `null` removes a parameter. Other parameters and their order are kept.
 */
export function replaceParams(patch: Record<string, string | null>) {
  const hash = window.location.hash;
  const i = hash.indexOf("?");
  const path = i >= 0 ? hash.slice(0, i) : hash;
  const ps = parseParams(hash);
  let changed = false;
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) {
      if (ps.has(k)) {
        ps.delete(k);
        changed = true;
      }
    } else if (ps.get(k) !== v) {
      ps.set(k, v);
      changed = true;
    }
  }
  if (!changed) return;
  const q = ps.toString();
  history.replaceState(history.state, "", `${window.location.pathname}${window.location.search}${path}${q ? `?${q}` : ""}`);
  bus.dispatchEvent(new Event("params"));
}

/** Drop `?focus=` (and its legacy aliases) from the URL once the user takes over the view's state. */
export function clearFocusParam(...names: string[]) {
  const patch: Record<string, null> = { focus: null };
  for (const n of names) patch[n] = null;
  replaceParams(patch);
}

/** Wrap a user filter/sort/reset handler: it supersedes the URL focus, so `?focus=` is dropped first. */
export function clearingFocus<A extends unknown[]>(fn: (...a: A) => void): (...a: A) => void {
  return (...a: A) => {
    clearFocusParam();
    fn(...a);
  };
}

/** Read a query parameter from the hash route (e.g. `#/ledger?focus=obs_id`). */
export function useHashParam(name: string): string | null {
  const [v, setV] = useState<string | null>(() => parseParams(window.location.hash).get(name));
  useEffect(() => {
    const on = () => setV(parseParams(window.location.hash).get(name));
    window.addEventListener("hashchange", on);
    bus.addEventListener("params", on);
    on();
    return () => {
      window.removeEventListener("hashchange", on);
      bus.removeEventListener("params", on);
    };
  }, [name]);
  return v;
}

/**
 * A focus-style parameter plus a counter that bumps when `navigate()` re-requests the current hash, so a
 * view can re-run "reveal and highlight" for the same value without any extra URL parameter.
 */
export function useFocusParam(name = "focus"): { value: string | null; seq: number } {
  const value = useHashParam(name);
  const [seq, setSeq] = useState(refocusSeq);
  useEffect(() => {
    const on = () => setSeq(refocusSeq);
    bus.addEventListener("refocus", on);
    return () => bus.removeEventListener("refocus", on);
  }, []);
  return { value, seq };
}

export function useRoute(): ViewId {
  const [route, setRoute] = useState<ViewId>(() => parse(window.location.hash));
  useEffect(() => {
    const on = () => setRoute(parse(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  return route;
}

/** Jump to the Code Inspector with a file selected (`#/code?sha=<file_sha256>`). */
export function goToCode(sha: string) {
  navigate("code", { sha });
}
