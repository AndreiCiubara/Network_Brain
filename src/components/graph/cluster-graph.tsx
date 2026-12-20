"use client";

import * as React from "react";
import ForceGraph2D, { type ForceGraphMethods, type LinkObject, type NodeObject } from "react-force-graph-2d";
import { connectAction, dismissIntroAction } from "@/app/actions";
import { useApp } from "@/components/shell/app-provider";
import { Input } from "@/components/ui/input";
import { CIRCLE_PALETTE, NO_CIRCLE_COLOR } from "@/core/constants";
import { betweenness, buildAdjacency, clusters, findBridges, introSuggestions } from "@/core/graph";
import { cn, searchPeople, tierLabel } from "@/lib/utils";
import type { Relationship } from "@/server/db/schema";
import type { PersonSummary } from "@/server/repositories/people";

interface GNode {
  id: number;
  person: PersonSummary;
}
interface GLink {
  source: number;
  target: number;
  strength: number;
}
type N = NodeObject<GNode>;
type L = LinkObject<GNode, GLink>;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function ClusterGraph({ edges, dismissed }: { edges: Relationship[]; dismissed: string[] }) {
  const { people, peopleById, openPerson } = useApp();
  const fgRef = React.useRef<ForceGraphMethods<N, L> | undefined>(undefined);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const [colorBy, setColorBy] = React.useState<"circle" | "cluster">("circle");
  const [showIsolated, setShowIsolated] = React.useState(false);
  const [showBridges, setShowBridges] = React.useState(true);
  const [hoverId, setHoverId] = React.useState<number | null>(null);
  const [tab, setTab] = React.useState<"bridges" | "intros">("bridges");
  const [search, setSearch] = React.useState("");

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width, height: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const analysis = React.useMemo(() => {
    const adj = buildAdjacency(
      people.map((p) => p.id),
      edges.map((e) => ({ a: e.personAId, b: e.personBId, strength: e.strength })),
    );
    const bc = betweenness(adj);
    const maxBc = Math.max(0, ...bc.values());
    return {
      adj,
      bc,
      maxBc,
      cluster: clusters(adj),
      bridges: findBridges(adj).slice(0, 15),
      intros: introSuggestions(people, adj, new Set(dismissed), 20),
    };
  }, [people, edges, dismissed]);
  const bridgeIds = React.useMemo(() => new Set(analysis.bridges.map((b) => b.id)), [analysis.bridges]);

  // Keep positions across data refreshes so the layout doesn't jump after every edit.
  const positions = React.useRef(new Map<number, { x: number; y: number }>());
  const graphData = React.useMemo(() => {
    const visible = people.filter((p) => showIsolated || analysis.adj.get(p.id)!.size > 0);
    const nodes: N[] = visible.map((p) => ({ id: p.id, person: p, ...positions.current.get(p.id) }));
    const links: L[] = edges.map((e) => ({ source: e.personAId, target: e.personBId, strength: e.strength }));
    return { nodes, links };
  }, [people, edges, showIsolated, analysis.adj]);

  const configured = React.useRef(false);
  React.useEffect(() => {
    const fg = fgRef.current;
    if (!fg || configured.current || !size.width) return;
    configured.current = true;
    (fg.d3Force("charge") as unknown as { strength: (n: number) => void } | undefined)?.strength(-70);
    (fg.d3Force("link") as unknown as { distance: (fn: (l: L) => number) => void } | undefined)?.distance(
      (l) => 70 - 15 * (l.strength ?? 1),
    );
  }, [size.width]);

  const fitted = React.useRef(false);
  const neighbours = hoverId != null ? analysis.adj.get(hoverId) : undefined;

  const color = (p: PersonSummary) => {
    if (colorBy === "cluster") {
      const c = analysis.cluster.get(p.id);
      return c == null ? NO_CIRCLE_COLOR : CIRCLE_PALETTE[c % CIRCLE_PALETTE.length];
    }
    return p.circles[0]?.color ?? NO_CIRCLE_COLOR;
  };
  const radius = (id: number) => 4 + (analysis.maxBc ? 10 * (analysis.bc.get(id)! / analysis.maxBc) : 0);

  const focus = (id: number) => {
    const node = graphData.nodes.find((n) => n.id === id);
    if (node?.x != null && node.y != null) {
      fgRef.current?.centerAt(node.x, node.y, 600);
      fgRef.current?.zoom(2.5, 600);
    }
    setHoverId(id);
  };

  const isolatedCount = people.filter((p) => analysis.adj.get(p.id)!.size === 0).length;
  const clusterCount = new Set(analysis.cluster.values()).size;

  return (
    <div className="flex h-full">
      <div ref={containerRef} className="relative min-w-0 flex-1 overflow-hidden">
        {edges.length === 0 ? (
          <EmptyState />
        ) : (
          size.width > 0 && (
            <ForceGraph2D<GNode, GLink>
              ref={fgRef}
              width={size.width}
              height={size.height}
              graphData={graphData}
              backgroundColor="rgba(0,0,0,0)"
              cooldownTicks={150}
              onEngineStop={() => {
                for (const n of graphData.nodes)
                  if (n.x != null && n.y != null) positions.current.set(n.id, { x: n.x, y: n.y });
                if (!fitted.current) {
                  fitted.current = true;
                  fgRef.current?.zoomToFit(400, 40);
                }
              }}
              nodeLabel={(n) =>
                `<b>${escapeHtml(n.person.displayName)}</b><br/>${tierLabel(n.person.tier)} · ${analysis.adj.get(n.id)!.size} connections`
              }
              onNodeHover={(n) => setHoverId(n ? n.id : null)}
              onNodeClick={(n) => openPerson(n.id)}
              linkColor={(l) => {
                const s = typeof l.source === "object" ? (l.source as N).id : l.source;
                const t = typeof l.target === "object" ? (l.target as N).id : l.target;
                const lit = hoverId != null && (s === hoverId || t === hoverId);
                return lit
                  ? "rgba(124,156,255,0.8)"
                  : hoverId != null
                    ? "rgba(255,255,255,0.04)"
                    : "rgba(255,255,255,0.14)";
              }}
              linkWidth={(l) => 0.5 + (l.strength ?? 1) * 0.6}
              nodeCanvasObject={(n, ctx, scale) => {
                const x = n.x ?? 0;
                const y = n.y ?? 0;
                const r = radius(n.id);
                const dimmed = hoverId != null && n.id !== hoverId && !neighbours?.has(n.id);
                const isBridge = showBridges && bridgeIds.has(n.id);
                ctx.globalAlpha = dimmed ? 0.15 : 1;
                ctx.beginPath();
                ctx.arc(x, y, r, 0, 2 * Math.PI);
                ctx.fillStyle = color(n.person);
                ctx.fill();
                if (isBridge) {
                  ctx.lineWidth = 2 / scale;
                  ctx.strokeStyle = "#fbbf24";
                  ctx.beginPath();
                  ctx.arc(x, y, r + 3 / scale + 1, 0, 2 * Math.PI);
                  ctx.stroke();
                }
                if (isBridge || n.id === hoverId || neighbours?.has(n.id) || scale > 1.8) {
                  const fs = 11 / Math.max(scale, 0.8);
                  ctx.font = `${isBridge ? "600 " : ""}${fs}px ui-sans-serif, system-ui`;
                  ctx.fillStyle = "#ececf1";
                  ctx.textAlign = "center";
                  ctx.fillText(n.person.displayName, x, y + r + fs + 1);
                }
                ctx.globalAlpha = 1;
              }}
              nodePointerAreaPaint={(n, c, ctx) => {
                ctx.beginPath();
                ctx.arc(n.x ?? 0, n.y ?? 0, radius(n.id) + 2, 0, 2 * Math.PI);
                ctx.fillStyle = c;
                ctx.fill();
              }}
            />
          )
        )}

        {edges.length > 0 && (
          <div className="absolute left-4 top-4 space-y-2 rounded-lg border border-border bg-surface/85 p-3 text-xs backdrop-blur">
            <div className="flex gap-1">
              {(["circle", "cluster"] as const).map((c) => (
                <button
                  type="button"
                  key={c}
                  onClick={() => setColorBy(c)}
                  className={cn(
                    "rounded px-2 py-0.5",
                    colorBy === c ? "bg-accent/20 text-accent" : "text-muted hover:text-foreground",
                  )}
                >
                  Colour by {c}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={showBridges} onChange={(e) => setShowBridges(e.target.checked)} />
              Highlight bridges
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={showIsolated} onChange={(e) => setShowIsolated(e.target.checked)} />
              Show unconnected people ({isolatedCount})
            </label>
            <div className="text-muted">
              {edges.length} links · {clusterCount} cluster{clusterCount === 1 ? "" : "s"} · size = betweenness
            </div>
          </div>
        )}
      </div>

      <aside className="hidden w-80 shrink-0 flex-col border-l border-border md:flex">
        <div className="flex border-b border-border text-sm">
          {(["bridges", "intros"] as const).map((t) => (
            <button
              type="button"
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "flex-1 py-2.5",
                tab === t ? "border-b-2 border-accent text-foreground" : "text-muted hover:text-foreground",
              )}
            >
              {t === "bridges" ? `Bridges (${analysis.bridges.length})` : `Intros (${analysis.intros.length})`}
            </button>
          ))}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-3">
          {tab === "bridges" ? (
            <BridgeList
              bridges={analysis.bridges}
              peopleById={peopleById}
              onFocus={focus}
              search={search}
              setSearch={setSearch}
            />
          ) : (
            <IntroList intros={analysis.intros} peopleById={peopleById} />
          )}
        </div>
      </aside>
    </div>
  );
}

function BridgeList({
  bridges,
  peopleById,
  onFocus,
  search,
  setSearch,
}: {
  bridges: ReturnType<typeof findBridges>;
  peopleById: Map<number, PersonSummary>;
  onFocus: (id: number) => void;
  search: string;
  setSearch: (s: string) => void;
}) {
  const { openPerson, people } = useApp();
  const found = searchPeople(people, search, 6);
  return (
    <div className="space-y-3">
      <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find someone in the graph…" />
      {found.map((p) => (
        <button
          type="button"
          key={p.id}
          onClick={() => onFocus(p.id)}
          className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-2"
        >
          {p.displayName}
        </button>
      ))}
      <p className="text-xs text-muted">
        People who connect otherwise separate groups. Invite them out: they widen your reach.
      </p>
      {bridges.length === 0 && <p className="text-sm text-muted">No bridges yet. Add more links between people.</p>}
      {bridges.map((b) => {
        const p = peopleById.get(b.id);
        if (!p) return null;
        return (
          <div key={b.id} className="rounded-md px-2 py-1.5 hover:bg-surface-2">
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => onFocus(b.id)} className="truncate text-sm hover:text-accent">
                {p.displayName}
              </button>
              {b.cutVertex && (
                <span
                  className="rounded bg-amber-400/15 px-1.5 text-[10px] text-amber-400"
                  title="Removing them splits a group apart"
                >
                  only link
                </span>
              )}
              <span className="ml-auto text-xs tabular-nums text-muted">{Math.round(b.betweenness * 100)}%</span>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted">
              {b.clustersLinked >= 2 ? `links ${b.clustersLinked} clusters` : "holds a group together"}
              <button type="button" onClick={() => openPerson(b.id)} className="ml-auto hover:text-foreground">
                open
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function IntroList({
  intros,
  peopleById,
}: {
  intros: ReturnType<typeof introSuggestions>;
  peopleById: Map<number, PersonSummary>;
}) {
  const { openPerson } = useApp();
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">
        People who share interests or circles but aren't linked. Introduce them, or mark that they already know each
        other.
      </p>
      {intros.length === 0 && (
        <p className="text-sm text-muted">No suggestions. Add interests and circles in people's panels to get some.</p>
      )}
      {intros.map((s) => {
        const a = peopleById.get(s.a);
        const b = peopleById.get(s.b);
        if (!a || !b) return null;
        return (
          <div key={`${s.a}-${s.b}`} className="rounded-md border border-border p-2.5">
            <div className="text-sm">
              <button type="button" onClick={() => openPerson(a.id)} className="hover:text-accent">
                {a.displayName}
              </button>
              <span className="text-muted"> & </span>
              <button type="button" onClick={() => openPerson(b.id)} className="hover:text-accent">
                {b.displayName}
              </button>
              <span className="text-muted"> should meet</span>
            </div>
            <ul className="mt-1 space-y-0.5 text-xs text-muted">
              {s.reasons.map((r) => (
                <li key={r}>· {r}</li>
              ))}
            </ul>
            <div className="mt-2 flex gap-3 text-xs">
              <button
                type="button"
                onClick={() => connectAction(a.id, [b.id])}
                className="text-muted hover:text-foreground"
              >
                They already know each other
              </button>
              <button
                type="button"
                onClick={() => dismissIntroAction(a.id, b.id)}
                className="ml-auto text-muted hover:text-red-400"
              >
                Dismiss
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex h-full items-center justify-center p-6">
      <div className="max-w-md space-y-2 text-center text-sm text-muted">
        <div className="text-base font-medium text-foreground">No links between people yet</div>
        <p>
          Open someone's panel and use <span className="text-foreground">Knows…</span> (or “+ knows everyone in a
          circle”), or select a group in <span className="text-foreground">People</span> and click{" "}
          <span className="text-foreground">They all know each other</span>.
        </p>
        <p>Intro suggestions on the right already work from shared circles and interests.</p>
      </div>
    </div>
  );
}
