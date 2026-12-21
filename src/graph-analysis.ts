import { indexGraph, type GraphIndex, type GraphInput } from "./graph-index";
import { walk, type Direction } from "./reachability";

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

export function impact(input: GraphInput, start: string, direction: Direction) {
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
  return { direct, indirect, reachable, possible, fraction: possible ? reachable / possible : 0 };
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
