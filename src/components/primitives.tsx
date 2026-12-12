import { Component, useEffect, useLayoutEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { AlertTriangle, RotateCw, X } from "lucide-react";
import { splitBackticks } from "../lib/format";
import { useInspectorOpen } from "../state/inspector";
import { isRestoringFocus } from "../lib/useFocusTrap";
import { statusFamily, statusVar, modalityVar } from "../theme/tokens";

/** Renders inline-backtick labels as text + <code> spans. Never shows raw backticks. */
export function InlineCode({ text }: { text: string }) {
  return (
    <>
      {splitBackticks(text).map((p, i) =>
        p.code ? (
          <code key={i} className="ic">
            {p.text}
          </code>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

/** SVG equivalent: inline backticks become monospace <tspan>s. */
export function SvgInlineCode({ text }: { text: string }) {
  return (
    <>
      {splitBackticks(text).map((p, i) => (
        <tspan key={i} className={p.code ? "svg-code" : undefined}>
          {p.text}
        </tspan>
      ))}
    </>
  );
}

export function UnitPill({ unit }: { unit: string }) {
  return (
    <span className="unit-pill" data-testid="unit-pill">
      <span className="unit-pill__k">UNIT:</span> {unit}
    </span>
  );
}

export function Card({
  title,
  unit,
  kicker,
  actions,
  children,
  className,
  id,
  footnote,
}: {
  title: ReactNode;
  unit: string;
  kicker?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
  footnote?: ReactNode;
}) {
  return (
    <section className={`card ${className ?? ""}`} id={id} data-testid={id}>
      <header className="card__head">
        <div className="card__titles">
          {kicker && <div className="card__kicker">{kicker}</div>}
          <h3 className="card__title">{title}</h3>
        </div>
        <UnitPill unit={unit} />
      </header>
      {actions && <div className="card__actions">{actions}</div>}
      <div className="card__body">{children}</div>
      {footnote && <footer className="card__foot">{footnote}</footer>}
    </section>
  );
}

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  testId,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  testId?: string;
}) {
  return (
    <div className="seg" role="radiogroup" aria-label={label} data-testid={testId}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          className={`seg__btn ${value === o.value ? "is-on" : ""}`}
          onClick={() => onChange(o.value)}
          data-value={o.value}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Use the same non-colour cues in the network, its legend and the dossiers. */
export function StatusMark({ status, x, y }: { status: string | null; x?: number; y?: number }) {
  return (
    <svg className="status-mark" aria-hidden="true" x={x} y={y} width="10" height="10" viewBox="0 0 10 10" fill={statusVar(status)}>
      {status === "supported" ? <circle cx="5" cy="5" r="4" fill="none" stroke={statusVar(status)} strokeWidth="2" />
        : status === "contested" ? <path d="M5 0 10 9H0Z" />
        : status === "refuted" ? <path d="M5 0 10 5 5 10 0 5Z" />
        : <circle cx="5" cy="5" r={status === "replicated" ? 5 : 4} />}
    </svg>
  );
}

export function StatusBadge({ status, count }: { status: string | null; count?: number }) {
  const fam = statusFamily(status);
  const label = status ?? "untagged_legacy";
  return (
    <span className={`status-badge st-${fam}`} style={{ ["--c" as string]: statusVar(status) }} data-status={label}>
      <StatusMark status={status} />
      <span className="status-badge__label">{label}</span>
      {count !== undefined && <span className="status-badge__n">{count}</span>}
    </span>
  );
}

/** Give long identifiers soft breaks at underscores and case transitions without changing copied text. */
export function BreakableId({ text }: { text: string }) {
  return (
    <span>
      {text.split(/(?<=_)|(?<=[a-z])(?=[A-Z])/).map((part, i) => (
        <span key={i}>{i > 0 && <wbr />}{part}</span>
      ))}
    </span>
  );
}

export function ModalityChip({ scope, wrap }: { scope: string; wrap?: boolean }) {
  return (
    <span className={wrap ? "mod-chip mod-chip--wrap" : "mod-chip"} style={{ ["--c" as string]: modalityVar(scope) }}>
      <span className="mod-chip__sw" aria-hidden />
      {wrap ? <BreakableId text={scope} /> : scope}
    </span>
  );
}

export function Num({ children }: { children: ReactNode }) {
  return <span className="num">{children}</span>;
}

/** Measures an element's content width with ResizeObserver. */
export function useMeasure<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(Math.floor(el.getBoundingClientRect().width));
    const ro = new ResizeObserver((entries) => {
      for (const e of entries) setW(Math.floor(e.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

export type TipState = { content: ReactNode } & (
  | { x: number; y: number; target?: Element }
  | { target: Element }
);

/** Prefer the far side of the mark, then the near side if the tooltip fits there. */
function beside(start: number, end: number, size: number, limit: number) {
  if (end + 8 + size <= limit - 8) return end + 8;
  if (start - 8 - size >= 8) return start - 8 - size;
}

/** Fixed-position tooltip clamped to the viewport (never causes overflow). */
export function Tooltip({ tip, preferAbove = false }: { tip: TipState | null; preferAbove?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!tip || !ref.current) {
      setPos(null);
      return;
    }
    const el = ref.current;
    const position = () => {
      const { width, height } = el.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const mark = tip.target?.getBoundingClientRect();
      if (mark && (mark.bottom <= 0 || mark.top >= vh || mark.right <= 0 || mark.left >= vw)) {
        setPos(null);
        return;
      }
      const x = "x" in tip ? tip.x : mark!.left + mark!.width / 2;
      const y = "y" in tip ? tip.y : mark!.top + mark!.height / 2;
      let left = x + 14 + width <= vw - 8 ? x + 14 : x - width - 14;
      let top = y + 14 + height <= vh - 8 ? y + 14 : y - height - 14;
      if (mark) {
        // Keep the entire row readable. Tall checkpoint columns need space to the side instead.
        const side = beside(mark.left, mark.right, width, vw);
        const above = mark.top - height - 8;
        const vertical = preferAbove && above >= 8 ? above : beside(mark.top, mark.bottom, height, vh);
        if (side !== undefined && (mark.height > mark.width || vertical === undefined)) left = side;
        else if (vertical !== undefined) top = vertical;
      }
      setPos({
        left: Math.max(8, Math.min(left, vw - width - 8)),
        top: Math.max(8, Math.min(top, vh - height - 8)),
      });
    };
    position();
    // Keyboard focus can scroll a mark into view. A pointer's old coordinates are stale on scroll.
    const onMove = "x" in tip ? () => setPos(null) : position;
    window.addEventListener("scroll", onMove, true);
    window.addEventListener("resize", onMove);
    return () => {
      window.removeEventListener("scroll", onMove, true);
      window.removeEventListener("resize", onMove);
    };
  }, [tip, preferAbove]);
  if (!tip) return null;
  return (
    <div
      ref={ref}
      className="tooltip"
      role="tooltip"
      data-testid="tooltip"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, visibility: pos ? "visible" : "hidden" }}
    >
      {tip.content}
    </div>
  );
}

let touchFocusUntil = 0;
if (typeof document !== "undefined")
  document.addEventListener(
    "pointerdown",
    (e) => {
      if (e.pointerType !== "mouse") touchFocusUntil = performance.now() + 800;
    },
    true,
  );

/**
 * Whether a focus event should show the hover affordances (tooltip, highlight) of a chart mark: yes for keyboard
 * focus; no when a touch/pen tap focused the mark, or when a closing modal handed focus back to it.
 */
export function focusShowsHover(): boolean {
  return !isRestoringFocus() && performance.now() > touchFocusUntil;
}

/** Wrap a hover handler so it runs for a real mouse only (touch/pen taps would leave a stuck hover state). */
export function mouseOnly(fn: () => void) {
  return (e: React.PointerEvent<Element>) => {
    if (e.pointerType === "mouse") fn();
  };
}

/**
 * Tooltip helpers for chart marks: mouse hover (pointerType "mouse" only) and keyboard focus. The tip is
 * cleared whenever the Detail Inspector opens, so a click that opens it never leaves a tooltip behind.
 */
export function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const inspectorOpen = useInspectorOpen();
  useEffect(() => {
    if (inspectorOpen) setTip(null);
  }, [inspectorOpen]);
  const bind = (content: () => ReactNode) => ({
    onPointerMove: (e: React.PointerEvent<Element>) => {
      if (e.pointerType === "mouse") setTip({ x: e.clientX, y: e.clientY, target: e.currentTarget, content: content() });
    },
    onPointerLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<Element>) => {
      if (!focusShowsHover()) return;
      setTip({ target: e.currentTarget, content: content() });
    },
    onBlur: () => setTip(null),
  });
  return { tip, setTip, bind };
}

/** Keyboard activation for role=button SVG marks. */
export function activate(fn: () => void) {
  return {
    role: "button",
    tabIndex: 0,
    onClick: fn,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        fn();
      }
    },
  };
}

export function Loading({ label }: { label: string }) {
  return (
    <div className="loading" role="status">
      <span className="loading__bar" aria-hidden />
      Loading {label}…
    </div>
  );
}

export function ErrorNote({ error, onRetry }: { error: string; onRetry?: () => void }) {
  return (
    <div className="error-note" role="alert" data-testid="error-note">
      <span className="error-note__msg">{error}</span>
      {onRetry && (
        <button type="button" className="retry-btn" onClick={onRetry} data-testid="error-retry">
          <RotateCw size={12} aria-hidden /> Retry
        </button>
      )}
    </div>
  );
}

/** A `?focus=` value that names nothing in the export: say so, leave the user's filters alone. */
export function FocusNotice({ what, value, onDismiss }: { what: string; value: string; onDismiss: () => void }) {
  return (
    <div className="focus-notice" role="status" data-testid="focus-notice" data-focus={value}>
      <AlertTriangle size={14} aria-hidden />
      <span>
        No {what} matches <code>?focus={value}</code> in this export. Nothing is highlighted and your filters are unchanged.
      </span>
      <button type="button" className="icon-btn icon-btn--sm" aria-label="Dismiss notice" onClick={onDismiss} data-testid="focus-notice-dismiss">
        <X size={13} />
      </button>
    </div>
  );
}

const CHUNK_ERROR =
  /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|Loading (CSS )?chunk \S+ failed/i;

/** A lazy view's code file failed to download (connection drop, or a deploy replaced the hashed chunk). */
export function isChunkLoadError(e: unknown): boolean {
  return e instanceof Error && (e.name === "ChunkLoadError" || CHUNK_ERROR.test(e.message));
}

interface BoundaryProps {
  children: ReactNode;
  /** Changing it (e.g. the route) clears a caught error. */
  resetKey: string;
  /** Called by "Try again" before re-rendering, e.g. to re-create a lazy component whose import failed. */
  onRetry?: () => void;
  label: string;
}

/** Catches render errors and failed lazy chunks for one view, with "Try again" and "Reload". */
export class ErrorBoundary extends Component<BoundaryProps, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown): { error: Error } {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Keep the trace for whoever opens the console; the fallback below carries the message.
    console.warn(`[${this.props.label}]`, error, info.componentStack);
  }

  componentDidUpdate(prev: BoundaryProps) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  private retry = () => {
    this.props.onRetry?.();
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkLoadError(error);
    return (
      <div className="error-boundary" role="alert" data-testid="error-boundary" data-chunk={chunk ? "1" : "0"}>
        <div className="error-boundary__t">
          <AlertTriangle size={16} aria-hidden /> {chunk ? `${this.props.label} could not be loaded` : `${this.props.label} hit an error`}
        </div>
        <p>
          {chunk
            ? "Part of the app failed to download: the connection dropped, or the site was updated after this page was opened. Try again, or reload to fetch the current version."
            : "Something went wrong while rendering this view. The other views are unaffected."}
        </p>
        <code className="error-boundary__msg">{error.message}</code>
        <div className="error-boundary__actions">
          <button type="button" className="retry-btn" onClick={this.retry} data-testid="error-boundary-retry">
            <RotateCw size={12} aria-hidden /> Try again
          </button>
          <button type="button" className="retry-btn" onClick={() => window.location.reload()} data-testid="error-boundary-reload">
            Reload
          </button>
        </div>
      </div>
    );
  }
}

export function useMediaQuery(q: string): boolean {
  const [m, setM] = useState(() => (typeof window !== "undefined" ? window.matchMedia(q).matches : false));
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [q]);
  return m;
}
