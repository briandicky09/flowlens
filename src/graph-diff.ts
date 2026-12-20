import type { DiffEntry, GraphDiff, GraphDocument, GraphEdge, GraphNode } from "./graph-model";
import type { ParseWarning } from "./parser-types";

export interface ComparisonWarnings {
  left?: readonly ParseWarning[];
  right?: readonly ParseWarning[];
}

export interface AmbiguousEdges {
  source: string;
  target: string;
  directed: boolean;
  leftIds: string[];
  rightIds: string[];
}

export type ComparisonResult = { warnings: ComparisonWarnings } & (
  | { ok: false; reason: "schema" | "diagram-kind" | "identity-strategy" }
  | { ok: true; diff: GraphDiff; ambiguities: AmbiguousEdges[] }
);

function byId(a: { id: string }, b: { id: string }): number {
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function paired<T extends GraphNode | GraphEdge>(
  left: T, right: T, fields: (keyof T & string)[],
): DiffEntry<T> {
  const changedFields = fields.filter(key => left[key] !== right[key]);
  return changedFields.length
    ? { id: right.id, status: "modified", left, right, changedFields }
    : { id: right.id, status: "unchanged", left, right };
}

function compareNodes(left: GraphNode[], right: GraphNode[]): DiffEntry<GraphNode>[] {
  const before = new Map(left.map(node => [node.id, node]));
  const after = new Map(right.map(node => [node.id, node]));
  const ids = new Set([...before.keys(), ...after.keys()]);
  return [...ids].sort().map((id): DiffEntry<GraphNode> => {
    const a = before.get(id);
    const b = after.get(id);
    if (!a) return { id, status: "added", right: b };
    if (!b) return { id, status: "removed", left: a };
    return paired(a, b, ["label", "kind", "parent"]);
  });
}

function endpoints(edge: GraphEdge): [string, string] {
  return !edge.directed && edge.target < edge.source
    ? [edge.target, edge.source] : [edge.source, edge.target];
}

function groupEdges(
  edges: GraphEdge[],
  keyOf: (edge: GraphEdge) => string,
): Map<string, GraphEdge[]> {
  const groups = new Map<string, GraphEdge[]>();
  for (const edge of edges) {
    const key = keyOf(edge);
    const group = groups.get(key);
    if (group) group.push(edge);
    else groups.set(key, [edge]);
  }
  return groups;
}

function signature(edge: GraphEdge): string {
  return JSON.stringify([edge.kind, edge.label]);
}

// Consume one matching occurrence at a time. Ordinals are local to each input.
function compareGroup(
  before: GraphEdge[], after: GraphEdge[], entries: DiffEntry<GraphEdge>[],
  ambiguities: AmbiguousEdges[],
) {
  const available = groupEdges(before, signature);
  const right: GraphEdge[] = [];
  for (const edge of after) {
    const match = available.get(signature(edge))?.pop();
    if (match) entries.push(paired(match, edge, ["kind", "label"]));
    else right.push(edge);
  }
  const left = [...available.values()].flat().sort(byId);
  if (left.length === 1 && right.length === 1) {
    entries.push(paired(left[0], right[0], ["kind", "label"]));
    return;
  }
  if (left.length && right.length) {
    const [source, target] = endpoints(left[0]);
    ambiguities.push({
      source, target, directed: left[0].directed,
      leftIds: left.map(e => e.id), rightIds: right.map(e => e.id),
    });
  }
  // Ambiguous changes remain separate removals/additions, never guessed edits.
  for (const edge of left) entries.push({ id: edge.id, status: "removed", left: edge });
  for (const edge of right) entries.push({ id: edge.id, status: "added", right: edge });
}

function isFlow(doc: GraphDocument) {
  return doc.meta.diagramKind === "flow"
    || (doc.schemaVersion === "1.0" && doc.meta.diagramKind === undefined);
}

/** Pure structural comparison. Input objects are referenced, never rewritten. */
export function compareGraphs(
  left: GraphDocument, right: GraphDocument, warnings: ComparisonWarnings = {},
): ComparisonResult {
  if (![left, right].every(doc => /^1\.\d+$/.test(doc.schemaVersion))) {
    return { ok: false, reason: "schema", warnings };
  }
  if (!isFlow(left) || !isFlow(right)) return { ok: false, reason: "diagram-kind", warnings };
  if (left.meta.identityStrategy !== right.meta.identityStrategy) {
    return { ok: false, reason: "identity-strategy", warnings };
  }

  // Reverse the left ordering so pop() pairs the lowest matching ID first.
  const endpointKey = (edge: GraphEdge) => JSON.stringify([...endpoints(edge), edge.directed]);
  const before = groupEdges([...left.edges].sort(byId).reverse(), endpointKey);
  const after = groupEdges([...right.edges].sort(byId), endpointKey);
  const edges: DiffEntry<GraphEdge>[] = [];
  const ambiguities: AmbiguousEdges[] = [];
  const keys = new Set([...before.keys(), ...after.keys()]);
  for (const key of [...keys].sort()) {
    compareGroup(before.get(key) ?? [], after.get(key) ?? [], edges, ambiguities);
  }
  // A removed ordinal can be reused on the right. Reserve right-side IDs first.
  const used = new Set(right.edges.map(edge => edge.id));
  for (const entry of edges) {
    if (entry.status !== "removed") continue;
    while (used.has(entry.id)) entry.id = "removed:" + entry.id;
    used.add(entry.id);
  }
  return {
    ok: true, warnings, ambiguities,
    diff: {
      schemaVersion: "1.1", leftMeta: left.meta, rightMeta: right.meta,
      nodes: compareNodes(left.nodes, right.nodes), edges: edges.sort(byId),
    },
  };
}
