const intFmt = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

export function fmtInt(n: number): string {
  return intFmt.format(n);
}

/** Percent with 1–2 decimals (values come from JSON already in percent units). */
export function fmtPct(n: number, maxDigits = 2): string {
  return `${n.toLocaleString("en-US", { minimumFractionDigits: 1, maximumFractionDigits: maxDigits })}%`;
}

/** Ratio as `2.12×`. */
export function fmtRatio(n: number): string {
  return `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}×`;
}

/** Derived share a/b in percent. */
export function pctOf(a: number, b: number): number {
  return b === 0 ? 0 : (a / b) * 100;
}

export function fmtCompact(n: number): string {
  return n.toLocaleString("en-US", { notation: "compact", maximumFractionDigits: 1 });
}

/** Compact with two decimals at ≥1M so near-equal millions stay distinguishable (1.10M vs 1.05M). */
export function fmtCompactM(n: number): string {
  if (Math.abs(n) >= 1e6) return `${(n / 1e6).toFixed(2)}M`;
  return fmtCompact(n);
}

export function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toISOString().slice(0, 10);
}

export function fmtDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

/** Strip inline backticks for plain-text contexts (aria-labels, search haystacks). */
export function plain(s: string): string {
  return s.replace(/`/g, "");
}

/** Split a label on inline backticks: odd segments are code. */
export function splitBackticks(s: string): { text: string; code: boolean }[] {
  const parts = s.split("`");
  return parts.map((text, i) => ({ text, code: i % 2 === 1 })).filter((p) => p.text.length > 0);
}

export function humanize(id: string): string {
  return id.replace(/_/g, " ");
}

/** Parameter counts: 2.07B / 684.49B / 350.1M; `null` → "—". */
export function fmtParams(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const a = Math.abs(n);
  if (a >= 1e12) return `${(n / 1e12).toFixed(2)}T`;
  if (a >= 1e9) return `${(n / 1e9).toFixed(2)}B`;
  if (a >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return fmtInt(n);
}

/** Exact JSON value of a score (no rounding, no invented precision). */
export function fmtScore(n: number): string {
  return String(n);
}

/** UTF-8 byte length of a string (for honest truncation readouts). */
export function utf8Bytes(s: string): number {
  return new TextEncoder().encode(s).length;
}

/** Compact 3-decimal table display; callers keep the exact value (fmtScore) in a tooltip. */
export function fmt3(n: number): string {
  return n.toFixed(3);
}

/** Percent with exactly two decimals (`89.23%`), for derived ratios that should read uniformly. */
export function fmtPct2(n: number): string {
  return `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
}
