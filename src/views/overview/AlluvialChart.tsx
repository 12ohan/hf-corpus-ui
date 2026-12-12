import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CorpusSummary, ModalityFlow, ModalityScope } from "../../types/corpus";
import { fmtInt, fmtPct, pctOf } from "../../lib/format";
import { MODALITIES, modalityVar } from "../../theme/tokens";
import { activate, Card, focusShowsHover, ModalityChip, mouseOnly, Segmented, Tooltip, useMeasure, useTip } from "../../components/primitives";
import { useInspector, type InspectorItem } from "../../state/inspector";
import { sum } from "./derive";

type Mode = "changed" | "all";

interface Node {
  scope: ModalityScope;
  side: "v1" | "v2";
  total: number;
  y: number;
  h: number;
  labelY: number;
}

const LABEL_SEP = 28; // two-line label block height; node gaps never go below this
const HIT_MIN = 24; // minimum node hit target (px), for touch

/** Push label centres apart so no two blocks overlap, staying within [lo, hi]. */
function relax(ys: number[], lo: number, hi: number, sep: number): number[] {
  const out = [...ys];
  for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + sep);
  if (out.length && out[out.length - 1] > hi) {
    out[out.length - 1] = hi;
    for (let i = out.length - 2; i >= 0; i--) out[i] = Math.min(out[i], out[i + 1] - sep);
  }
  if (out.length && out[0] < lo) {
    out[0] = lo;
    for (let i = 1; i < out.length; i++) out[i] = Math.max(out[i], out[i - 1] + sep);
  }
  return out;
}

export function AlluvialChart({ s }: { s: CorpusSummary }) {
  const [mode, setMode] = useState<Mode>("changed");
  const [hover, setHover] = useState<{ type: "flow"; key: string } | { type: "node"; side: "v1" | "v2"; scope: string } | null>(null);
  const [ref, w] = useMeasure<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement>(null);
  const { tip, setTip, bind } = useTip();
  const { open: openInspector, item: inspectorItem } = useInspector();
  // Opening the inspector from a mark or a table row clears hover + tip (a tap has no "leave" to do it).
  const open = (it: InspectorItem) => {
    setHover(null);
    setTip(null);
    openInspector(it);
  };
  useEffect(() => {
    if (inspectorItem) setHover(null);
  }, [inspectorItem]);

  const all = s.modality_v1_to_v2_flows;
  const allTotal = sum(all.map((f) => f.bundles));
  const changedFlows = all.filter((f) => f.changed);
  const changedTotal = sum(changedFlows.map((f) => f.bundles));
  const changedPct = pctOf(changedTotal, allTotal);
  const flows = mode === "changed" ? changedFlows : all;
  const total = mode === "changed" ? changedTotal : allTotal;
  const v1Totals = useMemo(() => {
    const m = new Map<string, number>();
    all.forEach((f) => m.set(f.from, (m.get(f.from) ?? 0) + f.bundles));
    return m;
  }, [all]);

  const narrow = w < 640;
  // Narrow layout puts labels inside the plot, over crossing ribbons: size a subtle card-coloured
  // backdrop to each rendered label's real bbox so the text stays crisp without hiding the flows.
  useLayoutEffect(() => {
    const svg = svgRef.current;
    if (!svg || !narrow) return;
    svg.querySelectorAll<SVGGElement>("g.node-label-g").forEach((g) => {
      const t = g.querySelector("text");
      const r = g.querySelector<SVGRectElement>("rect.node-label-bg");
      if (!t || !r) return;
      const b = t.getBBox();
      r.setAttribute("x", String(b.x - 3));
      r.setAttribute("y", String(b.y - 1));
      r.setAttribute("width", String(b.width + 6));
      r.setAttribute("height", String(b.height + 2));
    });
  });
  const nodeW = 12;
  const padX = narrow ? 0 : 168;
  const xL = padX;
  const xR = w - padX - nodeW;
  const top = 18;
  const H = narrow ? 470 : 440;
  const bottom = H - 14;

  const layout = useMemo(() => {
    const order = (sc: string) => MODALITIES.indexOf(sc as ModalityScope);
    const minGap = LABEL_SEP + 2;
    const sideTotals = (side: "v1" | "v2") => {
      const tot = new Map<ModalityScope, number>();
      flows.forEach((f) => {
        const key = side === "v1" ? f.from : f.to;
        tot.set(key, (tot.get(key) ?? 0) + f.bundles);
      });
      return tot;
    };
    const totL = sideTotals("v1");
    const totR = sideTotals("v2");
    const nMax = Math.max(totL.size, totR.size);
    // One shared bundles→pixels factor so ribbon thickness matches on both sides.
    const k = (bottom - top - minGap * Math.max(0, nMax - 1) - 2 * nMax) / total;
    const sideNodes = (side: "v1" | "v2", tot: Map<ModalityScope, number>): Node[] => {
      const scopes = MODALITIES.filter((m) => (tot.get(m) ?? 0) > 0);
      const n = scopes.length;
      const heights = scopes.map((sc) => Math.max(2, (tot.get(sc) ?? 0) * k));
      const gap = n > 1 ? (bottom - top - sum(heights)) / (n - 1) : 0;
      let y = top;
      const nodes = scopes.map((sc, i) => {
        const node: Node = { scope: sc, side, total: tot.get(sc) ?? 0, y, h: heights[i], labelY: y + heights[i] / 2 };
        y += heights[i] + gap;
        return node;
      });
      const ly = relax(
        nodes.map((nd) => nd.labelY),
        top + LABEL_SEP / 2 - 6,
        bottom - LABEL_SEP / 2 + 6,
        LABEL_SEP,
      );
      nodes.forEach((nd, i) => (nd.labelY = ly[i]));
      return nodes;
    };
    const L = { nodes: sideNodes("v1", totL) };
    const R = { nodes: sideNodes("v2", totR) };
    // Ribbon offsets within nodes.
    const offL = new Map<string, number>();
    const offR = new Map<string, number>();
    const ribbons = [...flows]
      .sort((a, b) => order(a.from) - order(b.from) || order(a.to) - order(b.to))
      .map((f) => {
        const ln = L.nodes.find((n) => n.scope === f.from)!;
        const rn = R.nodes.find((n) => n.scope === f.to)!;
        const t = Math.max(0.75, f.bundles * k);
        const sy = ln.y + (offL.get(f.from) ?? 0);
        offL.set(f.from, (offL.get(f.from) ?? 0) + f.bundles * k);
        return { f, t, sy, rn, ty: 0 };
      });
    [...ribbons]
      .sort((a, b) => order(a.f.to) - order(b.f.to) || order(a.f.from) - order(b.f.from))
      .forEach((r) => {
        r.ty = r.rn.y + (offR.get(r.f.to) ?? 0);
        offR.set(r.f.to, (offR.get(r.f.to) ?? 0) + r.f.bundles * k);
      });
    return { L: L.nodes, R: R.nodes, ribbons };
  }, [flows, total, top, bottom]);

  const flowKey = (f: ModalityFlow) => `${f.from}->${f.to}`;
  const isLit = (f: ModalityFlow) => {
    if (!hover) return true;
    if (hover.type === "flow") return hover.key === flowKey(f);
    return hover.side === "v1" ? f.from === hover.scope : f.to === hover.scope;
  };

  const ribbonPath = (sy: number, ty: number, t: number) => {
    const a = xL + nodeW;
    const b = xR;
    const m = (a + b) / 2;
    return `M${a},${sy} C${m},${sy} ${m},${ty} ${b},${ty} L${b},${ty + t} C${m},${ty + t} ${m},${sy + t} ${a},${sy + t} Z`;
  };

  const flowTip = (f: ModalityFlow) => (
    <div>
      <div className="tt-title">
        <code>{f.from}</code> → <code>{f.to}</code>
      </div>
      <div className="tt-row">
        <span>bundles</span>
        <b className="num">{fmtInt(f.bundles)}</b>
      </div>
      <div className="tt-row">
        <span>of v1 {f.from}</span>
        <b className="num">{fmtPct(pctOf(f.bundles, v1Totals.get(f.from) ?? 0))}</b>
      </div>
      <div className="tt-row">
        <span>of all L3</span>
        <b className="num">{fmtPct(pctOf(f.bundles, allTotal), 3)}</b>
      </div>
    </div>
  );

  const nodeLabel = (n: Node) => {
    const left = n.side === "v1";
    const x = narrow ? (left ? xL + nodeW + 6 : xR - 6) : left ? xL - 8 : xR + nodeW + 8;
    const anchor = narrow ? (left ? "start" : "end") : left ? "end" : "start";
    return (
      <text
        className={`node-label ${narrow ? "halo" : ""}`}
        x={x}
        y={n.labelY - 3}
        textAnchor={anchor}
        data-testid="alluvial-label"
      >
        <tspan x={x} className="node-label__name">
          {n.scope}
        </tspan>
        <tspan x={x} dy={13} className="node-label__n num">
          {fmtInt(n.total)} · {fmtPct(pctOf(n.total, total), 1)}
        </tspan>
      </text>
    );
  };

  return (
    <Card
      id="alluvial"
      kicker="Fig. 4"
      title="Modality scope reassignment, v1 → v2"
      unit={`bundles (all ${fmtInt(allTotal)} L3)`}
      actions={
        <Segmented<Mode>
          label="Flow filter"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setHover(null);
          }}
          testId="alluvial-mode"
          options={[
            {
              value: "changed",
              label: (
                <>
                  Changed only <span className="num">({fmtInt(changedTotal)} · {fmtPct(changedPct)})</span>
                </>
              ),
            },
            {
              value: "all",
              label: (
                <>
                  All flows <span className="num">({fmtInt(allTotal)})</span>
                </>
              ),
            },
          ]}
        />
      }
      footnote={
        <>
          Left: v1 <code>modality_scope</code>; right: v2. Ribbon thickness ∝ bundles, coloured by v1 source. Node
          heights are scaled within the selected filter ({fmtInt(total)} bundles); nodes under 2px are drawn at 2px.{" "}
          {mode === "changed" ? (
            <>
              <span className="num">{fmtInt(changedTotal)}</span> of <span className="num">{fmtInt(allTotal)}</span>{" "}
              bundles (<span className="num">{fmtPct(changedPct)}</span>) changed scope.
            </>
          ) : (
            <>Unchanged flows dominate; switch to “Changed only” to see the reassignments.</>
          )}{" "}
          Hover to highlight, click to inspect.
        </>
      }
    >
      <div ref={ref} className="chart" data-testid="alluvial-chart" data-mode={mode}>
        {w > 0 && (
          <svg
            ref={svgRef}
            width={w}
            height={H}
            className={narrow ? "alluvial--narrow" : undefined}
            role="img"
            aria-label={`Modality flows v1 to v2, ${mode === "changed" ? "changed only" : "all flows"}`}
          >
            <text className="axis-title" x={xL} y={12}>
              v1
            </text>
            <text className="axis-title" x={xR + nodeW} y={12} textAnchor="end">
              v2
            </text>
            <g className="ribbons">
              {layout.ribbons.map(({ f, t, sy, ty }) => (
                <path
                  key={flowKey(f)}
                  d={ribbonPath(sy, ty, t)}
                  className={`ribbon ${isLit(f) ? "is-lit" : "is-dim"} ${hover ? "has-hover" : ""}`}
                  style={{ fill: modalityVar(f.from) }}
                  data-testid="alluvial-ribbon"
                  aria-label={`${f.from} to ${f.to}: ${fmtInt(f.bundles)} bundles`}
                  {...activate(() => open({ kind: "flow", flow: f, v1Total: v1Totals.get(f.from) ?? 0, allTotal }))}
                  onPointerEnter={mouseOnly(() => setHover({ type: "flow", key: flowKey(f) }))}
                  {...(() => {
                    const b = bind(() => flowTip(f));
                    return {
                      onPointerMove: b.onPointerMove,
                      onFocus: (e: React.FocusEvent<Element>) => {
                        if (focusShowsHover()) setHover({ type: "flow", key: flowKey(f) });
                        b.onFocus(e);
                      },
                      onPointerLeave: () => {
                        setHover(null);
                        b.onPointerLeave();
                      },
                      onBlur: () => {
                        setHover(null);
                        b.onBlur();
                      },
                    };
                  })()}
                />
              ))}
            </g>
            {[...layout.L, ...layout.R].map((n) => {
              const x = n.side === "v1" ? xL : xR;
              const nodeFlows = flows.filter((f) => (n.side === "v1" ? f.from : f.to) === n.scope);
              return (
                <g
                  key={`${n.side}-${n.scope}`}
                  className="node"
                  data-testid="alluvial-node"
                  aria-label={`${n.side} ${n.scope}: ${fmtInt(n.total)} bundles`}
                  {...activate(() =>
                    open({ kind: "modality_node", side: n.side, scope: n.scope, total: n.total, flows: nodeFlows, allTotal }),
                  )}
                  onPointerEnter={mouseOnly(() => setHover({ type: "node", side: n.side, scope: n.scope }))}
                  onPointerLeave={() => setHover(null)}
                >
                  {(() => {
                    // Hit area: 4px around the node, never under HIT_MIN×HIT_MIN (touch), kept inside the SVG.
                    const hw = Math.max(HIT_MIN, nodeW + 8);
                    const hh = Math.max(HIT_MIN, n.h + 8);
                    const hx = Math.min(Math.max(0, x + nodeW / 2 - hw / 2), w - hw);
                    const hy = Math.min(Math.max(0, n.y + n.h / 2 - hh / 2), H - hh);
                    return <rect className="hit" x={hx} y={hy} width={hw} height={hh} data-testid="alluvial-node-hit" />;
                  })()}
                  <rect x={x} y={n.y} width={nodeW} height={n.h} rx={2} style={{ fill: modalityVar(n.scope) }} />
                </g>
              );
            })}
            {[...layout.L, ...layout.R].map((n) => (
              <g key={`l-${n.side}-${n.scope}`} className="node-label-g">
                {narrow && <rect className="node-label-bg" rx={3} width={0} height={0} />}
                {nodeLabel(n)}
              </g>
            ))}
          </svg>
        )}
      </div>
      <details className="table-details" data-testid="alluvial-flow-table">
        <summary>Flow table ({flows.length} flows · click a row to inspect)</summary>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>v1</th>
                <th>v2</th>
                <th className="r">Bundles</th>
                <th className="r">% of filter</th>
              </tr>
            </thead>
            <tbody>
              {flows.map((f) => (
                <tr
                  key={flowKey(f)}
                  className="clickable"
                  data-testid="alluvial-flow-row"
                  data-flow={flowKey(f)}
                  aria-label={`${f.from} to ${f.to}: ${fmtInt(f.bundles)} bundles. Open in the inspector`}
                  {...activate(() => open({ kind: "flow", flow: f, v1Total: v1Totals.get(f.from) ?? 0, allTotal }))}
                >
                  <td>
                    <ModalityChip scope={f.from} wrap />
                  </td>
                  <td>
                    <ModalityChip scope={f.to} wrap />
                  </td>
                  <td className="r num">{fmtInt(f.bundles)}</td>
                  <td className="r num muted">{fmtPct(pctOf(f.bundles, total), 3)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <Tooltip tip={tip} />
    </Card>
  );
}
