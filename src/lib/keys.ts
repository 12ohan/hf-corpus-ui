import type { ModalityScope, MutualPair, Niche } from "../types/corpus";
import { MODALITIES } from "../theme/tokens";

/** Niches are only unique by (niche_scope, resolution, niche_id). */
export function nicheKey(n: Niche): string {
  return `${n.niche_scope}:${n.resolution}:${n.niche_id}`;
}

/** A pair has no id in the export; its index in `mutual_pairs.json` is stable for this snapshot. */
export function pairIndex(pairs: MutualPair[], p: MutualPair): number {
  return pairs.indexOf(p);
}

/** Empty `known_modalities` means no modality could be attributed: shown as `unknown`. */
export function sideModalities(m: ModalityScope[]): ModalityScope[] {
  return m.length ? m : ["unknown"];
}

/** Canonical order index for tie-breaking modality choices. */
export function modalityRank(m: string): number {
  const i = (MODALITIES as readonly string[]).indexOf(m);
  return i < 0 ? MODALITIES.length : i;
}

/** Nice step for a span (1/2/2.5/5 × 10^k). */
export function niceStep(span: number, count: number): number {
  if (span <= 0) return 1;
  const raw = span / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const norm = raw / mag;
  return (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
}

/**
 * Domain padded around [min, max] (never clamped: negative values stay negative) plus nice ticks
 * that fall inside the padded domain.
 */
export function paddedDomain(min: number, max: number, count = 5, pad = 0.04): { d0: number; d1: number; ticks: number[] } {
  const span = max - min || Math.abs(max) || 1;
  const d0 = min - span * pad;
  const d1 = max + span * pad;
  const step = niceStep(d1 - d0, count);
  const ticks: number[] = [];
  for (let v = Math.ceil(d0 / step) * step; v <= d1 + 1e-12; v += step) ticks.push(Number(v.toPrecision(10)) + 0);
  return { d0, d1, ticks: ticks.map((t) => (Object.is(t, -0) ? 0 : t)) };
}

/** Floor to a multiple of `step` (e.g. slider minimum from data). */
export function floorTo(v: number, step: number): number {
  return Number((Math.floor(v / step + 1e-9) * step).toFixed(6));
}

/**
 * Four-state pair modality from the two sides' `known_modalities` and the exported `is_cross_modality` flag.
 * An empty side means the modality is unknown, so such a pair is never reported as "same".
 */
export type PairModality = "cross" | "unknown" | "same" | "overlap";
export const PAIR_MODALITY_LABEL: Record<PairModality, string> = {
  cross: "cross-modality",
  unknown: "modality unknown",
  same: "same modality",
  overlap: "overlapping modalities",
};
export const PAIR_MODALITY_ORDER: readonly PairModality[] = ["cross", "overlap", "same", "unknown"];

export function pairModality(src: readonly string[], dst: readonly string[], isCross: boolean): PairModality {
  if (isCross) return "cross";
  if (!src.length || !dst.length) return "unknown";
  const a = new Set(src);
  const b = new Set(dst);
  if (a.size === b.size && [...a].every((m) => b.has(m))) return "same";
  // Non-empty, not flagged cross: partial overlap. Disjoint sets would contradict the flag → unknown.
  return [...a].some((m) => b.has(m)) ? "overlap" : "unknown";
}

export function pairModalityOf(p: { src_known_modalities: readonly string[]; dst_known_modalities: readonly string[]; is_cross_modality: boolean }): PairModality {
  return pairModality(p.src_known_modalities, p.dst_known_modalities, p.is_cross_modality);
}
