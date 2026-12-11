import type { CodeSample } from "../types/corpus";

/**
 * Trailer the static export appends to every truncated `source_text` (UI marker, not file content).
 * It is stripped before any byte/line count so the readout measures only real source bytes.
 */
export const PREVIEW_MARKER = "\n# ... [truncated for static UI preview] ...\n";

/** The exported source minus the UI preview trailer (only removed from files flagged truncated). */
export function previewSource(c: Pick<CodeSample, "source_text" | "truncated_for_preview">): string {
  const s = c.source_text;
  return c.truncated_for_preview && s.endsWith(PREVIEW_MARKER) ? s.slice(0, -PREVIEW_MARKER.length) : s;
}

/** Text used for line splitting/counting: one trailing "\n" terminates the last line, it does not start a new one. */
export function lineSource(text: string): string {
  return text.endsWith("\n") ? text.slice(0, -1) : text;
}
