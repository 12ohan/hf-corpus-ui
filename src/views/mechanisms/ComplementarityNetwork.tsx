import { useEffect, useMemo, useState } from "react";
import type { Mechanism } from "../../types/corpus";
import { fmtInt } from "../../lib/format";
import { statusVar, STATUS_ORDER } from "../../theme/tokens";
import { activate, Card, focusShowsHover, InlineCode, mouseOnly, StatusBadge, Tooltip, useMeasure, useMediaQuery, useTip } from "../../components/primitives";
import { useInspector } from "../../state/inspector";

interface Edge {
  key: string;
  src: Mechanism;
  dst: Mechanism;
  criterion: string;
  bidirectional: boolean;
}

type Hover = { type: "node"; id: string } | { type: "edge"; key: string } | null;

export const shortId = (id: string) => id.replace(/^mech_/, "");

/**
 * Deterministic 1-D ordering: BFS from the highest-degree node (ties by id), then adjacent swaps that reduce total
 * edge span until none helps. Same input → same layout, every time.
 */
function orderNodes(mechs: Mechanism[], edges: Edge[]): string[] {
  const ids = [...mechs.map((m) => m.mechanism_id)].sort();
  const adj = new Map<string, Set<string>>(ids.map((i) => [i, new Set<string>()]));
  for (const e of edges) {
    adj.get(e.src.mechanism_id)!.add(e.dst.mechanism_id);
    adj.get(e.dst.mechanism_id)!.add(e.src.mechanism_id);
  }
  const deg = (i: string) => adj.get(i)!.size;
  const byDeg = (a: string, b: string) => deg(b) - deg(a) || a.localeCompare(b);
  const order: string[] = [];
  const seen = new Set<string>();
  for (const start of [...ids].sort(byDeg)) {
    if (seen.has(start)) continue;
    const q = [start];
    seen.add(start);
    while (q.length) {
      const cur = q.shift()!;
      order.push(cur);
      for (const nb of [...adj.get(cur)!].sort(byDeg))
        if (!seen.has(nb)) {
          seen.add(nb);
          q.push(nb);
        }
    }
  }
  const span = (o: string[]) => {
    const pos = new Map(o.map((id, i) => [id, i]));
    return edges.reduce((a, e) => a + Math.abs(pos.get(e.src.mechanism_id)! - pos.get(e.dst.mechanism_id)!), 0);
  };
  let best = span(order);
  for (let improved = true, guard = 0; improved && guard < 200; guard++) {
    improved = false;
    for (let i = 0; i < order.length - 1; i++) {
      [order[i], order[i + 1]] = [order[i + 1], order[i]];
      const s = span(order);
      if (s < best) {
        best = s;
        improved = true;
      } else [order[i], order[i + 1]] = [order[i + 1], order[i]];
    }
  }
  return order;
}

export function ComplementarityNetwork({ mechs, matches }: { mechs: Mechanism[]; matches: Set<string> }) {
  const [ref, w] = useMeasure<HTMLDivElement>();
  const [hover, setHover] = useState<Hover>(null);
  const { tip, setTip, bind } = useTip();
  const { open: openInspector, item: inspectorItem } = useInspector();
  const wide = useMediaQuery("(min-width: 1100px)");
  // Clicking a mark opens the inspector: drop hover + tip so neither is left behind (touch has no "leave").
  const open = (it: Parameters<typeof openInspector>[0]) => {
    setHover(null);
    setTip(null);
    openInspector(it);
  };
  useEffect(() => {
    if (inspectorItem) setHover(null);
  }, [inspectorItem]);

  const byId = useMemo(() => new Map(mechs.map((m) => [m.mechanism_id, m])), [mechs]);
  const edges = useMemo<Edge[]>(() => {
    const raw = mechs.flatMap((m) =>
      m.potentially_complementary_mechanisms
        .filter((e) => byId.has(e.target_mechanism_id))
        .map((e) => ({ src: m, dst: byId.get(e.target_mechanism_id)!, criterion: e.discriminating_criterion })),
    );
    const keys = new Set(raw.map((e) => `${e.src.mechanism_id}>${e.dst.mechanism_id}`));
    return raw.map((e) => ({
      ...e,
      key: `${e.src.mechanism_id}>${e.dst.mechanism_id}`,
      bidirectional: keys.has(`${e.dst.mechanism_id}>${e.src.mechanism_id}`),
    }));
  }, [mechs, byId]);
  const order = useMemo(() => orderNodes(mechs, edges), [mechs, edges]);
  const pos = useMemo(() => new Map(order.map((id, i) => [id, i])), [order]);
  const bidiPairs = edges.filter((e) => e.bidirectional).length / 2;

  const narrow = w < 520;
  const rowH = narrow ? 26 : 28;
  const top = 16;
  const r = 6;
  const labelW = narrow ? 212 : 248;
  const arcW = Math.max(80, Math.min(340, w - labelW - 18));
  const x = arcW;
  const h = top * 2 + (order.length - 1) * rowH;
  const yOf = (id: string) => top + pos.get(id)! * rowH;
  const maxSpan = Math.max(
    1,
    ...edges.map((e) => Math.abs(pos.get(e.src.mechanism_id)! - pos.get(e.dst.mechanism_id)!)),
  );

  const lit = useMemo(() => {
    if (!hover) return null;
    const nodes = new Set<string>();
    const es = new Set<string>();
    if (hover.type === "node") {
      nodes.add(hover.id);
      for (const e of edges)
        if (e.src.mechanism_id === hover.id || e.dst.mechanism_id === hover.id) {
          es.add(e.key);
          nodes.add(e.src.mechanism_id);
          nodes.add(e.dst.mechanism_id);
        }
    } else {
      const e = edges.find((x) => x.key === hover.key);
      if (e) {
        es.add(e.key);
        nodes.add(e.src.mechanism_id);
        nodes.add(e.dst.mechanism_id);
      }
    }
    return { nodes, es };
  }, [hover, edges]);

  const arc = (e: Edge) => {
    const y1 = yOf(e.src.mechanism_id);
    const y2 = yOf(e.dst.mechanism_id);
    const span = Math.abs(pos.get(e.src.mechanism_id)! - pos.get(e.dst.mechanism_id)!);
    // Downward arcs bulge further than upward ones, so A→B and B→A never coincide.
    const factor = y2 > y1 ? 1 : 0.6;
    const b = ((arcW - 10) / 0.75) * Math.pow(span / maxSpan, 0.75) * factor;
    const x0 = x - r - 1;
    return `M${x0},${y1} C${x0 - b},${y1} ${x0 - b},${y2} ${x0 - 1},${y2}`;
  };

  const counts = new Map<string, number>();
  mechs.forEach((m) => counts.set(m.verification_status, (counts.get(m.verification_status) ?? 0) + 1));

  const edgeTip = (e: Edge) => (
    <div>
      <div className="tt-title">
        <code>{shortId(e.src.mechanism_id)}</code> → <code>{shortId(e.dst.mechanism_id)}</code>
        {e.bidirectional && <span className="muted"> (bidirectional)</span>}
      </div>
      <div className="tt-note">
        <b>discriminating_criterion</b> — <InlineCode text={e.criterion} />
      </div>
    </div>
  );

  const edgeList = (
    <ol className="edge-list" data-testid="edge-list">
      {[...edges]
        .sort((a, b) => pos.get(a.src.mechanism_id)! - pos.get(b.src.mechanism_id)! || pos.get(a.dst.mechanism_id)! - pos.get(b.dst.mechanism_id)!)
        .map((e) => {
          const dim = !matches.has(e.src.mechanism_id) || !matches.has(e.dst.mechanism_id);
          return (
            <li key={e.key}>
              <button
                type="button"
                className={`edge-row ${lit?.es.has(e.key) ? "is-lit" : ""} ${dim ? "is-dim" : ""}`}
                onPointerEnter={mouseOnly(() => setHover({ type: "edge", key: e.key }))}
                onPointerLeave={() => setHover(null)}
                onFocus={() => focusShowsHover() && setHover({ type: "edge", key: e.key })}
                onBlur={() => setHover(null)}
                onClick={() => open({ kind: "mechanism", item: e.src })}
              >
                <span className="edge-row__ends">
                  <code>{shortId(e.src.mechanism_id)}</code>
                  <span aria-hidden>{e.bidirectional ? " ⇄ " : " → "}</span>
                  <code>{shortId(e.dst.mechanism_id)}</code>
                </span>
                <span className="edge-row__crit">
                  <InlineCode text={e.criterion} />
                </span>
              </button>
            </li>
          );
        })}
    </ol>
  );

  return (
    <Card
      id="mech-network"
      kicker="Fig. 5"
      title="Complementarity network: potentially_complementary_mechanisms"
      unit={`mechanisms (${fmtInt(mechs.length)}) · directed links (${fmtInt(edges.length)})`}
      footnote={
        <>
          Each arc points from a card to a mechanism it lists as potentially complementary; {fmtInt(bidiPairs)} pairs reference
          each other (drawn as two arcs with different curvature). Node colour = <code>verification_status</code>. Vertical
          order is a deterministic span-minimising layout, not a ranking. Hover for the discriminating criterion; click a node
          to open its dossier. Filters dim non-matching cards.
        </>
      }
    >
      <div className="badge-row" aria-label="Status legend">
        {STATUS_ORDER.filter((s) => counts.has(s)).map((s) => (
          <StatusBadge key={s} status={s} count={counts.get(s)} />
        ))}
      </div>
      <div className={`net-layout ${wide ? "is-wide" : ""}`}>
        <div ref={ref} className="chart" data-testid="mech-network-chart">
          {w > 0 && (
            <svg width={w} height={h} role="img" aria-label="Mechanism complementarity network">
              <defs>
                {(["base", "lit", "dim"] as const).map((k) => (
                  <marker key={k} id={`arrow-${k}`} viewBox="0 0 8 8" refX="7.5" refY="4" markerWidth="7" markerHeight="7" orient="auto">
                    <path d="M0,0.5 L8,4 L0,7.5 z" className={`arrowhead arrowhead--${k}`} />
                  </marker>
                ))}
              </defs>
              {order.map((id) => (
                <line key={`g-${id}`} className="net-rowline" x1={x + r + 4} x2={w} y1={yOf(id)} y2={yOf(id)} />
              ))}
              <g className="net-edges">
                {edges.map((e) => {
                  const filteredOut = !matches.has(e.src.mechanism_id) || !matches.has(e.dst.mechanism_id);
                  const state = lit ? (lit.es.has(e.key) ? "lit" : "dim") : filteredOut ? "dim" : "base";
                  const d = arc(e);
                  return (
                    <g
                      key={e.key}
                      className={`net-edge is-${state}`}
                      data-testid="mech-edge"
                      data-edge={e.key}
                      data-bidirectional={e.bidirectional}
                      aria-label={`${e.src.mechanism_id} to ${e.dst.mechanism_id}`}
                      {...activate(() => open({ kind: "mechanism", item: e.src }))}
                      {...(() => {
                        const bnd = bind(() => edgeTip(e));
                        return {
                          onPointerMove: bnd.onPointerMove,
                          onPointerEnter: mouseOnly(() => setHover({ type: "edge", key: e.key })),
                          onPointerLeave: () => {
                            setHover(null);
                            bnd.onPointerLeave();
                          },
                          onFocus: (ev: React.FocusEvent<Element>) => {
                            if (focusShowsHover()) setHover({ type: "edge", key: e.key });
                            bnd.onFocus(ev);
                          },
                          onBlur: () => {
                            setHover(null);
                            bnd.onBlur();
                          },
                        };
                      })()}
                    >
                      <path d={d} className="net-edge__hit" />
                      <path d={d} className="net-edge__line" markerEnd={`url(#arrow-${state})`} />
                    </g>
                  );
                })}
              </g>
              {order.map((id) => {
                const m = byId.get(id)!;
                const y = yOf(id);
                const filteredOut = !matches.has(id);
                const state = lit ? (lit.nodes.has(id) ? "lit" : "dim") : filteredOut ? "dim" : "base";
                const outN = m.potentially_complementary_mechanisms.length;
                const inN = edges.filter((e) => e.dst.mechanism_id === id).length;
                return (
                  <g
                    key={id}
                    className={`net-node is-${state}`}
                    data-testid="mech-node"
                    data-mech={id}
                    data-matched={!filteredOut}
                    aria-label={`${m.name} (${m.verification_status})`}
                    {...activate(() => open({ kind: "mechanism", item: m }))}
                    {...(() => {
                      const bnd = bind(() => (
                        <div>
                          <div className="tt-title">{m.name}</div>
                          <div className="tt-row">
                            <span>status</span>
                            <StatusBadge status={m.verification_status} />
                          </div>
                          <div className="tt-row">
                            <span>out / in links</span>
                            <b className="num">
                              {outN} / {inN}
                            </b>
                          </div>
                        </div>
                      ));
                      return {
                        onPointerMove: bnd.onPointerMove,
                        onPointerEnter: mouseOnly(() => setHover({ type: "node", id })),
                        onPointerLeave: () => {
                          setHover(null);
                          bnd.onPointerLeave();
                        },
                        onFocus: (ev: React.FocusEvent<Element>) => {
                          if (focusShowsHover()) setHover({ type: "node", id });
                          bnd.onFocus(ev);
                        },
                        onBlur: () => {
                          setHover(null);
                          bnd.onBlur();
                        },
                      };
                    })()}
                  >
                    <rect className="hit" x={x - r - 2} y={y - rowH / 2} width={w - x + r + 2} height={rowH} />
                    <circle cx={x} cy={y} r={r} style={{ fill: statusVar(m.verification_status) }} />
                    <text className="net-label" x={x + r + 8} y={y + 4} data-testid="mech-node-label">
                      {shortId(id)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
        {wide ? (
          <div className="net-side">
            <div className="net-side__t">Directed links ({fmtInt(edges.length)})</div>
            {edgeList}
          </div>
        ) : (
          <details className="table-details">
            <summary>Directed link list ({fmtInt(edges.length)})</summary>
            {edgeList}
          </details>
        )}
      </div>
      <Tooltip tip={tip} />
    </Card>
  );
}
