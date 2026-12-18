import Viva from 'vivagraphjs';
import type { ContextGraph, ContextNode, MapRelation } from '@overdot/core';

type Point = { x: number; y: number };
type Neighbor = { node: ContextNode; relation: MapRelation };

export function indexGraph(data: ContextGraph) {
  const graph = Viva.Graph.graph<ContextNode, MapRelation>();
  for (const node of data.nodes) graph.addNode(node.key, node);
  for (const edge of data.links) graph.addLink(edge.from, edge.to, edge.relation);
  return graph;
}

function diverse(items: Neighbor[]) {
  const counts = new Map<string, number>();
  return items.map(({ node }) => {
    const rank = counts.get(node.kind) ?? 0;
    counts.set(node.kind, rank + 1);
    return { node, rank };
  }).sort((a, b) => a.rank - b.rank);
}

export function neighborhood(data: ContextGraph, index: ReturnType<typeof indexGraph>, key: string, extended: boolean) {
  const center = index.getNode(key).data;
  const neighbors: Neighbor[] = [];
  index.forEachLinkedNode(key, ({ data: node }, link) => {
    neighbors.push({ node, relation: link.data });
  });
  const visible = new Map([[key, center]]);
  function include(items: Neighbor[]) {
    for (const { node } of diverse(items)) {
      if (visible.size === 9) break;
      visible.set(node.key, node);
    }
  }
  include(neighbors);
  const direct = new Set(visible.keys());
  if (extended && visible.size < 9) {
    const next: Neighbor[] = [];
    for (const id of direct) {
      if (id !== key) index.forEachLinkedNode(id, ({ data: node }, link) => {
        if (!direct.has(node.key)) next.push({ node, relation: link.data });
      });
    }
    include(next);
  }
  const local = Viva.Graph.graph<ContextNode, MapRelation>();
  for (const node of visible.values()) local.addNode(node.key, node);
  const paths = new Set<string>();
  const edges = data.links.filter(({ from, to, relation }) => {
    if (!visible.has(from) || !visible.has(to)) return false;
    const pair = JSON.stringify([from, to].sort());
    if (paths.has(pair)) return false;
    paths.add(pair);
    local.addLink(from, to, relation);
    return true;
  });
  const layout = Viva.Graph.Layout.forceDirected(local, { springLength: 64, gravity: -6 });
  const ring = [...visible.keys()].slice(1);
  layout.setNodePosition(key, 0, 0);
  layout.pinNode(local.getNode(key), true);
  ring.forEach((id, i) => {
    const angle = 2 * Math.PI * i / ring.length;
    layout.setNodePosition(id, 80 * Math.cos(angle), 80 * Math.sin(angle));
  });
  for (let i = 0; i < 80; i++) if (layout.step()) break;
  const angle = (id: string) => {
    const { x, y } = layout.getNodePosition(id);
    return Math.atan2(y, x);
  };
  ring.sort((a, b) => angle(a) - angle(b));
  layout.dispose();

  const points = new Map<string, Point>([[key, { x: 400, y: 232 }]]);
  ring.forEach((id, i) => {
    const theta = 2 * Math.PI * i / ring.length + (ring.length === 2 ? Math.PI : -Math.PI / 2);
    const x = Math.cos(theta), y = Math.sin(theta);
    points.set(id, {
      x: Math.round(400 + Math.sign(x) * 292 * Math.abs(x) ** 0.6),
      y: Math.round(232 + Math.sign(y) * 172 * Math.abs(y) ** 0.78),
    });
  });
  return { center, nodes: [...visible.values()], direct, neighbors, edges, points };
}
