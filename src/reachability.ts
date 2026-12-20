import type { GraphDocument } from "./graph-model";

export type Direction = "up" | "down";
export type PathTree = Map<string, string>;

function walk(doc: GraphDocument, start: string, direction: Direction, edgeIds?: Set<string>): PathTree | null {
  const nodes = new Set(doc.nodes.filter(n => n.kind !== "container").map(n => n.id));
  if (!nodes.has(start)) return null;
  const neighbors = new Map<string, Set<string>>();
  function add(from: string, to: string) {
    if (!neighbors.has(from)) neighbors.set(from, new Set());
    neighbors.get(from)!.add(to);
  }
  for (const { source, target, directed } of doc.edges) {
    if (!nodes.has(source) || !nodes.has(target)) continue;
    if (!directed || direction === "down") add(source, target);
    if (!directed || direction === "up") add(target, source);
  }
  const parents: PathTree = new Map();
  const queue = [start];
  for (let i = 0; i < queue.length; i++) {
    const current = queue[i];
    for (const next of [...(neighbors.get(current) ?? [])].sort()) {
      if (next === start || parents.has(next)) continue;
      parents.set(next, current);
      queue.push(next);
    }
  }
  // Include every traversed edge, including parallel edges and back edges.
  // A BFS parent tree alone would only highlight one path per destination.
  if (edgeIds) {
    const reached = (id: string) => id === start || parents.has(id);
    for (const edge of doc.edges) {
      if (reached(edge.source) && reached(edge.target)) edgeIds.add(edge.id);
    }
  }
  return parents;
}

export function traverse(doc: GraphDocument, start: string, direction: Direction): PathTree | null {
  return walk(doc, start, direction);
}

export function traceFlow(doc: GraphDocument, start: string, mode: Direction | "both") {
  const nodeIds = new Set<string>();
  const edgeIds = new Set<string>();
  // Keep directional closures separate so a cross-edge between them stays dim.
  const directions: Direction[] = mode === "both" ? ["up", "down"] : [mode];
  for (const direction of directions) {
    const tree = walk(doc, start, direction, edgeIds);
    if (!tree) return null;
    nodeIds.add(start);
    for (const id of tree.keys()) nodeIds.add(id);
  }
  return { nodeIds, edgeIds };
}

// Always display paths in arrow order, including upstream queries.
export function witness(tree: PathTree, destination: string, direction: Direction): string[] {
  if (!tree.has(destination)) return [];
  const path = [destination];
  while (tree.has(destination)) {
    destination = tree.get(destination)!;
    path.push(destination);
  }
  return direction === "up" ? path : path.reverse();
}

export function pathChanges(before: GraphDocument, after: GraphDocument, start: string, direction: Direction) {
  const left = traverse(before, start, direction);
  const right = traverse(after, start, direction);
  const changes: { status: "new" | "lost" | "before" | "after"; destination: string; tree: PathTree }[] = [];
  for (const destination of right?.keys() ?? []) {
    if (!left?.has(destination)) changes.push({ status: left ? "new" : "after", destination, tree: right! });
  }
  for (const destination of left?.keys() ?? []) {
    if (!right?.has(destination)) changes.push({ status: right ? "lost" : "before", destination, tree: left! });
  }
  return { left, right, changes };
}
