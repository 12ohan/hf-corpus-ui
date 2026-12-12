/**
 * Author-clustered circular layout for the mutual-pair network (pure, deterministic).
 *
 * Nodes are authors. Each author's primary modality is the known modality that appears most
 * often across their pair sides (ties → canonical palette order); authors whose sides carry no
 * known modality are `unknown`. Authors are grouped on the ring by primary modality, hubs first.
 */
import type { ModalityScope, MutualPair } from "../../types/corpus";
import { MODALITIES } from "../../theme/tokens";
import { modalityRank } from "../../lib/keys";

export interface AuthorInfo {
  author: string;
  degree: number;
  primary: ModalityScope;
  modalities: [ModalityScope, number][];
  pairIdx: number[];
}

export function buildAuthors(pairs: MutualPair[]): Map<string, AuthorInfo> {
  type Acc = { degree: number; counts: Map<ModalityScope, number>; pairIdx: number[] };
  const m = new Map<string, Acc>();
  const touch = (a: string, mods: ModalityScope[], i: number) => {
    const e: Acc = m.get(a) ?? { degree: 0, counts: new Map<ModalityScope, number>(), pairIdx: [] };
    e.degree += 1;
    e.pairIdx.push(i);
    mods.forEach((x) => e.counts.set(x, (e.counts.get(x) ?? 0) + 1));
    m.set(a, e);
  };
  pairs.forEach((p, i) => {
    touch(p.src_author, p.src_known_modalities, i);
    touch(p.dst_author, p.dst_known_modalities, i);
  });
  const out = new Map<string, AuthorInfo>();
  for (const [author, e] of m) {
    const modalities = [...e.counts.entries()].sort((a, b) => b[1] - a[1] || modalityRank(a[0]) - modalityRank(b[0]));
    const known = modalities.filter(([x]) => x !== "unknown");
    out.set(author, {
      author,
      degree: e.degree,
      primary: known.length ? known[0][0] : "unknown",
      modalities,
      pairIdx: e.pairIdx,
    });
  }
  return out;
}

export interface RingNode extends AuthorInfo {
  angle: number;
  x: number;
  y: number;
  r: number;
}

export interface RingGroup {
  modality: ModalityScope;
  a0: number;
  a1: number;
  count: number;
}

export interface RingLabel {
  author: string;
  text: string;
  x: number;
  y: number;
  anchor: "start" | "end" | "middle";
  box: { x: number; y: number; w: number; h: number };
  /** Leader from node to label anchor. */
  lx1: number;
  ly1: number;
  lx2: number;
  ly2: number;
}

export interface RingLayout {
  size: number;
  cx: number;
  cy: number;
  R: number;
  nodes: Map<string, RingNode>;
  groups: RingGroup[];
  labels: RingLabel[];
}

const overlap = (a: RingLabel["box"], b: RingLabel["box"], pad: number) =>
  a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

export function layoutRing(
  authors: Map<string, AuthorInfo>,
  size: number,
  opts: { marginX: number; fontSize: number; maxChars: number; hubMin: number; nodeScale: number },
): RingLayout {
  const cx = size / 2;
  const cy = size / 2;
  const R = Math.max(40, size / 2 - opts.marginX);
  const groupsOrder = MODALITIES.filter((m) => [...authors.values()].some((a) => a.primary === m));
  // Within a group, hubs are spread evenly along the group's arc (so their labels have room);
  // the remaining authors fill the gaps in degree order.
  const ordered = groupsOrder.flatMap((g) => {
    const members = [...authors.values()]
      .filter((a) => a.primary === g)
      .sort((a, b) => b.degree - a.degree || a.author.localeCompare(b.author));
    const hubs = members.filter((a) => a.degree >= opts.hubMin);
    const rest = members.filter((a) => a.degree < opts.hubMin);
    const n = members.length;
    const slots: (AuthorInfo | null)[] = new Array<AuthorInfo | null>(n).fill(null);
    hubs.forEach((h, i) => {
      let pos = Math.floor(((i + 0.5) * n) / hubs.length) % n;
      while (slots[pos]) pos = (pos + 1) % n;
      slots[pos] = h;
    });
    let r = 0;
    return slots.map((x) => x ?? rest[r++]);
  });
  const N = ordered.length;
  const G = groupsOrder.length;
  const gap = G > 1 ? Math.min(0.07, Math.PI / (G * 5)) : 0;
  const step = (2 * Math.PI - G * gap) / Math.max(N, 1);
  const start = -Math.PI / 2;

  const nodes = new Map<string, RingNode>();
  const groups: RingGroup[] = [];
  let k = 0;
  groupsOrder.forEach((g, gi) => {
    const members = ordered.filter((a) => a.primary === g);
    const a0 = start + gi * gap + k * step;
    // Keep the group's arc proportional to author count, but give larger hubs
    // more room. With equal spacing, adjacent nodes cover the hub's hit target.
    const radius = (a: AuthorInfo) => (1.4 + Math.sqrt(a.degree) * 0.95) * opts.nodeScale;
    const total = members.reduce((sum, a) => sum + radius(a), 0);
    const radiansPerPixel = (step * members.length) / total;
    let cursor = a0;
    members.forEach((a) => {
      const span = radiansPerPixel * radius(a);
      const angle = cursor + span / 2;
      nodes.set(a.author, {
        ...a,
        angle,
        x: cx + R * Math.cos(angle),
        y: cy + R * Math.sin(angle),
        r: Math.min(radius(a), R * Math.sin(span / 2)),
      });
      cursor += span;
      k++;
    });
    groups.push({ modality: g, a0, a1: start + gi * gap + k * step, count: members.length });
  });

  // Greedy, collision-checked hub labels (largest degree first); a label that would overlap an
  // accepted one or leave the SVG is skipped (its author is still in the tooltip & table).
  const charW = opts.fontSize * 0.62;
  const h = opts.fontSize * 1.3;
  const labels: RingLabel[] = [];
  const hubs = [...nodes.values()]
    .filter((n) => n.degree >= opts.hubMin)
    .sort((a, b) => b.degree - a.degree || a.author.localeCompare(b.author));
  for (const n of hubs) {
    const text = n.author.length > opts.maxChars ? `${n.author.slice(0, opts.maxChars - 1)}…` : n.author;
    const w = text.length * charW;
    const cos = Math.cos(n.angle);
    const sin = Math.sin(n.angle);
    const rr = R + 12;
    const ax = cx + rr * cos;
    const ay = cy + rr * sin;
    let anchor: RingLabel["anchor"];
    let box: RingLabel["box"];
    let ty = ay;
    if (cos > 0.3) {
      anchor = "start";
      box = { x: ax, y: ay - h / 2, w, h };
    } else if (cos < -0.3) {
      anchor = "end";
      box = { x: ax - w, y: ay - h / 2, w, h };
    } else {
      anchor = "middle";
      box = sin < 0 ? { x: ax - w / 2, y: ay - h, w, h } : { x: ax - w / 2, y: ay, w, h };
      ty = sin < 0 ? ay - h / 2 : ay + h / 2;
    }
    if (box.x < 2 || box.y < 2 || box.x + box.w > size - 2 || box.y + box.h > size - 2) continue;
    const cand: RingLabel = {
      author: n.author,
      text,
      x: ax,
      y: ty,
      anchor,
      box,
      lx1: cx + (R + n.r + 1) * cos,
      ly1: cy + (R + n.r + 1) * sin,
      lx2: cx + (R + 10) * cos,
      ly2: cy + (R + 10) * sin,
    };
    if (labels.some((l) => overlap(l.box, cand.box, 1.5))) continue;
    labels.push(cand);
  }
  return { size, cx, cy, R, nodes, groups, labels };
}

/** Quadratic chord between two ring nodes; parallel chords between the same authors fan out. */
export function chordPath(L: RingLayout, a: RingNode, b: RingNode, k: number, m: number): string {
  let d = Math.abs(a.angle - b.angle);
  if (d > Math.PI) d = 2 * Math.PI - d;
  let mid = (a.angle + b.angle) / 2;
  if (Math.abs(a.angle - b.angle) > Math.PI) mid += Math.PI;
  const cr = L.R * Math.pow(1 - d / Math.PI, 1.6) * 0.85;
  let qx = L.cx + cr * Math.cos(mid);
  let qy = L.cy + cr * Math.sin(mid);
  if (m > 1) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const off = (k - (m - 1) / 2) * Math.min(5, 60 / m);
    qx += (-dy / len) * off;
    qy += (dx / len) * off;
  }
  return `M${a.x.toFixed(2)},${a.y.toFixed(2)} Q${qx.toFixed(2)},${qy.toFixed(2)} ${b.x.toFixed(2)},${b.y.toFixed(2)}`;
}

export function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const x0 = cx + r * Math.cos(a0);
  const y0 = cy + r * Math.sin(a0);
  const x1 = cx + r * Math.cos(a1);
  const y1 = cy + r * Math.sin(a1);
  return `M${x0.toFixed(2)},${y0.toFixed(2)} A${r},${r} 0 ${large} 1 ${x1.toFixed(2)},${y1.toFixed(2)}`;
}
