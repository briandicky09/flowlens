import { isAbsolute, posix, relative, sep, win32 } from "node:path";
import { stripVTControlCharacters } from "node:util";

export function clean(value) {
  return stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, " ");
}

// Imported IGM locations can refer to files outside the current checkout.
function portable(file) {
  const path = isAbsolute(file) ? relative(process.cwd(), file).split(sep).join("/") : file;
  const normalized = posix.normalize(path.replaceAll("\\", "/"));
  return win32.isAbsolute(normalized) || normalized.startsWith("../")
    ? posix.basename(normalized) : normalized;
}

function input(source, result) {
  return { file: portable(source.fileName), format: result.format,
    warnings: result.warnings.map(({ line, message }) => ({ line, message })) };
}

function base(command, inputs) {
  const incomplete = inputs.some(i => i.warnings.length);
  return { schemaVersion: "1.0", command, coverage: incomplete ? "incomplete" : "complete", inputs };
}

export function analysisReport(source, result) {
  return { ...base("analyze", [input(source, result)]), insights: result.insights };
}

// Whitelist fields so extensions, raw source and producer metadata stay out of reports.
function element(item) {
  if (!item) return undefined;
  const { id, label, kind, parent, source, target, directed, sourceRef } = item;
  const location = sourceRef && { file: portable(sourceRef.file), line: sourceRef.startLine };
  return { id, label, kind, parent, source, target, directed, location };
}

function changes(type, entries) {
  return entries.filter(e => e.status !== "unchanged").map(e => ({
    type, status: e.status, before: element(e.left), after: element(e.right), fields: e.changedFields,
  }));
}

export function diffReport(before, after, result) {
  const report = base("diff", [input(before, result.left), input(after, result.right)]);
  if (result.policy) {
    report.schemaVersion = "1.1";
    report.policy = result.policy;
  }
  report.changes = [...changes("node", result.nodes), ...changes("edge", result.edges)];
  report.ambiguities = result.ambiguities;
  if (result.paths) {
    const { from, to } = result.paths;
    const side = (path, index) => report.inputs[index].warnings.length && path.status !== "found"
      ? { status: "inconclusive" } : path;
    const a = side(result.paths.before, 0);
    const b = side(result.paths.after, 1);
    const status = report.coverage === "incomplete" ? "incomplete"
      : [a.status, b.status].includes("unknown-node") ? "unknown endpoint"
      : a.status === b.status ? "unchanged" : a.status === "found" ? "lost" : "new";
    report.route = { from, to, status, before: a, after: b };
  }
  return report;
}

function changeLine({ type, status, before, after, fields }) {
  const item = after ?? before;
  const ref = (side, value) => {
    const loc = value?.location;
    return loc ? side + " " + loc.file + ":" + loc.line : "";
  };
  const locations = [ref("before", before), ref("after", after)].filter(Boolean);
  const label = item.label && item.label !== item.id ? " " + JSON.stringify(item.label) : "";
  const name = type === "node" ? item.id : item.source + (item.directed ? " → " : " — ") + item.target;
  const details = fields?.map(key =>
    key + " " + JSON.stringify(before[key] ?? null) + " → " + JSON.stringify(after[key] ?? null));
  return status + " " + type + " " + name + (details?.length ? " (" + details.join(", ") + ")" : label)
    + (locations.length ? " [" + locations.join(", ") + "]" : "");
}

function routeLines(route) {
  if (!route) return [];
  const describe = p => p.status === "found" ? p.nodeIds.join(" → ")
    : p.status === "unknown-node" ? "unknown endpoint" : p.status;
  return ["Route: " + route.from + " → " + route.to + " (" + route.status + ")",
    "  before: " + describe(route.before), "  after: " + describe(route.after)];
}

function lines(report) {
  if (report.command === "diff") {
    const rows = report.changes.map(changeLine);
    if (!rows.length && report.coverage === "complete") rows.push("No structural changes.");
    return rows.concat(routeLines(report.route));
  }
  const stats = report.insights;
  return ["Format: " + report.inputs[0].format, "Nodes: " + stats.nodeCount, "Edges: " + stats.edgeCount,
    "Weak components: " + stats.components.length, "Isolated nodes: " + stats.isolated.length,
    ...(stats.isolated.length ? ["  " + stats.isolated.join(", ")] : []),
    "Cyclic groups: " + stats.cyclicGroups.length, ...stats.cyclicGroups.map(g => "  " + g.join(", "))];
}

export function ambiguity(group) {
  return "Ambiguous parallel edges: " + group.source + (group.directed ? " → " : " — ") + group.target
    + " before " + group.leftIds.join(", ") + " after " + group.rightIds.join(", ");
}

// Encode punctuation from diagrams before adding any GitHub Markdown structure.
function md(text) {
  return clean(text).replace(/[&<>|@#`*_~[\]\\!$]/g, c => "&#" + c.codePointAt(0) + ";");
}

function policyLines(policy) {
  if (!policy) return [];
  const status = policy.blocked ? "blocked" : policy.inconclusive ? "inconclusive"
    : policy.findings.length ? "warnings" : "no violations";
  const rows = ["Review rules: " + status];
  for (const item of policy.findings) {
    const uncertain = item.reason === "missing-endpoint" || item.reason === "incomplete-input";
    const label = uncertain ? "inconclusive" : item.severity;
    const missing = item.missing ? " (missing: " + item.missing.join(", ") + ")" : "";
    const evidence = item.nodes.length ? " " + item.nodes.join(" → ") : "";
    rows.push(label + " · " + item.rule + " · " + item.reason + evidence + missing);
  }
  return rows;
}

export function render(report, format) {
  if (format === "json") return JSON.stringify(report, null, 2);
  const rows = lines(report);
  if (report.coverage === "incomplete") {
    rows.unshift(report.command === "diff" ? "Incomplete comparison. Results cover parsed statements only."
      : "Incomplete analysis. Results cover parsed statements only.");
  }
  const checks = policyLines(report.policy);
  if (format === "text") return rows.concat(checks).map(clean).join("\n");
  const title = report.command === "diff" ? "Diagram comparison" : "Graph analysis";
  const output = ["## FlowLens · " + title, "", report.inputs.map(i => md(i.file)).join(" → "), "",
    "**Coverage** · " + report.coverage, ""];
  if (checks.length) {
    output.push("### " + md(checks[0]), "", ...checks.slice(1).map(row => "- " + md(row)), "");
  }
  if (report.command === "diff" && report.changes.length) {
    const totals = { added: 0, removed: 0, modified: 0 };
    for (const change of report.changes) totals[change.status]++;
    output.push("### Changes", "", "| Added | Removed | Modified |", "| ---: | ---: | ---: |",
      "| " + totals.added + " | " + totals.removed + " | " + totals.modified + " |", "");
  }
  for (const row of rows) {
    if (row.startsWith("Route: ")) output.push("", "### " + md(row), "");
    else output.push((row.startsWith("  ") && !report.route ? "  - " : "- ") + md(row.trim()));
  }
  const notices = report.inputs.flatMap((input, index) => {
    const side = report.command === "diff" ? ["Before ", "After "][index] : "";
    return input.warnings.map(w => side + input.file + ":" + w.line + " " + w.message);
  });
  for (const group of report.ambiguities ?? []) notices.push(ambiguity(group));
  if (notices.length) output.push("", "### Review notes", "", ...notices.map(n => "- " + md(n)));
  return output.join("\n");
}
