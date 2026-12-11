import type { LedgerEvent, Observation, ObservationsFile } from "../types/corpus";

export const ERRATA_RE = /errat/i;

/** Status as written on the original ledger line (before any appended event). `null` = untagged legacy. */
export function originalStatus(o: Observation): string | null {
  return o.verification_status ?? null;
}

export function effectiveStatus(o: Observation): string | null {
  return o.effective_verification_status;
}

/** Superseded = at least one appended `supersession` event targets this observation. */
export function isSuperseded(o: Observation): boolean {
  return o.applied_events.some((e) => e.record_kind === "supersession");
}

/**
 * v1.0.1 Errata & Contested/Refuted union: effective contested/refuted observations, plus any observation targeted by
 * an errata-reviewer event or authored by an errata reviewer.
 */
export function errataIds(d: ObservationsFile): Set<string> {
  const ids = new Set<string>();
  for (const o of d.observations) {
    const s = o.effective_verification_status;
    if (s === "contested" || s === "refuted" || ERRATA_RE.test(o.reviewer)) ids.add(o.obs_id);
  }
  for (const e of d.events) if (ERRATA_RE.test(e.reviewer)) ids.add(e.target_obs_id);
  return ids;
}

/** Full event records for an observation (joined by event_id), chronological, ties broken by ledger line. */
export function eventsFor(o: Observation, byId: Map<string, LedgerEvent>): LedgerEvent[] {
  return o.applied_events
    .map((a) => byId.get(a.event_id))
    .filter((e): e is LedgerEvent => !!e)
    .sort((a, b) => a.created_at_utc.localeCompare(b.created_at_utc) || a.line_no - b.line_no);
}

export interface UntaggedReadout {
  effective: number;
  original: number;
  taggedByEvents: number;
}

export function untaggedReadout(d: ObservationsFile): UntaggedReadout {
  const orig = d.observations.filter((o) => !o.verification_status);
  return {
    effective: d.observations.filter((o) => o.effective_verification_status === null).length,
    original: orig.length,
    taggedByEvents: orig.filter((o) => o.effective_verification_status !== null).length,
  };
}
