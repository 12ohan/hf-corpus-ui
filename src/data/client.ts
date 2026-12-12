/**
 * Lazy, Promise-cached data client for the read-only snapshots in `public/data/`.
 *
 * Each file is fetched at most once per page lifetime; concurrent callers share the same
 * in-flight Promise. Heavy files (`bundles`, `niches`, `mutual_pairs`, `code_samples`) are
 * never requested until a view or the ⌘K palette asks for them.
 *
 * To swap in a live API later, replace `fetchJson` — every consumer goes through `load()`.
 */
import { useCallback, useEffect, useState } from "react";
import type { CorpusFileName, CorpusFiles } from "../types/corpus";

const BASE = `${import.meta.env.BASE_URL}data/`;
/** A request that has not answered by then is aborted and reported as an error the user can retry. */
export const FETCH_TIMEOUT_MS = 15_000;

const cache = new Map<CorpusFileName, Promise<unknown>>();
const resolved = new Map<CorpusFileName, unknown>();
const listeners = new Set<() => void>();

async function fetchJson<T>(name: CorpusFileName): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE}${name}.json`, { signal: ctl.signal });
    if (!res.ok) throw new Error(`Failed to load ${name}.json: HTTP ${res.status}`);
    // A static host answering a missing file with its HTML fallback page must not reach JSON.parse.
    const type = res.headers.get("content-type") ?? "";
    if (!/\bjson\b/i.test(type)) throw new Error(`Failed to load ${name}.json: expected JSON, got ${type || "no content-type"}`);
    const data = await res.json();
    if ((name === "lab_experiments" || name === "chladni_summary") && data?.schema_version !== 1) {
      throw new Error(`Unsupported schema for ${name}.json. Reload the page to check for an updated snapshot.`);
    }
    return data as T;
  } catch (err) {
    if (ctl.signal.aborted) throw new Error(`Failed to load ${name}.json: no response after ${FETCH_TIMEOUT_MS / 1000} s`);
    throw err;
  } finally {
    clearTimeout(timer);
  }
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

/** A load state plus `retry()`, which re-requests the file after an error (a no-op otherwise). */
export type CorpusFileState<T> = LoadState<T> & { retry: () => void };

function initial<K extends CorpusFileName>(name: K): LoadState<CorpusFiles[K]> {
  const d = peek(name);
  return d ? { status: "ready", data: d } : { status: "loading" };
}

/**
 * React hook: lazily load one file; returns cached data synchronously when available.
 *
 * Fetches only while the state is `loading` (an error stays an error until `retry()`), resets when `name`
 * changes, and picks up the file if another caller (e.g. a retry elsewhere) loads it meanwhile.
 */
export function useCorpusFile<K extends CorpusFileName>(name: K): CorpusFileState<CorpusFiles[K]> {
  const [slot, setSlot] = useState<{ name: K; state: LoadState<CorpusFiles[K]> }>(() => ({ name, state: initial(name) }));
  // Name changed since the last render: start over for the new file (adjusting state during render).
  let current = slot;
  if (slot.name !== name) {
    current = { name, state: initial(name) };
    setSlot(current);
  }
  const { state } = current;

  useEffect(() => {
    if (state.status !== "loading") return;
    let alive = true;
    load(name).then(
      (data) => alive && setSlot({ name, state: { status: "ready", data } }),
      (err: unknown) => alive && setSlot({ name, state: { status: "error", error: err instanceof Error ? err.message : String(err) } }),
    );
    return () => {
      alive = false;
    };
  }, [name, state.status]);

  useEffect(() => {
    if (state.status === "ready") return;
    return subscribe(() => {
      const d = peek(name);
      if (d) setSlot({ name, state: { status: "ready", data: d } });
    });
  }, [name, state.status]);

  const retry = useCallback(() => {
    setSlot((s) => (s.name === name && s.state.status === "error" ? { name, state: { status: "loading" } } : s));
  }, [name]);

  return { ...state, retry } as CorpusFileState<CorpusFiles[K]>;
}
