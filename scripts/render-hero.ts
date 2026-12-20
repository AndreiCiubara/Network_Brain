/**
 * Renders the animated README figure, docs/assets/hero-{light,dark}.svg, from the graph engine
 * itself: every position, colour, size, ring and moving dot comes out of src/core/graph.
 *
 *   npm run render:hero
 *
 * The graph is synthetic (a seeded stochastic block model plus a few people known through a
 * single contact), so the output is byte-for-byte reproducible and holds no personal data.
 * Animation is CSS keyframes plus SMIL <animateMotion>, both of which GitHub renders inside
 * <img>; `prefers-reduced-motion` shows the final frame.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  betweennessCentrality,
  biconnectivity,
  buildAdjacency,
  connectedComponents,
  type Edge,
  forceLayout,
  fromAdjacency,
  type Graph,
  louvain,
  mulberry32,
  plantedPartition,
} from "@/core/graph";

// ---------------------------------------------------------------------------------------------
// Graph

const SEED = 7;
const BLOCKS = [46, 40, 36, 32, 28, 24, 20, 16];

function buildGraph(): Graph {
  const sbm = plantedPartition(BLOCKS, 0.19, 0.0042, SEED);
  const rand = mulberry32(SEED * 101);
  const ids = [...sbm.ids];
  const edges: Edge[] = [...sbm.edges];
  const pick = () => sbm.ids[Math.floor(rand() * sbm.ids.length)];
  let next = ids.length + 1;
  // Pendant contacts and short chains: people known through exactly one person. These are
  // what the articulation-point and bridge passes exist to find.
  for (let k = 0; k < 12; k++) {
    ids.push(next);
    edges.push({ a: pick(), b: next++, strength: 1 });
  }
  for (let k = 0; k < 3; k++) {
    const a = next++;
    const b = next++;
    ids.push(a, b);
    edges.push({ a: pick(), b: a, strength: 2 }, { a, b, strength: 1 });
  }
  const full = fromAdjacency(buildAdjacency(ids, edges));
  // Keep the largest connected component so every node is reachable from the BFS source.
  const { component, count } = connectedComponents(full);
  const sizes = new Array<number>(count).fill(0);
  for (let i = 0; i < full.n; i++) sizes[component[i]]++;
  const giant = sizes.indexOf(Math.max(...sizes));
  const keep = new Set(full.ids.filter((_, i) => component[i] === giant));
  return fromAdjacency(
    buildAdjacency(
      keep,
      edges.filter((e) => keep.has(e.a) && keep.has(e.b)),
    ),
  );
}

const g = buildGraph();
const neighbours = (i: number) => g.targets.subarray(g.offsets[i], g.offsets[i + 1]);

// Communities, renumbered largest first so the palette is assigned in a fixed order.
const lv = louvain(g);
const PALETTE_SLOTS = 8;
if (lv.count > PALETTE_SLOTS) throw new Error(`${lv.count} communities: more than the ${PALETTE_SLOTS} palette slots`);
const commSize = new Array<number>(lv.count).fill(0);
for (let i = 0; i < g.n; i++) commSize[lv.community[i]]++;
const rankOf = new Map(
  commSize
    .map((size, c) => ({ size, c }))
    .sort((x, y) => y.size - x.size || x.c - y.c)
    .map(({ c }, rank) => [c, rank]),
);
const comm = Int32Array.from(lv.community, (c) => rankOf.get(c) as number);
const sizeOf = (k: number) => commSize[[...rankOf].find(([, r]) => r === k)?.[0] ?? 0];

const bc = betweennessCentrality(g, { weighted: false, normalized: true });
const bMax = Math.max(...bc);
const { cutVertices, bridges } = biconnectivity(g);
const byBetweenness = Array.from({ length: g.n }, (_, i) => i).sort((a, b) => bc[b] - bc[a] || a - b);
const source = byBetweenness[0];

// ---------------------------------------------------------------------------------------------
// Geometry

const W = 1040;
const H = 620;
const PLOT = { x: 24, y: 24, size: 572 };
const PAD = 34;

const layout = forceLayout(g, { groups: comm, seed: SEED, iterations: 500 });
const px = Float64Array.from(layout.x, (v) => PLOT.x + PAD + v * (PLOT.size - 2 * PAD));
const py = Float64Array.from(layout.y, (v) => PLOT.y + PAD + v * (PLOT.size - 2 * PAD));
const radius = Float64Array.from(bc, (b) => 3.4 + 9 * Math.sqrt(b / bMax));
const BASE_R = 3.4;

function bfs(from: number): { dist: Int32Array; parent: Int32Array; order: number[] } {
  const dist = new Int32Array(g.n).fill(-1);
  const parent = new Int32Array(g.n).fill(-1);
  const order = [from];
  dist[from] = 0;
  for (let head = 0; head < order.length; head++) {
    const v = order[head];
    for (const w of neighbours(v)) {
      if (dist[w] !== -1) continue;
      dist[w] = dist[v] + 1;
      parent[w] = v;
      order.push(w);
    }
  }
  return { dist, parent, order };
}

function convexHull(points: [number, number][]): [number, number][] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: number[], a: number[], b: number[]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (pts: [number, number][]) => {
    const out: [number, number][] = [];
    for (const q of pts) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop();
      out.push(q);
    }
    out.pop();
    return out;
  };
  return [...half(p), ...half([...p].reverse())];
}

// ---------------------------------------------------------------------------------------------
// Timeline (seconds). Each step of the pipeline in the side panel lights up when its pass plays.

const T = { csr: 0.3, bfs: 0.6, louvain: 3.9, brandes: 5.8, tarjan: 7.0, paths: 8.0 };
const WAVE = 3.0;

const wave = bfs(source);
const maxDist = Math.max(...wave.dist);
const appear = new Float64Array(g.n);
{
  const levelSize = new Array<number>(maxDist + 1).fill(0);
  const seen = new Array<number>(maxDist + 1).fill(0);
  for (const v of wave.order) levelSize[wave.dist[v]]++;
  for (const v of wave.order) {
    const d = wave.dist[v];
    const within = seen[d]++ / Math.max(1, levelSize[d]);
    appear[v] = T.bfs + (WAVE * (d + 0.8 * within)) / (maxDist + 0.8);
  }
}
const jitter = mulberry32(SEED * 7919);
const tint = Float64Array.from(comm, (k) => T.louvain + 0.18 * k + 0.25 * jitter());
const grow = new Float64Array(g.n);
byBetweenness.forEach((v, rank) => {
  grow[v] = T.brandes + (0.6 * rank) / g.n;
});

// Packets: shortest paths between different communities that run through a top broker.
const brokers = new Set(byBetweenness.slice(0, 16));
const packetRand = mulberry32(SEED * 31);
const packets: number[][] = [];
const usedEnds = new Set<number>();
for (let attempt = 0; packets.length < 12 && attempt < 5000; attempt++) {
  const u = Math.floor(packetRand() * g.n);
  const v = Math.floor(packetRand() * g.n);
  if (comm[u] === comm[v] || usedEnds.has(u) || usedEnds.has(v)) continue;
  const { parent } = bfs(u);
  const path = [v];
  while (path[path.length - 1] !== u) path.push(parent[path[path.length - 1]]);
  if (path.length < 6 || !path.some((w) => brokers.has(w))) continue;
  usedEnds.add(u);
  usedEnds.add(v);
  packets.push(path.reverse());
}

// ---------------------------------------------------------------------------------------------
// Themes. Categorical slots are the validated 8-hue order (light on #ffffff, dark on #0d1117).

interface Theme {
  surface: string;
  border: string;
  ink: string;
  ink2: string;
  hairline: string;
  edge: string;
  neutral: string;
  series: string[];
}

const THEMES: Record<"light" | "dark", Theme> = {
  light: {
    surface: "#ffffff",
    border: "#d1d9e0",
    ink: "#1f2328",
    ink2: "#59636e",
    hairline: "#d1d9e0",
    edge: "#8c959f",
    neutral: "#8c959f",
    series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"],
  },
  dark: {
    surface: "#0d1117",
    border: "#3d444d",
    ink: "#f0f6fc",
    ink2: "#9198a1",
    hairline: "#3d444d",
    edge: "#656c76",
    neutral: "#6e7681",
    series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"],
  },
};

// ---------------------------------------------------------------------------------------------
// SVG

const f = (v: number, digits = 1) => Number(v.toFixed(digits)).toString();
const s = (t: number) => `${f(t, 2)}s`;
const esc = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const thousands = (v: number) => v.toLocaleString("en-US");

function render(theme: Theme): string {
  const out: string[] = [];
  const color = (i: number) => theme.series[comm[i]];

  out.push(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-labelledby="title desc">`,
    `<title id="title">Network Brain graph engine on a synthetic network of ${g.n} people</title>`,
    `<desc id="desc">A breadth-first wave reveals ${g.n} nodes and ${thousands(g.m)} edges; Louvain colours ${lv.count} communities (modularity ${f(lv.modularity, 3)}); node size grows with betweenness centrality; ${cutVertices.reduce((a, b) => a + b, 0)} articulation points pulse and ${bridges.length} bridges are dashed; dots then travel along shortest paths through the top brokers.</desc>`,
    `<style>
svg{font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,"Liberation Mono",monospace}
.fx{transform-box:fill-box;transform-origin:center}
.n{animation:appear .5s cubic-bezier(.2,.9,.3,1.25) both}
.n circle{stroke:${theme.surface};stroke-width:1.5;animation:tint .6s ease both,grow .8s cubic-bezier(.2,.9,.3,1.15) both}
.e{fill:none;stroke-linecap:round;stroke-dasharray:1 1;animation:draw .4s ease-out both,etint .6s ease both}
.e.x{animation:draw .4s ease-out both}
.hull{animation:fade .9s ease both}
.lbl{animation:fade .6s ease both}
.br{stroke:${theme.ink};stroke-width:1.6;stroke-dasharray:3 3;fill:none;animation:fade .5s ease both,flow .9s linear infinite}
.ring{fill:none;stroke:${theme.ink};stroke-width:1.3;animation:appear .45s ease both}
.pulse{fill:none;stroke:${theme.ink};stroke-width:1.2;opacity:0;animation:pulse 2.6s ease-out infinite}
.step{animation:on .5s ease both}
.dot{animation:appear .4s cubic-bezier(.2,.9,.3,1.3) both}
.rail{stroke-dasharray:1 1;animation:draw ${s(T.tarjan - T.csr)} linear ${s(T.csr)} both}
.bar{transform-box:fill-box;transform-origin:left center;animation:bar .9s cubic-bezier(.2,.8,.2,1) both}
.badge{paint-order:stroke;stroke:${theme.surface};stroke-width:3px;stroke-linejoin:round;animation:fade .4s ease both}
@keyframes appear{from{opacity:0;transform:scale(0)}}
@keyframes grow{from{transform:scale(var(--s0))}}
@keyframes tint{from{fill:${theme.neutral}}}
@keyframes etint{from{stroke:${theme.edge};stroke-opacity:.45}}
@keyframes draw{from{stroke-dashoffset:1}}
@keyframes fade{from{opacity:0}}
@keyframes flow{to{stroke-dashoffset:-6}}
@keyframes pulse{0%{opacity:.75;transform:scale(1)}100%{opacity:0;transform:scale(2.6)}}
@keyframes on{from{opacity:.25}}
@keyframes bar{from{transform:scaleX(0)}}
@media (prefers-reduced-motion:reduce){*{animation:none!important}.packets{display:none}}
</style>`,
    `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" rx="12" fill="${theme.surface}" stroke="${theme.border}"/>`,
  );

  // Community hulls: a convex hull drawn with a wide round stroke reads as a padded blob.
  out.push(`<g>`);
  for (let k = 0; k < lv.count; k++) {
    const pts: [number, number][] = [];
    for (let i = 0; i < g.n; i++) if (comm[i] === k) pts.push([px[i], py[i]]);
    const hull = convexHull(pts)
      .map(([x, y]) => `${f(x)},${f(y)}`)
      .join(" ");
    out.push(
      `<g class="hull" opacity="${theme === THEMES.dark ? 0.13 : 0.09}" style="animation-delay:${s(T.louvain + 0.6 + 0.18 * k)}"><polygon points="${hull}" fill="${theme.series[k]}" stroke="${theme.series[k]}" stroke-width="26" stroke-linejoin="round"/></g>`,
    );
  }
  out.push(`</g>`);

  // Edges draw outward from whichever end the wave reached first.
  out.push(`<g>`);
  for (let i = 0; i < g.n; i++) {
    for (let e = g.offsets[i]; e < g.offsets[i + 1]; e++) {
      const j = g.targets[e];
      if (j <= i) continue;
      const [a, b] = appear[i] <= appear[j] ? [i, j] : [j, i];
      const w = g.weights[e];
      const same = comm[a] === comm[b];
      const start = appear[a];
      const dur = Math.max(0.3, appear[b] - appear[a]);
      const coords = `x1="${f(px[a])}" y1="${f(py[a])}" x2="${f(px[b])}" y2="${f(py[b])}"`;
      if (same) {
        out.push(
          `<line class="e" ${coords} pathLength="1" stroke="${color(a)}" stroke-opacity=".55" stroke-width="${f(0.5 + 0.3 * w, 2)}" style="animation-duration:${s(dur)},.6s;animation-delay:${s(start)},${s(tint[a])}"/>`,
        );
      } else {
        out.push(
          `<line class="e x" ${coords} pathLength="1" stroke="${theme.edge}" stroke-opacity=".45" stroke-width="${f(0.4 + 0.25 * w, 2)}" style="animation-duration:${s(dur)};animation-delay:${s(start)}"/>`,
        );
      }
    }
  }
  out.push(`</g>`);

  // Bridges: edges whose removal splits the network.
  out.push(`<g>`);
  bridges.forEach(([u, v], idx) => {
    out.push(
      `<line class="br" x1="${f(px[u])}" y1="${f(py[u])}" x2="${f(px[v])}" y2="${f(py[v])}" style="animation-delay:${s(T.tarjan + 0.03 * idx)},${s(T.tarjan + 0.5)}"/>`,
    );
  });
  out.push(`</g>`);

  // Shortest-path highlights, lit in sync with the packet that travels them.
  const speed = 210; // px per second
  const packetTiming = packets.map((path, k) => {
    let length = 0;
    for (let q = 1; q < path.length; q++)
      length += Math.hypot(px[path[q]] - px[path[q - 1]], py[path[q]] - py[path[q - 1]]);
    const travel = length / speed;
    return { path, travel, cycle: travel + 1.6, begin: T.paths + 0.62 * k };
  });
  out.push(`<g class="packets">`);
  for (const { path, travel, cycle, begin } of packetTiming) {
    const pts = path.map((v) => `${f(px[v])},${f(py[v])}`).join(" ");
    const lit = f(travel / cycle, 3);
    out.push(
      `<polyline points="${pts}" fill="none" stroke="${theme.ink}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" opacity="0"><animate attributeName="opacity" values="0;.5;.5;0;0" keyTimes="0;.08;${lit};${f(Math.min(0.99, travel / cycle + 0.12), 3)};1" dur="${s(cycle)}" begin="${s(begin)}" repeatCount="indefinite"/></polyline>`,
    );
  }
  out.push(`</g>`);

  // Nodes.
  out.push(`<g>`);
  for (const v of wave.order) {
    out.push(
      `<g class="n fx" style="animation-delay:${s(appear[v])}"><circle class="fx" cx="${f(px[v])}" cy="${f(py[v])}" r="${f(radius[v], 2)}" fill="${color(v)}" style="--s0:${f(BASE_R / radius[v], 3)};animation-delay:${s(tint[v])},${s(grow[v])}"/></g>`,
    );
  }
  out.push(`</g>`);

  // Articulation points: a static ring plus a pulse.
  out.push(`<g>`);
  let cutIndex = 0;
  for (let v = 0; v < g.n; v++) {
    if (!cutVertices[v]) continue;
    const r = f(radius[v] + 3.5, 2);
    const at = T.tarjan + 0.04 * cutIndex;
    out.push(
      `<circle class="ring fx" cx="${f(px[v])}" cy="${f(py[v])}" r="${r}" style="animation-delay:${s(at)}"/>`,
      `<circle class="pulse fx" cx="${f(px[v])}" cy="${f(py[v])}" r="${r}" style="animation-delay:${s(at + 0.5 + ((cutIndex * 0.37) % 2.6))}"/>`,
    );
    cutIndex++;
  }
  out.push(`</g>`);

  // Packets ride on top of the nodes, with a short fading trail.
  out.push(`<g class="packets">`);
  for (const { path, travel, cycle, begin } of packetTiming) {
    const d = `M${path.map((v) => `${f(px[v])} ${f(py[v])}`).join("L")}`;
    const end = f(travel / cycle, 3);
    [
      { r: 3.6, o: 1, lag: 0 },
      { r: 2.8, o: 0.55, lag: 0.05 },
      { r: 2.1, o: 0.3, lag: 0.1 },
    ].forEach(({ r, o, lag }) => {
      out.push(
        `<circle r="${r}" fill="${theme.ink}" opacity="0"><animateMotion path="${d}" dur="${s(cycle)}" begin="${s(begin + lag)}" repeatCount="indefinite" calcMode="linear" keyPoints="0;1;1" keyTimes="0;${end};1"/><animate attributeName="opacity" values="0;${o};${o};0;0" keyTimes="0;.04;${end};${f(Math.min(0.99, travel / cycle + 0.05), 3)};1" dur="${s(cycle)}" begin="${s(begin + lag)}" repeatCount="indefinite"/></circle>`,
      );
    });
  }
  out.push(`</g>`);

  // Rank badges on the five strongest brokers.
  const top = byBetweenness.slice(0, 5);
  out.push(`<g font-size="13" font-weight="600" fill="${theme.ink}">`);
  top.forEach((v, rank) => {
    out.push(
      `<text class="badge" x="${f(px[v] + radius[v] + 3)}" y="${f(py[v] - radius[v] - 2)}" style="animation-delay:${s(T.brandes + 0.8 + 0.1 * rank)}">${rank + 1}</text>`,
    );
  });
  out.push(`</g>`);

  // Community labels: of 24 spots just outside each community, take the one farthest from
  // any node and from the labels already placed.
  out.push(`<g font-size="13" fill="${theme.ink2}">`);
  const placed: [number, number][] = [];
  for (let k = 0; k < lv.count; k++) {
    const members: number[] = [];
    for (let i = 0; i < g.n; i++) if (comm[i] === k) members.push(i);
    const mx = members.reduce((a, i) => a + px[i], 0) / members.length;
    const my = members.reduce((a, i) => a + py[i], 0) / members.length;
    let best = { x: mx, y: my, score: -1 };
    for (let a = 0; a < 24; a++) {
      const dx = Math.cos((2 * Math.PI * a) / 24);
      const dy = Math.sin((2 * Math.PI * a) / 24);
      const reach = Math.max(...members.map((i) => (px[i] - mx) * dx + (py[i] - my) * dy));
      const x = mx + dx * (reach + 26);
      const y = my + dy * (reach + 26);
      if (x < PLOT.x + 44 || x > PLOT.x + PLOT.size - 44 || y < PLOT.y + 12 || y > PLOT.y + PLOT.size) continue;
      let score = Number.POSITIVE_INFINITY;
      for (let i = 0; i < g.n; i++) score = Math.min(score, Math.hypot(px[i] - x, (py[i] - y) * 1.6));
      for (const [qx, qy] of placed) score = Math.min(score, Math.hypot(qx - x, qy - y) / 2);
      if (score > best.score) best = { x, y, score };
    }
    placed.push([best.x, best.y]);
    out.push(
      `<g class="lbl" style="animation-delay:${s(T.louvain + 0.8 + 0.18 * k)}"><circle cx="${f(best.x - 30)}" cy="${f(best.y - 1)}" r="4" fill="${theme.series[k]}"/><text x="${f(best.x - 22)}" y="${f(best.y + 4)}">c${k + 1} · ${sizeOf(k)}</text></g>`,
    );
  }
  out.push(`</g>`);

  out.push(panel(theme, top));
  out.push(`</svg>`);
  return `${out.join("\n")}\n`;
}

function panel(theme: Theme, top: number[]): string {
  const x0 = 632;
  const out: string[] = [];
  const cuts = cutVertices.reduce((a, b) => a + b, 0);
  out.push(
    `<line x1="${x0 - 16}" y1="40" x2="${x0 - 16}" y2="${H - 40}" stroke="${theme.hairline}"/>`,
    `<text x="${x0}" y="56" font-size="13" fill="${theme.ink2}">src/core/graph</text>`,
  );

  const steps: [string, string, number][] = [
    ["csr", `${g.n} nodes · ${thousands(g.m)} edges`, T.csr],
    ["bfs", `wavefront, ${maxDist} hops deep`, T.bfs],
    ["louvain", `${lv.count} communities · Q = ${f(lv.modularity, 3)}`, T.louvain],
    ["brandes", "betweenness → node size", T.brandes],
    ["tarjan", `${cuts} cut vertices · ${bridges.length} bridges`, T.tarjan],
  ];
  const top0 = 92;
  const gap = 40;
  out.push(
    `<line class="rail" x1="${x0 + 5}" y1="${top0}" x2="${x0 + 5}" y2="${top0 + gap * (steps.length - 1)}" pathLength="1" stroke="${theme.ink2}" stroke-width="1.2"/>`,
  );
  steps.forEach(([name, detail, at], k) => {
    const y = top0 + gap * k;
    out.push(
      `<circle cx="${x0 + 5}" cy="${y}" r="5" fill="${theme.surface}" stroke="${theme.ink2}" stroke-width="1.2"/>`,
      `<circle class="dot fx" cx="${x0 + 5}" cy="${y}" r="3" fill="${theme.ink}" style="animation-delay:${s(at)}"/>`,
      `<g class="step" style="animation-delay:${s(at)}"><text x="${x0 + 22}" y="${y + 5}" font-size="15" font-weight="600" fill="${theme.ink}">${name}</text><text x="${x0 + 104}" y="${y + 5}" font-size="14" fill="${theme.ink2}">${esc(detail)}</text></g>`,
    );
  });

  // Top brokers: betweenness as thin bars, coloured by community, values in ink.
  const ty = top0 + gap * (steps.length - 1) + 58;
  out.push(
    `<text x="${x0}" y="${ty}" font-size="13" fill="${theme.ink2}">top brokers</text>`,
    `<text x="${W - 32}" y="${ty}" font-size="13" fill="${theme.ink2}" text-anchor="end">betweenness</text>`,
  );
  const barX = x0 + 112;
  const barW = W - 32 - 56 - barX;
  top.forEach((v, rank) => {
    const y = ty + 30 + 30 * rank;
    const reach = [...new Set(Array.from(neighbours(v), (w) => comm[w]))]
      .filter((k) => k !== comm[v])
      .sort((a, b) => a - b);
    const span = reach.length ? `c${comm[v] + 1} ↔ c${reach[0] + 1}` : `c${comm[v] + 1}`;
    const at = T.brandes + 0.15 * rank;
    out.push(
      `<text x="${x0}" y="${y + 5}" font-size="14" font-weight="600" fill="${theme.ink}">${rank + 1}</text>`,
      `<text x="${x0 + 22}" y="${y + 5}" font-size="14" fill="${theme.ink2}">${span}</text>`,
      `<rect x="${barX}" y="${y - 3}" width="${barW}" height="6" rx="3" fill="${theme.hairline}" opacity=".5"/>`,
      `<rect class="bar" x="${barX}" y="${y - 3}" width="${f((barW * bc[v]) / bMax)}" height="6" rx="3" fill="${theme.series[comm[v]]}" style="animation-delay:${s(at)}"/>`,
      `<text class="step" x="${W - 32}" y="${y + 5}" font-size="14" fill="${theme.ink}" text-anchor="end" style="animation-delay:${s(at)}">${f(bc[v], 3)}</text>`,
    );
  });

  // Legend for the encodings that are not colour.
  const ly = ty + 30 * top.length + 50;
  out.push(
    `<g font-size="13" fill="${theme.ink2}">`,
    `<circle cx="${x0 + 6}" cy="${ly - 4}" r="3.5" fill="${theme.neutral}"/><circle cx="${x0 + 6}" cy="${ly - 4}" r="8" fill="none" stroke="${theme.ink}" stroke-width="1.3"/><text x="${x0 + 22}" y="${ly}">ring: cut vertex</text>`,
    `<line x1="${x0 + 176}" y1="${ly - 4}" x2="${x0 + 200}" y2="${ly - 4}" stroke="${theme.ink}" stroke-width="1.6" stroke-dasharray="3 3"/><text x="${x0 + 208}" y="${ly}">bridge</text>`,
    `<circle cx="${x0 + 6}" cy="${ly + 22}" r="3.6" fill="${theme.ink}"/><text x="${x0 + 22}" y="${ly + 26}">moving dot: a shortest path</text>`,
    `<text x="${x0}" y="${ly + 52}">size ∝ betweenness · hue: community</text>`,
    `</g>`,
    `<text x="${x0}" y="${H - 28}" font-size="12" fill="${theme.ink2}">synthetic network · stochastic block model, seed ${SEED}</text>`,
  );
  return out.join("\n");
}

// ---------------------------------------------------------------------------------------------

const dir = join(import.meta.dirname, "..", "docs", "assets");
mkdirSync(dir, { recursive: true });
for (const name of ["light", "dark"] as const) {
  const svg = render(THEMES[name]);
  writeFileSync(join(dir, `hero-${name}.svg`), svg);
  console.log(`docs/assets/hero-${name}.svg  ${(svg.length / 1024).toFixed(0)} KiB`);
}
console.log(
  `n=${g.n} m=${g.m} communities=${lv.count} Q=${lv.modularity.toFixed(4)} cut=${cutVertices.reduce((a, b) => a + b, 0)} bridges=${bridges.length} depth=${maxDist} packets=${packets.length}`,
);
console.log(`community sizes: ${Array.from({ length: lv.count }, (_, k) => sizeOf(k)).join(" ")}`);
