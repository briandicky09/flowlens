import type { GraphDocument } from "./graph-model";

export interface GraphIssue {
  code: "empty-id" | "duplicate-id" | "missing-parent" | "parent-cycle" | "missing-source" | "missing-target";
  id: string;
  reference?: string;
}

/** Check structural invariants of a typed IGM document. Raw JSON needs schema validation first. */
export function validateGraph(doc: GraphDocument): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const ids = new Set<string>();
  const parents = new Map<string, string | undefined>();
  function register(id: string) {
    if (!id.trim()) issues.push({ code: "empty-id", id });
    if (ids.has(id)) issues.push({ code: "duplicate-id", id });
    ids.add(id);
  }
  for (const node of doc.nodes) {
    register(node.id);
    parents.set(node.id, node.parent);
  }
  for (const { id, parent } of doc.nodes) {
    if (parent !== undefined && !parents.has(parent)) {
      issues.push({ code: "missing-parent", id, reference: parent });
    }
  }
  // Each parent chain is visited once, even in deeply nested diagrams.
  const done = new Set<string>();
  for (const start of parents.keys()) {
    if (done.has(start)) continue;
    const path = new Set<string>();
    let id: string | undefined = start;
    while (id !== undefined && parents.has(id) && !done.has(id)) {
      if (path.has(id)) {
        issues.push({ code: "parent-cycle", id });
        break;
      }
      path.add(id);
      id = parents.get(id);
    }
    for (const visited of path) done.add(visited);
  }
  for (const { id, source, target } of doc.edges) {
    register(id);
    if (!parents.has(source)) issues.push({ code: "missing-source", id, reference: source });
    if (!parents.has(target)) issues.push({ code: "missing-target", id, reference: target });
  }
  return issues;
}
