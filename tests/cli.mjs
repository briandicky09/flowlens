import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = mkdtempSync(join(tmpdir(), "flowlens-cli-"));
const bin = join(cwd, "flowlens.mjs");
function run(args, input = "", status = 0) {
  const windows = process.platform === "win32";
  const result = spawnSync(windows ? process.execPath : bin, windows ? [bin, ...args] : args,
    { cwd, input, encoding: "utf8", timeout: 10000 });
  assert.ifError(result.error);
  assert.equal(result.status, status, result.stderr + result.stdout);
  if (status) {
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
    assert.match(file.stdout, /Nodes: 6\nEdges: 6\nWeak components: 2\nIsolated nodes: 1\n  Archive\nCyclic groups: 1\n  Billing, Orders, Queue/);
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
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
