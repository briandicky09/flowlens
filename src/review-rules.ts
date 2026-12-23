import type { GraphDocument } from "./graph-model";
import { cyclicGroups } from "./graph-analysis";
import { indexGraph } from "./graph-index";
import { shortestPath } from "./reachability";

type Severity = "off" | "warn" | "error";
export interface ReviewRules {
  newCycles?: Severity;
  requiredRoutes?: { from: string; to: string; severity?: Severity }[];
}

interface Finding {
  rule: "newCycles" | "requiredRoutes";
  severity: Exclude<Severity, "off">;
  reason: "new-cycle" | "unreachable" | "missing-endpoint" | "incomplete-input";
  nodes: string[];
  missing?: string[];
}

// Every new directed cycle contains at least one previously absent ordered pair.
// Show one such edge and its directed return path per affected component.
function newCycles(before: GraphDocument, after: GraphDocument) {
  const old = indexGraph(before);
  const next = indexGraph({ ...after, edges: after.edges.filter(e => e.directed) });
  const cycles: string[][] = [];
  for (const group of cyclicGroups(next)) {
    const members = new Set(group);
    for (const from of group) {
      const existing = new Set(old.neighbors(from, "down").filter(e => e.directed).map(e => e.to));
      const added = next.neighbors(from, "down").find(e => members.has(e.to) && !existing.has(e.to));
      if (!added) continue;
      if (added.to === from) {
        cycles.push([from, from]);
        break;
      }
      const back = shortestPath(next, added.to, from);
      if (back.status === "found") cycles.push([from, ...back.nodeIds]);
      break;
    }
  }
  return cycles;
}

export function evaluateRules(before: GraphDocument, after: GraphDocument, rules: ReviewRules, incomplete: boolean) {
  const findings: Finding[] = [];
  const cycles = rules.newCycles ?? "warn";
  if (cycles !== "off") {
    if (incomplete) {
      findings.push({ rule: "newCycles", severity: cycles, reason: "incomplete-input", nodes: [] });
    } else {
      for (const nodes of newCycles(before, after)) {
        findings.push({ rule: "newCycles", severity: cycles, reason: "new-cycle", nodes });
      }
    }
  }

  const graph = indexGraph(after);
  for (const { from, to, severity = "warn" } of rules.requiredRoutes ?? []) {
    if (severity === "off") continue;
    const nodes = [from, to];
    const rule = "requiredRoutes";
    const missing = nodes.filter(id => !graph.has(id));
    if (incomplete) findings.push({ rule, severity, reason: "incomplete-input", nodes });
    else if (missing.length) findings.push({ rule, severity, reason: "missing-endpoint", nodes, missing });
    else if (shortestPath(graph, from, to).status === "unreachable") {
      findings.push({ rule, severity, reason: "unreachable", nodes });
    }
  }
  const blocked = findings.some(f => f.severity === "error" &&
    (f.reason === "new-cycle" || f.reason === "unreachable"));
  const inconclusive = findings.some(f => f.reason === "incomplete-input" || f.reason === "missing-endpoint");
  return { blocked, inconclusive, findings };
}
