import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MoveHorizontal } from "lucide-react";

/** The explorer tables retain their comparison columns on small screens. */
export function ExplorerTable({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setScrollable(el.scrollWidth > el.clientWidth + 1);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return (
    <>
      {scrollable && (
        <div className="explorer-pan">
          <MoveHorizontal size={15} aria-hidden /> Scroll horizontally for more columns
        </div>
      )}
      <div className="table-wrap" ref={ref} tabIndex={scrollable ? 0 : undefined} role="region" aria-label={label}>
        {children}
      </div>
    </>
  );
}
