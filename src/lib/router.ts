import { useEffect, useState } from "react";

export type ViewId = "overview" | "mechanisms" | "ledger" | "niches" | "resonance" | "code";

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
];

function parse(hash: string): ViewId {
  const m = hash.replace(/^#\/?/, "").split(/[/?]/)[0];
  return (VIEWS.find((v) => v.id === m)?.id ?? "overview") as ViewId;
}

export function navigate(id: ViewId, params?: Record<string, string>) {
  const q = params ? `?${new URLSearchParams(params).toString()}` : "";
  window.location.hash = `#/${id}${q}`;
}

function parseParams(hash: string): URLSearchParams {
  const i = hash.indexOf("?");
  return new URLSearchParams(i >= 0 ? hash.slice(i + 1) : "");
}

/** Read a query parameter from the hash route (e.g. `#/ledger?focus=obs_id`). */
export function useHashParam(name: string): string | null {
  const [v, setV] = useState<string | null>(() => parseParams(window.location.hash).get(name));
  useEffect(() => {
    const on = () => setV(parseParams(window.location.hash).get(name));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, [name]);
  return v;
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
