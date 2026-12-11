/**
 * Lazy, Promise-cached data client for the read-only snapshots in `public/data/`.
 *
 * Each file is fetched at most once per page lifetime; concurrent callers share the same
 * in-flight Promise. Heavy files (`bundles`, `niches`, `mutual_pairs`, `code_samples`) are
 * never requested until a view or the ⌘K palette asks for them.
 *
 * To swap in a live API later, replace `fetchJson` — every consumer goes through `load()`.
 */
import { useEffect, useState } from "react";
import type { CorpusFileName, CorpusFiles } from "../types/corpus";

const BASE = `${import.meta.env.BASE_URL}data/`;

const cache = new Map<CorpusFileName, Promise<unknown>>();
const resolved = new Map<CorpusFileName, unknown>();
const listeners = new Set<() => void>();

async function fetchJson<T>(name: CorpusFileName): Promise<T> {
  const res = await fetch(`${BASE}${name}.json`);
  if (!res.ok) throw new Error(`Failed to load ${name}.json: HTTP ${res.status}`);
  return (await res.json()) as T;
}

export function load<K extends CorpusFileName>(name: K): Promise<CorpusFiles[K]> {
  let p = cache.get(name) as Promise<CorpusFiles[K]> | undefined;
  if (!p) {
    p = fetchJson<CorpusFiles[K]>(name).then(
      (data) => {
        resolved.set(name, data);
        listeners.forEach((l) => l());
        return data;
      },
      (err: unknown) => {
        cache.delete(name); // allow retry
        throw err;
      },
    );
    cache.set(name, p);
  }
  return p;
}

/** Synchronous peek at an already-loaded file (undefined if not yet loaded). */
export function peek<K extends CorpusFileName>(name: K): CorpusFiles[K] | undefined {
  return resolved.get(name) as CorpusFiles[K] | undefined;
}

export function isLoaded(name: CorpusFileName): boolean {
  return resolved.has(name);
}

export function loadedFiles(): CorpusFileName[] {
  return [...resolved.keys()];
}

export function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export const loadSummary = () => load("corpus_summary");
export const loadMechanisms = () => load("mechanisms");
export const loadObservations = () => load("observations");
export const loadNiches = () => load("niches");
export const loadBundles = () => load("bundles");
export const loadMutualPairs = () => load("mutual_pairs");
export const loadCodeSamples = () => load("code_samples");

export const ENTITY_FILES: readonly CorpusFileName[] = [
  "mechanisms",
  "observations",
  "niches",
  "bundles",
  "mutual_pairs",
  "code_samples",
];

export type LoadState<T> =
  | { status: "loading"; data?: undefined; error?: undefined }
  | { status: "ready"; data: T; error?: undefined }
  | { status: "error"; data?: undefined; error: string };

/** React hook: lazily load one file; returns cached data synchronously when available. */
export function useCorpusFile<K extends CorpusFileName>(name: K): LoadState<CorpusFiles[K]> {
  const [state, setState] = useState<LoadState<CorpusFiles[K]>>(() => {
    const d = peek(name);
    return d ? { status: "ready", data: d } : { status: "loading" };
  });
  useEffect(() => {
    if (state.status === "ready") return;
    let alive = true;
    load(name).then(
      (data) => alive && setState({ status: "ready", data }),
      (err: unknown) => alive && setState({ status: "error", error: String(err) }),
    );
    return () => {
      alive = false;
    };
  }, [name, state.status]);
  return state;
}
