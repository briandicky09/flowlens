import { indexGraph, type GraphIndex, type GraphInput } from "./graph-index";
import { walk, witness, type Direction } from "./reachability";

// Collect a weak component or the reverse pass of Kosaraju's algorithm.
function collect(graph: GraphIndex, start: string, seen: Set<string>, weak: boolean) {
  const group = [start];
  const directions: Direction[] = weak ? ["up", "down"] : ["up"];
  seen.add(start);
  for (let i = 0; i < group.length; i++) {
    for (const direction of directions) {
      for (const edge of graph.neighbors(group[i], direction)) {
        if ((!weak && !edge.directed) || seen.has(edge.to)) continue;
        seen.add(edge.to);
        group.push(edge.to);
      }
    }
  }
  return group.sort();
}

export function weakComponents(input: GraphInput): string[][] {
  const graph = indexGraph(input);
  const seen = new Set<string>();
  const groups: string[][] = [];
  for (const id of graph.ids) {
    if (!seen.has(id)) groups.push(collect(graph, id, seen, true));
  }
  return groups;
}

/** Iterative DFS avoids overflowing the JS stack on long chains. */
export function cyclicGroups(input: GraphInput): string[][] {
  const graph = indexGraph(input);
  const seen = new Set<string>();
  const order: string[] = [];
  for (const start of graph.ids) {
    if (seen.has(start)) continue;
    const stack = [{ id: start, next: 0 }];
    seen.add(start);
    while (stack.length) {
      const frame = stack[stack.length - 1];
      const edge = graph.neighbors(frame.id, "down")[frame.next++];
      if (!edge) {
        order.push(frame.id);
        stack.pop();
      } else if (edge.directed && !seen.has(edge.to)) {
        seen.add(edge.to);
        stack.push({ id: edge.to, next: 0 });
      }
    }
  }
  seen.clear();
  const groups: string[][] = [];
  for (const id of order.reverse()) {
    if (seen.has(id)) continue;
    const group = collect(graph, id, seen, false);
    if (group.length > 1 || graph.neighbors(id, "down").some(e => e.directed && e.to === id)) {
      groups.push(group);
    }
  }
  return groups.sort((a, b) => a[0] < b[0] ? -1 : 1);
}

export function graphInsights(input: GraphInput) {
  const graph = indexGraph(input);
  return {
    nodeCount: graph.ids.length,
    edgeCount: graph.edgeCount,
    isolated: graph.ids.filter(id => !graph.neighbors(id, "up").length && !graph.neighbors(id, "down").length),
    components: weakComponents(graph),
    cyclicGroups: cyclicGroups(graph),
  };
}

export function impactAnalysis(input: GraphInput, start: string, direction: Direction) {
  const graph = indexGraph(input);
  const tree = walk(graph, start, direction);
  if (!tree) return null;
  const direct: string[] = [];
  const indirect: string[] = [];
  for (const [id, distance] of tree.distances) {
    if (distance === 1) direct.push(id);
    else if (distance > 1) indirect.push(id);
  }
  const reachable = direct.length + indirect.length;
  const possible = graph.ids.length - 1;
  const summary = { direct, indirect, reachable, possible, fraction: possible ? reachable / possible : 0 };
  // Keep one BFS tree per direction and reconstruct only the requested path.
  return { summary, routeTo(destination: string) {
    const nodeIds = witness(tree.parents, destination, direction);
    if (!nodeIds.length) return null;
    const children = direction === "up" ? nodeIds.slice(0, -1) : nodeIds.slice(1);
    return { nodeIds, edgeIds: children.map(id => tree.via.get(id)!) };
  } };
}

export function impact(input: GraphInput, start: string, direction: Direction) {
  return impactAnalysis(input, start, direction)?.summary ?? null;
}

/** One directed witness per cyclic SCC. Never traverse undirected shortcuts. */
export function cycleExamples(input: GraphInput) {
  const graph = indexGraph(input);
  return cyclicGroups(graph).map(members => {
    const allowed = new Set(members);
    const start = members[0];
    const queue = [start];
    const via = new Map<string, { from: string; edgeId: string }>();
    for (let i = 0; i < queue.length; i++) {
      const from = queue[i];
      for (const edge of graph.neighbors(from, "down")) {
        if (!edge.directed || !allowed.has(edge.to) || via.has(edge.to)) continue;
        if (edge.to === start) {
          // Prefer a multi-node example when this SCC contains other nodes.
          if (from === start && members.length > 1) continue;
          const nodeIds = [start, from];
          const edgeIds = [edge.id];
          let current = from;
          while (current !== start) {
            const step = via.get(current)!;
            nodeIds.push(step.from);
            edgeIds.push(step.edgeId);
            current = step.from;
          }
          return { members, nodeIds: nodeIds.reverse(), edgeIds: edgeIds.reverse() };
        }
        via.set(edge.to, { from, edgeId: edge.id });
        queue.push(edge.to);
      }
    }
    throw new Error("Cyclic component missing a directed return path");
  });
}

/** Count edge ends. An undirected edge appears in both adjacency lists. */
export function degreeRanking(input: GraphInput) {
  const graph = indexGraph(input);
  return graph.ids.map(id => {
    const incoming = graph.neighbors(id, "up").filter(e => e.directed).length;
    let outgoing = 0, undirected = 0;
    for (const edge of graph.neighbors(id, "down")) {
      if (edge.directed) outgoing++;
      else undirected += edge.to === id ? 2 : 1;
    }
    return { id, incoming, outgoing, undirected, degree: incoming + outgoing + undirected };
  }).sort((a, b) => b.degree - a.degree || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Kahn traversal with longest distances from any source, in hops. */
export function longestDagPath(input: GraphInput) {
  const graph = indexGraph(input);
  if (!graph.ids.length) return { status: "empty" } as const;
  const queue: string[] = [];
  const pending = new Map<string, number>();
  const distance = new Map<string, number>();
  const parent = new Map<string, { id: string; edge: string }>();
  for (const id of graph.ids) {
    const incoming = graph.neighbors(id, "up");
    if (incoming.some(e => !e.directed)) return { status: "undirected" } as const;
    pending.set(id, incoming.length);
    if (!incoming.length) queue.push(id);
    distance.set(id, 0);
  }
  let end = graph.ids[0];
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    const hops = distance.get(id)!;
    if (hops > distance.get(end)!) end = id;
    for (const edge of graph.neighbors(id, "down")) {
      if (hops + 1 > distance.get(edge.to)!) {
        distance.set(edge.to, hops + 1);
        parent.set(edge.to, { id, edge: edge.id });
      }
      const remaining = pending.get(edge.to)! - 1;
      pending.set(edge.to, remaining);
      if (!remaining) queue.push(edge.to);
    }
  }
  if (queue.length !== graph.ids.length) return { status: "cyclic" } as const;
  const nodeIds = [end], edgeIds: string[] = [];
  while (parent.has(end)) {
    const step = parent.get(end)!;
    edgeIds.push(step.edge);
    end = step.id;
    nodeIds.push(end);
  }
  return { status: "found", nodeIds: nodeIds.reverse(), edgeIds: edgeIds.reverse(), hops: edgeIds.length } as const;
}
