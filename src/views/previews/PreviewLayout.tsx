import type { ReactNode } from "react";
import type { ViewId } from "../../lib/router";
import { VIEWS } from "../../lib/router";
import { Card, ErrorNote, Loading } from "../../components/primitives";
import type { LoadState } from "../../data/client";

export interface Stat {
  label: ReactNode;
  value: string;
  unit: string;
  note?: ReactNode;
}

export function PreviewLayout<T>({
  id,
  state,
  files,
  stats,
  children,
}: {
  id: ViewId;
  state: LoadState<T>;
  files: string[];
  stats: (d: T) => Stat[];
  children?: (d: T) => ReactNode;
}) {
  const v = VIEWS.find((x) => x.id === id)!;
  return (
    <div className="view view--preview" data-testid={`view-${id}`}>
      <header className="view__head">
        <div className="view__kicker">
          <span className="phase-badge">{v.phase}</span> preview · lazy-loaded from{" "}
          {files.map((f, i) => (
            <span key={f}>
              {i > 0 && " + "}
              <code>{f}</code>
            </span>
          ))}
        </div>
        <h2 className="view__title">{v.label}</h2>
        <p className="view__lede">{v.description}. Full interactive view arrives in {v.phase}; counts below are live from the snapshot.</p>
      </header>
      {state.status === "loading" && <Loading label={v.short} />}
      {state.status === "error" && <ErrorNote error={state.error} />}
      {state.status === "ready" && (
        <>
          <div className="preview-grid">
            {stats(state.data).map((s, i) => (
              <Card key={i} title={s.label} unit={s.unit} className="stat-card">
                <div className="stat-card__v num" data-testid="preview-stat">
                  {s.value}
                </div>
                {s.note && <div className="stat-card__n">{s.note}</div>}
              </Card>
            ))}
          </div>
          {children?.(state.data)}
        </>
      )}
    </div>
  );
}

/** Combine two load states. */
export function both<A, B>(a: LoadState<A>, b: LoadState<B>): LoadState<[A, B]> {
  if (a.status === "error") return { status: "error", error: a.error };
  if (b.status === "error") return { status: "error", error: b.error };
  if (a.status === "ready" && b.status === "ready") return { status: "ready", data: [a.data, b.data] };
  return { status: "loading" };
}
