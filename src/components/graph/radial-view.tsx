"use client";

import * as React from "react";
import ForceGraph2D, { type ForceGraphMethods, type NodeObject } from "react-force-graph-2d";
import { useApp } from "@/components/shell/app-provider";
import type { Tier } from "@/core/constants";
import { NO_CIRCLE_COLOR } from "@/core/constants";
import { nearestRing, RINGS, radialPositions } from "@/core/layout/radial";
import { nodeOpacity } from "@/core/scoring";
import { formatLastContact, tierLabel } from "@/lib/utils";
import type { PersonSummary } from "@/server/repositories/people";

interface GraphNode {
  id: number | "me";
  person?: PersonSummary;
  homeX: number;
  homeY: number;
}

type N = NodeObject<GraphNode>;

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function nodeRadius(p: PersonSummary) {
  return 4 + 8 * (p.score / 100);
}

export function RadialView() {
  const { people, openPerson, requestTierChange } = useApp();
  const fgRef = React.useRef<ForceGraphMethods<N> | undefined>(undefined);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const [size, setSize] = React.useState({ width: 0, height: 0 });
  const [hoverId, setHoverId] = React.useState<number | null>(null);
  const dropRing = React.useRef<Tier | null | undefined>(undefined);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ width: e.contentRect.width, height: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const graphData = React.useMemo(() => {
    const pos = radialPositions(
      people.map((p) => ({ id: p.id, tier: p.tier, name: p.displayName, groupKey: p.circles[0]?.name ?? "~" })),
    );
    const nodes: N[] = [{ id: "me", homeX: 0, homeY: 0, fx: 0, fy: 0, x: 0, y: 0 }];
    for (const p of people) {
      const { x, y } = pos.get(p.id)!;
      nodes.push({ id: p.id, person: p, homeX: x, homeY: y, fx: x, fy: y, x, y });
    }
    return { nodes, links: [] };
  }, [people]);

  // Every node is pinned, so turn the simulation forces off entirely.
  const configureForces = React.useCallback(() => {
    const fg = fgRef.current;
    if (!fg) return;
    fg.d3Force("charge", null);
    fg.d3Force("link", null);
    fg.d3Force("center", null);
  }, []);

  const fitted = React.useRef(false);
  React.useEffect(() => {
    if (!size.width || !fgRef.current) return;
    configureForces();
    const k = Math.min(size.width, size.height) / (2 * (RINGS[RINGS.length - 1].radius + 40));
    fgRef.current.centerAt(0, 0, fitted.current ? 300 : 0);
    fgRef.current.zoom(k, fitted.current ? 300 : 0);
    fitted.current = true;
  }, [size, configureForces]);

  const snapHome = (node: N) => {
    node.fx = node.x = node.homeX;
    node.fy = node.y = node.homeY;
  };

  const counts = React.useMemo(() => {
    const c = new Map<Tier | null, number>();
    for (const p of people) c.set(p.tier, (c.get(p.tier) ?? 0) + 1);
    return c;
  }, [people]);

  const legend = React.useMemo(() => {
    const m = new Map<string, { color: string; n: number }>();
    for (const p of people) {
      const c = p.circles[0];
      const key = c?.name ?? "No circle";
      const entry = m.get(key) ?? { color: c?.color ?? NO_CIRCLE_COLOR, n: 0 };
      entry.n++;
      m.set(key, entry);
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n);
  }, [people]);

  return (
    <div ref={containerRef} className="relative h-full w-full overflow-hidden">
      {size.width > 0 && (
        <ForceGraph2D<GraphNode>
          ref={fgRef}
          width={size.width}
          height={size.height}
          graphData={graphData}
          nodeId="id"
          backgroundColor="rgba(0,0,0,0)"
          cooldownTicks={0}
          enableNodeDrag
          nodeRelSize={1}
          nodeVal={(n) => (n.person ? nodeRadius(n.person) ** 2 : 100)}
          nodeLabel={(n) =>
            n.person
              ? `<b>${escapeHtml(n.person.displayName)}</b><br/>Last contact: ${formatLastContact(n.person.lastContact)}`
              : "Me"
          }
          onNodeHover={(n) => setHoverId(n?.person ? n.person.id : null)}
          onNodeClick={(n) => n.person && openPerson(n.person.id)}
          onNodeDrag={(n) => {
            if (!n.person) return snapHome(n);
            dropRing.current = nearestRing(n.x ?? 0, n.y ?? 0).tier;
          }}
          onNodeDragEnd={async (n) => {
            const target = dropRing.current;
            dropRing.current = undefined;
            if (!n.person) return snapHome(n);
            const changed =
              target !== undefined && target !== n.person.tier && (await requestTierChange(n.person.id, target));
            // On success the refreshed people list re-lays out the graph; otherwise go back home.
            if (!changed) snapHome(n);
          }}
          onRenderFramePre={(ctx, scale) => {
            for (const ring of RINGS) {
              const active = dropRing.current !== undefined && dropRing.current === ring.tier;
              ctx.beginPath();
              ctx.arc(0, 0, ring.radius, 0, 2 * Math.PI);
              ctx.setLineDash(ring.tier == null ? [4 / scale, 6 / scale] : []);
              ctx.strokeStyle = active
                ? "rgba(124,156,255,0.8)"
                : ring.tier == null
                  ? "rgba(255,255,255,0.1)"
                  : "rgba(255,255,255,0.16)";
              ctx.lineWidth = (active ? 2.5 : 1) / scale;
              ctx.stroke();
              ctx.setLineDash([]);
              ctx.font = `${11 / scale}px ui-sans-serif, system-ui`;
              ctx.fillStyle = active ? "rgba(124,156,255,0.9)" : "rgba(255,255,255,0.45)";
              ctx.textAlign = "center";
              ctx.fillText(`${tierLabel(ring.tier)} (${counts.get(ring.tier) ?? 0})`, 0, -ring.radius - 6 / scale);
            }
          }}
          nodeCanvasObject={(n, ctx, scale) => {
            const x = n.x ?? 0;
            const y = n.y ?? 0;
            if (!n.person) {
              ctx.beginPath();
              ctx.arc(x, y, 10, 0, 2 * Math.PI);
              ctx.fillStyle = "#ececf1";
              ctx.fill();
              ctx.font = `bold ${10}px ui-sans-serif, system-ui`;
              ctx.fillStyle = "#0a0a0c";
              ctx.textAlign = "center";
              ctx.textBaseline = "middle";
              ctx.fillText("Me", x, y);
              ctx.textBaseline = "alphabetic";
              return;
            }
            const p = n.person;
            const r = nodeRadius(p);
            const hovered = hoverId === p.id;
            const untriaged = p.tier == null;
            ctx.globalAlpha = hovered ? 1 : nodeOpacity(p.score) * (untriaged ? 0.75 : 1);
            ctx.beginPath();
            ctx.arc(x, y, r, 0, 2 * Math.PI);
            ctx.fillStyle = p.circles[0]?.color ?? NO_CIRCLE_COLOR;
            ctx.fill();
            if (p.status !== "healthy") {
              ctx.lineWidth = 1.5 / scale;
              ctx.strokeStyle = p.status === "at_risk" ? "#f87171" : "#fbbf24";
              ctx.stroke();
            }
            if (hovered || scale > 1.6) {
              ctx.font = `${10 / Math.max(scale, 1)}px ui-sans-serif, system-ui`;
              ctx.fillStyle = "#ececf1";
              ctx.textAlign = "center";
              ctx.fillText(p.displayName, x, y + r + 9 / Math.max(scale, 1));
            }
            ctx.globalAlpha = 1;
          }}
          nodePointerAreaPaint={(n, color, ctx) => {
            ctx.beginPath();
            ctx.arc(n.x ?? 0, n.y ?? 0, n.person ? nodeRadius(n.person) + 2 : 10, 0, 2 * Math.PI);
            ctx.fillStyle = color;
            ctx.fill();
          }}
        />
      )}

      <div className="pointer-events-none absolute left-4 top-4 space-y-1 rounded-lg border border-border bg-surface/80 p-3 text-xs backdrop-blur">
        <div className="mb-1 font-medium text-muted">Primary circle</div>
        {legend.map(([name, { color, n }]) => (
          <div key={name} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
            <span>{name}</span>
            <span className="ml-auto pl-3 text-muted">{n}</span>
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute bottom-4 left-4 text-xs text-muted">
        Size = strength · opacity = decay · ring outline: <span className="text-amber-400">overdue</span> /{" "}
        <span className="text-red-400">at risk</span> · drag a node to another ring to change tier
      </div>
    </div>
  );
}
