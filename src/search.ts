import type { GraphNode } from "./graph-model";

/**
 * Case-insensitive substring match against node labels (containers included).
 * Empty/whitespace-only query matches nothing.
 */
export function findMatches(nodes: GraphNode[], query: string): GraphNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return nodes.filter((n) => n.label.toLowerCase().includes(q));
}
