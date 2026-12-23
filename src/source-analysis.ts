import { evaluateRules, type ReviewRules } from "./review-rules";
import { shortestPath } from "./reachability";
import { graphInsights } from "./graph-analysis";
import { compareGraphs } from "./graph-diff";
import type { ImportOptions } from "./importer";
import { importGraph } from "./parse-source";

export interface GraphSource extends ImportOptions {
  text: string;
}

function read({ text, ...options }: GraphSource) {
  return importGraph(text, options);
}

export function analyzeSource(source: GraphSource) {
  const input = read(source);
  if (!input.ok) return input;
  if (!input.doc.nodes.length) return { ok: false, code: "empty-input", message: "No nodes found.", warnings: input.warnings } as const;
  return { ok: true, format: input.format, warnings: input.warnings, insights: graphInsights(input.doc) } as const;
}

/** Keep both inputs so callers can display all source diagnostics in one pass. */
export function compareSources(before: GraphSource, after: GraphSource) {
  const left = read(before);
  const right = read(after);
  if (!left.ok || !right.ok) return { ok: false, reason: "import", left, right } as const;
  if (!left.doc.nodes.length || !right.doc.nodes.length) {
    return { ok: false, reason: "empty-input", left, right } as const;
  }
  const result = compareGraphs(left.doc, right.doc, { left: left.warnings, right: right.warnings });
  return { ...result, left, right } as const;
}

/** Stable review data for automation. Leave timestamped IGM metadata in the viewer. */
export function reviewChanges(
  before: GraphSource, after: GraphSource, route?: { from: string; to: string }, rules?: ReviewRules,
) {
  const result = compareSources(before, after);
  const diagnostics = (input: typeof result.left) => input.ok
    ? { ok: true, format: input.format, warnings: input.warnings } as const
    : input;
  const left = diagnostics(result.left);
  const right = diagnostics(result.right);
  if (!result.ok) return { ok: false, reason: result.reason, left, right } as const;
  const { nodes, edges } = result.diff;
  const paths = route && {
    from: route.from, to: route.to,
    before: shortestPath(result.left.doc, route.from, route.to),
    after: shortestPath(result.right.doc, route.from, route.to),
  };
  const policy = rules && evaluateRules(result.left.doc, result.right.doc, rules,
    !!(result.left.warnings.length || result.right.warnings.length));
  return { ok: true, left, right, nodes, edges, ambiguities: result.ambiguities, paths, policy } as const;
}
