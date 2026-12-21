import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = mkdtempSync(join(tmpdir(), "flowlens review "));
const base = join(root, "base");
const fork = join(root, "fork");
const checkout = join(root, "source");
const cli = fileURLToPath(new URL("../dist/cli/flowlens.mjs", import.meta.url));
const action = fileURLToPath(new URL("../scripts/action.mjs", import.meta.url));
const diagram = "docs/order flow.mmd";
const before = "flowchart LR\nA --> B --> C";
const after = "flowchart LR\nA --> B --> A\nC";
const rules = JSON.stringify({ requiredRoutes: [{ from: "A", to: "C", severity: "error" }] });
const env = {
  PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "Fixture", GIT_AUTHOR_EMAIL: "fixture@example.org",
  GIT_COMMITTER_NAME: "Fixture", GIT_COMMITTER_EMAIL: "fixture@example.org",
};
function git(cwd, ...args) {
  return execFileSync("git", args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

try {
  mkdirSync(join(base, "docs"), { recursive: true });
  git(base, "init", "-b", "main");
  writeFileSync(join(base, diagram), before);
  writeFileSync(join(base, "rules.json"), rules);
  git(base, "add", ".");
  git(base, "commit", "-m", "base");
  const left = git(base, "rev-parse", "HEAD");
  git(root, "clone", base, fork);
  writeFileSync(join(fork, diagram), after);
  writeFileSync(join(fork, "rules.json"), "{}");
  writeFileSync(join(fork, "invalid.mmd"), "erDiagram");
  writeFileSync(join(fork, "renamed.mmd"), after);
  writeFileSync(join(fork, "package.json"), '{"scripts":{"preinstall":"exit 13"}}');
  symlinkSync("rules.json", join(fork, "link.mmd"));
  git(fork, "add", ".");
  git(fork, "commit", "-m", "fork changes");
  const right = git(fork, "rev-parse", "HEAD");
  git(base, "fetch", fork, "main");
  git(base, "merge", "--no-ff", "FETCH_HEAD", "-m", "fixture PR");
  git(root, "clone", "--no-local", "--depth=2", base, checkout);
  // Only the selected commit objects should matter, not uncommitted files.
  writeFileSync(join(checkout, diagram), "erDiagram");

  function run(status, overrides = {}) {
    const summary = join(root, "summary");
    const output = join(root, "output");
    writeFileSync(summary, "");
    writeFileSync(output, "");
    const result = spawnSync(process.execPath, [action], { cwd: root, encoding: "utf8", env: {
      ...env, GITHUB_WORKSPACE: root, RUNNER_TEMP: root, GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: output,
      FLOWLENS_REPOSITORY: "source", FLOWLENS_DIAGRAM: diagram, FLOWLENS_BASE: left,
      FLOWLENS_HEAD: right, FLOWLENS_RULES: "rules.json", ...overrides,
    } });
    assert.equal(result.status, status, result.stderr);
    const outputs = readFileSync(output, "utf8");
    assert.match(outputs, new RegExp("exit-code=" + status + "\\n"));
    const counts = outputs.match(/^counts=(.+)$/m)?.[1];
    if (status === 2) assert.equal(counts, "invalid");
    else assert.equal(JSON.parse(counts).blocking, status === 1 ? 1 : 0);
    const markdown = readFileSync(summary, "utf8");
    const file = outputs.match(/^report=(.+)$/m)?.[1];
    if (status === 2) {
      assert.equal(file, undefined);
      assert.match(markdown, /review failed/);
    }
    return { markdown, file, json: file && readFileSync(file, "utf8") };
  }

  for (const [name, data] of Object.entries({ "before.mmd": before, "after.mmd": after, "rules.json": rules })) {
    writeFileSync(join(root, name), data);
  }
  const local = spawnSync(process.execPath, [cli, "diff", "before.mmd", "after.mmd", "--rules", "rules.json",
    "--format", "json"], { cwd: root, encoding: "utf8" });
  assert.equal(local.status, 1);
  const first = run(1);
  assert.equal(first.json, local.stdout);
  assert.match(first.markdown, /Review rules: blocked/);
  const second = run(1);
  assert.notEqual(first.file, second.file);
  assert.equal(first.json, second.json);
  assert.equal(first.markdown, second.markdown);
  assert.equal(run(1, { FLOWLENS_DIAGRAM: "renamed.mmd", FLOWLENS_BEFORE: diagram }).json, local.stdout);
  assert.equal(JSON.parse(run(0, { FLOWLENS_RULES: "" }).json).schemaVersion, "1.0");
  assert.deepEqual(JSON.parse(run(0, { FLOWLENS_HEAD: left }).json).changes, []);
  for (const path of ["link.mmd", "missing.mmd", "../rules.json", "invalid.mmd"]) run(2, { FLOWLENS_DIAGRAM: path });
  run(2, { FLOWLENS_BASE: "HEAD" });
  run(2, { FLOWLENS_BEFORE: "missing.mmd" });
  run(2, { FLOWLENS_RULES: "missing.json" });
  console.log("Action passed for a local fork, shallow PR merge, CLI parity, base rules, reruns and invalid inputs");
} finally {
  rmSync(root, { recursive: true, force: true });
}
