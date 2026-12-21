import Ajv from "ajv";
import rulesSchema from "../schemas/rules-1.0.schema.json";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { ambiguity, analysisReport, clean, diffReport, render } from "./report.mjs";
import { version } from "../package.json";
import { analyzeSource, reviewChanges } from "../src/core.ts";

const help = `Usage: flowlens analyze [--input-format <format>] <file|->
       flowlens diff [--from <id> --to <id>] <before> <after>

Read UTF-8 diagrams. Use - for stdin once.
  --from, --to             Check a directed route between two node IDs
  --rules <file>           Evaluate JSON review rules on diff
  --format <format>        text (default), json or markdown
  --input-format <format>  mermaid, dot or igm-json (default: detect)
  -h, --help               Show usage
  -v, --version            Show the FlowLens version

Examples:
  flowlens diff before.mmd after.mmd --from Checkout --to Queue
  flowlens analyze orders.mmd
  flowlens analyze --input-format dot - < orders.dot

Exit codes: 0 success (possibly with warnings), 1 blocking violation, 2 usage or input error.`;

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
        rules: { type: "string", multiple: true },
        format: { type: "string", multiple: true },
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
  const output = values.format?.[0] ?? "text";
  if (values.format?.length > 1 || !["text", "json", "markdown"].includes(output)) {
    return fail("Use --format once with text, json or markdown.");
  }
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

  let rules;
  if (values.rules) {
    if (!diff || values.rules.length !== 1 || !values.rules[0] || values.rules[0] === "-") {
      return fail("Use --rules <file> once with diff.");
    }
    const config = readSource(values.rules[0]);
    if (!config) return;
    try {
      rules = JSON.parse(config.text);
    } catch {
      return fail(config.fileName + ": expected a JSON rules object.");
    }
    const validate = new Ajv({ strict: true, ownProperties: true }).compile(rulesSchema);
    if (!validate(rules)) {
      const error = validate.errors[0];
      const detail = error.params.additionalProperty ?? error.params.missingProperty ?? "";
      return fail(config.fileName + (error.instancePath || "/") + ": " + error.message + " " + detail);
    }
  }

  const before = readSource(files[0], format);
  if (!before) return;
  if (!diff) return analyze(before, output);
  const after = readSource(files[1], format);
  if (after) showDiff(before, after, route, output, rules);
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

function analyze(source, output) {
  const result = analyzeSource(source);
  diagnostics(result, source.fileName);
  if (!result.ok) return;
  console.log(render(analysisReport(source, result), output));
}

function showDiff(before, after, route, output, rules) {
  const result = reviewChanges(before, after, route, rules);
  diagnostics(result.left, "before " + before.fileName);
  diagnostics(result.right, "after " + after.fileName);
  if (!result.ok) {
    if (result.reason === "import") return;
    if (result.reason === "empty-input") return fail("Both diagrams must contain nodes.");
    return fail("Comparison requires compatible flowcharts (" + result.reason + ").");
  }

  const report = diffReport(before, after, result);
  if (report.policy?.blocked) process.exitCode = 1;
  for (const group of report.ambiguities) console.error(clean(ambiguity(group)));
  console.log(render(report, output));
}

main(process.argv.slice(2));
