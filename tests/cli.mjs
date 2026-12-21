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
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
