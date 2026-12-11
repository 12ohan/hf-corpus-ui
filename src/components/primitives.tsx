import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { splitBackticks } from "../lib/format";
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

export function StatusBadge({ status, count }: { status: string | null; count?: number }) {
  const fam = statusFamily(status);
  const label = status ?? "untagged_legacy";
  return (
    <span className={`status-badge st-${fam}`} style={{ ["--c" as string]: statusVar(status) }} data-status={label}>
      <span className="status-badge__dot" aria-hidden />
      <span className="status-badge__label">{label}</span>
      {count !== undefined && <span className="status-badge__n">{count}</span>}
    </span>
  );
}

export function ModalityChip({ scope }: { scope: string }) {
  return (
    <span className="mod-chip" style={{ ["--c" as string]: modalityVar(scope) }}>
      <span className="mod-chip__sw" aria-hidden />
      {scope}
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

export interface TipState {
  x: number;
  y: number;
  content: ReactNode;
}

/** Fixed-position tooltip clamped to the viewport (never causes overflow). */
export function Tooltip({ tip }: { tip: TipState | null }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    if (!tip || !ref.current) {
      setPos(null);
      return;
    }
    const r = ref.current.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    let left = tip.x + 14;
    let top = tip.y + 14;
    if (left + r.width > vw - 8) left = Math.max(8, tip.x - r.width - 14);
    if (top + r.height > vh - 8) top = Math.max(8, tip.y - r.height - 14);
    setPos({ left, top });
  }, [tip]);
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

/** Tooltip helpers for chart marks (mouse + keyboard focus). */
export function useTip() {
  const [tip, setTip] = useState<TipState | null>(null);
  const bind = (content: () => ReactNode) => ({
    onMouseMove: (e: React.MouseEvent) => setTip({ x: e.clientX, y: e.clientY, content: content() }),
    onMouseLeave: () => setTip(null),
    onFocus: (e: React.FocusEvent<Element>) => {
      const r = e.currentTarget.getBoundingClientRect();
      setTip({ x: r.left + r.width / 2, y: r.top + r.height / 2, content: content() });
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

export function ErrorNote({ error }: { error: string }) {
  return <div className="error-note">{error}</div>;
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
