import { importGraph } from "../dist/core/flowlens.mjs";

// Only repository paths and fixed messages enter the workflow command stream.
// Do not pass through parser warnings, labels or IGM-provided filenames.
function escape(value) {
  return value.replaceAll("%", "%25").replaceAll("\r", "%0D").replaceAll("\n", "%0A");
}

export function annotation(level, title, message, file, line) {
  const props = ["title=FlowLens " + title];
  if (file) {
    props.push("file=" + escape(file).replaceAll(":", "%3A").replaceAll(",", "%2C"));
    if (Number.isSafeInteger(line) && line > 0) props.push("line=" + line);
  }
  return "::" + level + " " + props.join(",") + "::" + escape(message);
}

export function checkReport(report, file, bytes) {
  const errors = [];
  const warnings = [];
  const findings = report.policy?.findings ?? [];
  // Resolve against the proposed graph, including unchanged route endpoints.
  // Portable JSON intentionally omits unchanged nodes. IGM lines refer to other sources.
  const nodes = new Map();
  const edges = new Map();
  if (report.inputs[1].format !== "igm-json" && findings.length) {
    const input = importGraph(new TextDecoder().decode(bytes), { format: report.inputs[1].format });
    if (input.ok) {
      for (const node of input.doc.nodes) nodes.set(node.id, node.sourceRef?.startLine);
      for (const e of input.doc.edges) {
        if (e.directed) edges.set(JSON.stringify([e.source, e.target]), e.sourceRef?.startLine);
      }
    }
  }
  for (const finding of findings) {
    const [from, to] = finding.nodes;
    if (finding.reason === "incomplete-input") continue; // Import diagnostics below.
    if (finding.reason === "missing-endpoint") {
      warnings.push(annotation("warning", "required route",
        "Missing endpoint. The required route could not be checked.", file, nodes.get(from) ?? nodes.get(to)));
      continue;
    }
    const cycle = finding.reason === "new-cycle";
    const line = cycle ? edges.get(JSON.stringify([from, to])) : nodes.get(from);
    const blocking = finding.severity === "error";
    const target = blocking ? errors : warnings;
    target.push(annotation(blocking ? "error" : "warning", cycle ? "new cycle" : "required route",
      cycle ? "This connection introduces a directed cycle. See the summary for its path."
        : "A required destination is unreachable from this node. See the summary for endpoints.", file, line));
  }
  const [before, after] = report.inputs;
  if (before.warnings.length) warnings.push(annotation("warning", "base import",
    "The base diagram has import warnings. Comparison coverage is incomplete."));
  for (const warning of after.warnings) {
    warnings.push(annotation("warning", "head import",
      "The proposed diagram has an import warning. Check the review summary.", file,
      after.format === "igm-json" ? undefined : warning.line));
  }
  if (report.ambiguities.length) warnings.push(annotation("warning", "parallel edges",
    "Ambiguous parallel edges are shown separately in the summary.", file));

  const status = report.policy?.blocked ? "policy-failure" : warnings.length || report.coverage === "incomplete"
    ? "warning" : "passed";
  const annotations = errors.concat(warnings);
  return { status, annotations: annotations.slice(0, 10), omitted: Math.max(0, annotations.length - 10) };
}
