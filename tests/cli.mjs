import Ajv from "ajv";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = mkdtempSync(join(tmpdir(), "flowlens-cli-"));
const bin = join(cwd, "flowlens.mjs");
function run(args, input = "", status = 0, directory = cwd) {
  const windows = process.platform === "win32";
  const result = spawnSync(windows ? process.execPath : bin, windows ? [bin, ...args] : args,
    { cwd: directory, input, encoding: "utf8", timeout: 10000 });
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stderr + result.stdout);
  if (status === 2) {
    assert.equal(result.stdout, "");
    assert.ok(result.stderr.length);
  }
  return result;
}

try {
  copyFileSync(new URL("../dist/cli/flowlens.mjs", import.meta.url), bin);
  assert.match(readFileSync(bin, "utf8"), /FlowLens third-party notices/);
  const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url)));
  assert.equal(run(["--version"]).stdout.trim(), pkg.version);
  assert.match(run(["analyze", "-h"]).stdout, /Usage: flowlens analyze/);
  for (const [ext, format] of [["mmd","mermaid"], ["dot","dot"], ["igm.json","igm-json"]]) {
    const text = readFileSync(new URL("../examples/parity/orders." + ext, import.meta.url));
    writeFileSync(join(cwd, "orders example"), text);
    const file = run(["analyze", "orders example"]);
    assert.equal(file.stderr, "");
    assert.equal(file.stdout, run(["analyze", "--input-format", format, "-"], text).stdout);
    assert.match(file.stdout, /Nodes: 6\nEdges: 7\nWeak components: 2\nIsolated nodes: 1\n  Archive\nCyclic groups: 1\n  Billing, Orders, Queue/);
  }
  for (const args of [[], ["diff"], ["analyze"], ["analyze","missing.mmd"], ["analyze","a","b"],
    ["analyze","--input-format","bad","-"], ["analyze","--unknown","-"]]) run(args, "", 2);
  for (const input of ["", "erDiagram", "{", "digraph { A ->", "flowchart LR\nA -->", Buffer.from([255])]) {
    assert.match(run(["analyze","-"], input, 2).stderr, /<stdin>/);
  }
  const partial = run(["analyze","-"], "flowchart LR\nA --> B\nB --> Phantom -->");
  assert.match(partial.stderr, /<stdin>:3: warning/);
  assert.match(partial.stdout, /Nodes: 2\nEdges: 1/);
  assert.doesNotMatch(partial.stdout, /warning|Phantom/);
  console.log("Standalone CLI passed for files, stdin, formats, warnings and errors");
  const before = "flowchart LR\nA --> B";
  const after = "flowchart LR\nA\nB --> C";
  const review = (left, right, args = [], status = 0) => {
    writeFileSync(join(cwd, "old.mmd"), left);
    writeFileSync(join(cwd, "new.mmd"), right);
    return run(["diff", "old.mmd", "new.mmd", ...args], "", status);
  };
  const endpoints = ["--from", "A", "--to", "B"];
  assert.equal(review(before, before).stdout, "No structural changes.\n");
  const lost = review(before, after, endpoints);
  assert.match(lost.stdout, /removed edge A → B \[before old.mmd:2\]/);
  assert.match(lost.stdout, /added edge B → C \[after new.mmd:3\]/);
  assert.match(lost.stdout, /added node C/);
  assert.match(lost.stdout, /Route: A → B \(lost\)\n  before: A → B\n  after: unreachable/);
  assert.match(review(after, before, endpoints).stdout, /\(new\)/);
  assert.match(review(before, "flowchart LR\nA", endpoints).stdout, /unknown endpoint/);
  const changed = review("flowchart LR\nA[Old] -->|read| B", "flowchart LR\nA[New] -->|write| B");
  assert.match(changed.stdout, /modified node A .*"Old" → "New"/);
  assert.match(changed.stdout, /modified edge A → B .*"read" → "write"/);
  const parallel = review("flowchart LR\nA -->|one| B\nA -->|two| B",
    "flowchart LR\nA -->|three| B\nA -->|four| B");
  assert.match(parallel.stderr, /Ambiguous parallel edges/);
  assert.equal(parallel.stdout.match(/removed edge/g).length, 2);
  assert.equal(parallel.stdout.match(/added edge/g).length, 2);
  assert.doesNotMatch(parallel.stdout, /modified/);
  const warnings = review(before + "\n???", before + "\n???", endpoints);
  assert.match(warnings.stderr, /before old.mmd:3/);
  assert.match(warnings.stderr, /after new.mmd:3/);
  assert.match(warnings.stdout, /Incomplete comparison/);
  assert.doesNotMatch(warnings.stdout, /No structural changes|\(unchanged\)/);
  assert.match(review(before, "sequenceDiagram\nA->>B: hello", [], 2).stderr, /diagram-kind/);
  assert.match(review(before, "", [], 2).stderr, /contain nodes/);
  const errors = review("erDiagram", "{", [], 2);
  assert.match(errors.stderr, /before old.mmd:1/);
  assert.match(errors.stderr, /after new.mmd/);
  review(before, after);
  assert.match(run(["diff", "old.mmd", "-", ...endpoints], after).stdout, /\(lost\)/);
  for (const args of [["diff", "-", "-"], ["diff", "old.mmd", "new.mmd", "--from", "A"],
    ["analyze", "old.mmd", ...endpoints]]) run(args, "", 2);
  console.log("Diff CLI passed for reachability, structural changes and diagnostics");
  const schema = JSON.parse(readFileSync(new URL("../schemas/report-1.0.schema.json", import.meta.url)));
  const validate = new Ajv({ strict: true }).compile(schema);
  function checked(stdout) {
    const parsed = JSON.parse(stdout);
    assert.ok(validate(parsed), JSON.stringify(validate.errors));
    return parsed;
  }
  const json = ["--format", "json"];
  const markdown = ["--format", "markdown"];
  const report = checked(review(before, after, [...json, ...endpoints]).stdout);
  assert.equal(report.route.status, "lost");
  assert.deepEqual(report.route.before.nodeIds, ["A", "B"]);
  assert.equal(report.coverage, "complete");
  assert.equal(validate({ ...report, schemaVersion: "9.9" }), false);
  assert.equal(validate({ ...report, changes: [{ type: "edge", status: "added" }] }), false);
  const pending = checked(review(before, after + "\n???", [...json, ...endpoints]).stdout);
  assert.equal(pending.coverage, "incomplete");
  assert.equal(pending.route.after.status, "inconclusive");
  assert.equal(pending.inputs[1].warnings[0].line, 4);
  const cols = checked(review("flowchart LR\nA -->|one| B\nA -->|two| B",
    "flowchart LR\nA -->|three| B\nA -->|four| B", json).stdout);
  assert.equal(cols.ambiguities.length, 1);
  const first = checked(run(["analyze", "-", ...json], before).stdout);
  assert.equal(first.insights.nodeCount, 2);
  assert.equal(first.inputs[0].file, "<stdin>");
  const other = join(cwd, "second checkout");
  mkdirSync(other);
  for (const root of [cwd, other]) {
    writeFileSync(join(root, "old.mmd"), before);
    writeFileSync(join(root, "new.mmd"), after);
  }
  for (const mode of ["text", "json", "markdown"]) {
    const snapshot = root => run(["diff", join(root, "old.mmd"), join(root, "new.mmd"),
      ...endpoints, "--format", mode], "", 0, root).stdout;
    const expected = snapshot(cwd);
    assert.equal(snapshot(other), expected);
    assert.equal(snapshot(cwd), expected);
    assert.ok(!expected.includes(cwd));
  }

  const igm = JSON.parse(readFileSync(new URL("../examples/parity/orders.igm.json", import.meta.url)));
  const original = JSON.stringify(igm);
  const label = 'a|b <img> @team ``` [x](link) &';
  igm.nodes[0].label = label;
  igm.nodes[0].sourceRef = { file: "C:\\private\\source.mmd", startLine: 8 };
  const edited = JSON.stringify(igm);
  const modified = checked(review(original, edited, json).stdout);
  assert.equal(modified.changes[0].after.label, label);
  assert.equal(modified.changes[0].after.location.file, "source.mmd");
  const rendered = review(original, edited, markdown).stdout;
  assert.match(rendered, /\| 0 \| 0 \| 1 \|/);
  const detail = rendered.split("\n").find(line => line.startsWith("- modified node"));
  assert.ok(detail);
  assert.doesNotMatch(detail, /\||<img>|@team|`|\[x\]|private/);
  assert.match(rendered, /&#124;.*&#60;img&#62;.*&#64;team.*&#96;/);
  assert.match(run(["analyze", "-", ...markdown], before + "\n???").stdout, /incomplete[\s\S]*Review notes/);
  run(["analyze", "-", "--format", "xml"], before, 2);
  run(["diff", "old.mmd", "-", ...json], "{", 2);
  console.log("Schema validation, portable snapshots and Markdown escaping passed");

  const validatePolicy = new Ajv({ strict: true }).addSchema(schema, "report-1.0.schema.json")
    .compile(JSON.parse(readFileSync(new URL("../schemas/report-1.1.schema.json", import.meta.url))));
  const config = join(cwd, "rules.json");
  const flags = ["--rules", "rules.json"];
  function evaluate(left, right, rules, status = 0) {
    writeFileSync(config, JSON.stringify(rules));
    const output = review(left, right, [...flags, ...json], status);
    const parsed = JSON.parse(output.stdout);
    assert.ok(validatePolicy(parsed), JSON.stringify(validatePolicy.errors));
    assert.equal(parsed.policy.blocked, status === 1);
    return parsed.policy;
  }
  const cycle = before + "\nB --> A";
  const blockCycles = { newCycles: "error" };
  assert.deepEqual(evaluate(cycle, cycle, blockCycles).findings, []);
  assert.deepEqual(evaluate(cycle, cycle + "\nB -->|parallel| A", blockCycles).findings, []);
  assert.deepEqual(evaluate(before, cycle, {}).findings[0].nodes, ["B","A","B"]);
  assert.equal(evaluate(before, cycle, blockCycles, 1).findings[0].reason, "new-cycle");
  assert.deepEqual(evaluate(cycle, cycle + "\nA --> A", blockCycles, 1).findings[0].nodes, ["A","A"]);
  const triangle = before + "\nB --> C\nC --> A";
  assert.deepEqual(evaluate(triangle, triangle + "\nA --> C", blockCycles, 1).findings[0].nodes, ["A","C","A"]);
  assert.deepEqual(evaluate(before, cycle, { newCycles: "off" }).findings, []);
  const required = { from: "A", to: "B" };
  const protect = { requiredRoutes: [{ ...required, severity: "error" }] };
  assert.equal(evaluate(before, after, { requiredRoutes: [required] }).findings[0].severity, "warn");
  assert.equal(evaluate(before, after, protect, 1).findings[0].reason, "unreachable");
  assert.match(review(before, after, flags, 1).stdout, /Review rules: blocked/);
  assert.match(review(before, after, [...flags, ...markdown], 1).stdout, /requiredRoutes.*A → B/);
  assert.deepEqual(evaluate(after, before, protect).findings, []);
  assert.deepEqual(evaluate(before, after, {requiredRoutes: [{...required, severity:"off"}]}).findings, []);
  const unknown = evaluate(before, "flowchart LR\nA", protect);
  assert.equal(unknown.inconclusive, true);
  assert.deepEqual(unknown.findings[0].missing, ["B"]);
  const incomplete = evaluate(before, after + "\n???", protect);
  assert.equal(incomplete.inconclusive, true);
  assert.ok(incomplete.findings.every(f => f.reason === "incomplete-input"));
  assert.equal(evaluate(before + "\n???", cycle, blockCycles).inconclusive, true);
  for (const invalid of ["{", '{"newCycle":"error"}', '{"newCycles":"block"}',
    '{"requiredRoutes":[{"from":"A","to":"B","typo":true}]}', '{"requiredRoutes":[{"from":"A"}]}']) {
    writeFileSync(config, invalid);
    assert.match(review(before, after, flags, 2).stderr, /rules.json/);
  }
  run(["analyze", "old.mmd", ...flags], "", 2);
  console.log("Review rules, evidence, schema and exit codes passed");
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
