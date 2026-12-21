import { readFileSync } from "node:fs";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { version } from "../package.json";
import { analyzeSource, reviewChanges } from "../src/core.ts";

const help = `Usage: flowlens analyze [--input-format <format>] <file|->
       flowlens diff [--from <id> --to <id>] <before> <after>

Read UTF-8 diagrams. Use - for stdin once.
  --from, --to             Check a directed route between two node IDs
  --input-format <format>  mermaid, dot or igm-json (default: detect)
  -h, --help               Show usage
  -v, --version            Show the FlowLens version

Examples:
  flowlens diff before.mmd after.mmd --from Checkout --to Queue
  flowlens analyze orders.mmd
  flowlens analyze --input-format dot - < orders.dot

Exit codes: 0 success (possibly with warnings), 2 usage or input error.`;

function clean(value) {
  return stripVTControlCharacters(String(value)).replace(/[\x00-\x1f\x7f-\x9f]/g, " ");
}

function fail(message) {
  console.error("flowlens: " + clean(message));
  process.exitCode = 2;
}

function main(args) {
  let parsed;
  try {
    parsed = parseArgs({
      args, allowPositionals: true,
      options: {
        from: { type: "string", multiple: true },
        to: { type: "string", multiple: true },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "v" },
        "input-format": { type: "string", multiple: true },
      },
    });
  } catch (error) {
    return fail(error.message + " Run flowlens --help.");
  }
  const { values, positionals } = parsed;
  if (values.help) return console.log(help);
  if (values.version) return console.log(version);
  const [command, ...files] = positionals;
  const diff = command === "diff";
  if ((!diff && command !== "analyze") || files.length !== (diff ? 2 : 1)) {
    return fail("Expected analyze <file|-> or diff <before> <after>. Run flowlens --help.");
  }
  if (files.every(file => file === "-") && diff) return fail("Only one input can use stdin.");
  let route;
  if (values.from || values.to) {
    if (!diff || values.from?.length !== 1 || values.to?.length !== 1 || !values.from[0] || !values.to[0]) {
      return fail("Use --from <id> and --to <id> together once with diff.");
    }
    route = { from: values.from[0], to: values.to[0] };
  }
  const formats = values["input-format"] ?? [];
  const format = formats[0];
  if (formats.length > 1 || (formats.length && !["mermaid", "dot", "igm-json"].includes(format))) {
    return fail("Use --input-format once with mermaid, dot or igm-json.");
  }

  const before = readSource(files[0], format);
  if (!before) return;
  if (!diff) return analyze(before);
  const after = readSource(files[1], format);
  if (after) showDiff(before, after, route);
}

function readSource(file, format) {
  const fileName = file === "-" ? "<stdin>" : file;
  let text;
  try {
    const bytes = readFileSync(file === "-" ? 0 : file);
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    return fail(fileName + ": " + (error.code === "ERR_ENCODING_INVALID_ENCODED_DATA"
      ? "Expected valid UTF-8 input." : error.message));
  }

  return { text, fileName, format };
}

function diagnostics(result, fileName) {
  const location = line => clean(fileName) + (line ? ":" + line : "");
  for (const warning of result.warnings) {
    console.error(location(warning.line) + ": warning: " + clean(warning.message));
  }
  if (!result.ok) return fail(location(result.line) + ": " + result.code + ": " + result.message);
}

function analyze(source) {
  const result = analyzeSource(source);
  diagnostics(result, source.fileName);
  if (!result.ok) return;
  const stats = result.insights;
  const names = ids => ids.map(clean).join(", ");
  console.log("Format:", result.format);
  console.log("Nodes:", stats.nodeCount);
  console.log("Edges:", stats.edgeCount);
  console.log("Weak components:", stats.components.length);
  console.log("Isolated nodes:", stats.isolated.length);
  if (stats.isolated.length) console.log("  " + names(stats.isolated));
  console.log("Cyclic groups:", stats.cyclicGroups.length);
  for (const group of stats.cyclicGroups) console.log("  " + names(group));
}

function changeLine(kind, entry) {
  const item = entry.right ?? entry.left;
  const ref = (side, value) => {
    const src = value?.sourceRef;
    return src ? side + " " + src.file + ":" + src.startLine : "";
  };
  const locations = [ref("before", entry.left), ref("after", entry.right)].filter(Boolean);
  const label = item.label && item.label !== item.id ? " " + JSON.stringify(item.label) : "";
  const name = kind === "node" ? item.id : item.source + (item.directed ? " → " : " — ") + item.target;
  const fields = entry.changedFields?.map(key =>
    key + " " + JSON.stringify(entry.left[key] ?? null) + " → " + JSON.stringify(entry.right[key] ?? null));
  const details = fields?.length ? " (" + fields.join(", ") + ")" : label;
  const suffix = locations.length ? " [" + locations.join(", ") + "]" : "";
  return clean(entry.status + " " + kind + " " + name + details + suffix);
}

function showDiff(before, after, route) {
  const result = reviewChanges(before, after, route);
  diagnostics(result.left, "before " + before.fileName);
  diagnostics(result.right, "after " + after.fileName);
  if (!result.ok) {
    if (result.reason === "import") return;
    if (result.reason === "empty-input") return fail("Both diagrams must contain nodes.");
    return fail("Comparison requires compatible flowcharts (" + result.reason + ").");
  }

  const partial = result.left.warnings.length || result.right.warnings.length;
  if (partial) console.log("Incomplete comparison. Results cover parsed statements only.");
  for (const group of result.ambiguities) {
    console.error("Ambiguous parallel edges:", clean(group.source), group.directed ? "→" : "—", clean(group.target),
      "before", clean(group.leftIds.join(", ")), "after", clean(group.rightIds.join(", ")));
  }
  let count = 0;
  for (const [kind, entries] of [["node", result.nodes], ["edge", result.edges]]) {
    for (const entry of entries) {
      if (entry.status === "unchanged") continue;
      console.log(changeLine(kind, entry));
      count++;
    }
  }
  if (!count && !partial) console.log("No structural changes.");
  if (!result.paths) return;
  const { from, to } = result.paths;
  const a = result.paths.before.status;
  const b = result.paths.after.status;
  const status = partial ? "incomplete" : [a, b].includes("unknown-node") ? "unknown endpoint"
    : a === b ? "unchanged" : a === "found" ? "lost" : "new";
  console.log("Route:", clean(from), "→", clean(to), "(" + status + ")");
  for (const side of ["before", "after"]) {
    const path = result.paths[side];
    const description = path.status === "found" ? path.nodeIds.map(clean).join(" → ")
      : (side === "before" ? result.left : result.right).warnings.length ? "inconclusive"
      : path.status === "unknown-node" ? "unknown endpoint"
      : "unreachable";
    console.log("  " + side + ": " + description);
  }
}

main(process.argv.slice(2));
