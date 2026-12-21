import { readFileSync } from "node:fs";
import { parseArgs, stripVTControlCharacters } from "node:util";
import { version } from "../package.json";
import { analyzeSource } from "../src/core.ts";

const help = `Usage: flowlens analyze [--input-format <format>] <file|->

Read one UTF-8 diagram. Use - for stdin.
  --input-format <format>  mermaid, dot or igm-json (default: detect)
  -h, --help               Show usage
  -v, --version            Show the FlowLens version

Examples:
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
  if (positionals[0] !== "analyze" || positionals.length !== 2) {
    return fail("Expected flowlens analyze <file|->. Run flowlens --help.");
  }
  const formats = values["input-format"] ?? [];
  const format = formats[0];
  if (formats.length > 1 || (formats.length && !["mermaid", "dot", "igm-json"].includes(format))) {
    return fail("Use --input-format once with mermaid, dot or igm-json.");
  }

  const file = positionals[1];
  const fileName = file === "-" ? "<stdin>" : file;
  let text;
  try {
    const bytes = readFileSync(file === "-" ? 0 : file);
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch (error) {
    return fail(fileName + ": " + (error.code === "ERR_ENCODING_INVALID_ENCODED_DATA"
      ? "Expected valid UTF-8 input." : error.message));
  }

  const result = analyzeSource({ text, fileName, format });
  const location = line => clean(fileName) + (line ? ":" + line : "");
  for (const warning of result.warnings) {
    console.error(location(warning.line) + ": warning: " + clean(warning.message));
  }
  if (!result.ok) return fail(location(result.line) + ": " + result.code + ": " + result.message);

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

main(process.argv.slice(2));
