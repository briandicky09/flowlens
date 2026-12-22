// Simulate a PR in a disposable repository. Never change the caller's branches.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cli = resolve(process.argv[2] ?? "dist/cli/flowlens.mjs");
const root = mkdtempSync(join(tmpdir(), "flowlens-demo-"));
const repo = join(root, "source");
const output = resolve("dist/review");
const env = {
  PATH: process.env.PATH, HOME: root, GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "FlowLens", GIT_AUTHOR_EMAIL: "demo@example.org",
  GIT_COMMITTER_NAME: "FlowLens", GIT_COMMITTER_EMAIL: "demo@example.org",
  GIT_AUTHOR_DATE: "2026-01-01T00:00:00Z", GIT_COMMITTER_DATE: "2026-01-01T00:00:00Z",
};
const git = (...args) => execFileSync("git", args, { cwd: repo, env, encoding: "utf8" }).trim();
function commit(name) {
  copyFileSync("examples/review/" + name + ".mmd", join(repo, "orders.mmd"));
  git("add", "orders.mmd", "rules.json", "advisory.json");
  git("commit", "-qm", name);
  return git("rev-parse", "HEAD");
}

try {
  mkdirSync(repo);
  mkdirSync(output, { recursive: true });
  git("init", "-q", "-b", "main");
  copyFileSync("examples/review-rules.json", join(repo, "rules.json"));
  copyFileSync("examples/review/advisory.json", join(repo, "advisory.json"));
  const base = commit("before");
  git("switch", "-qc", "proposed");
  const proposed = commit("after");
  const fixed = commit("fixed");

  for (const [name, head, policy, code, status] of [
    ["advisory", proposed, "advisory.json", 0, "warning"],
    ["blocked", proposed, "rules.json", 1, "policy-failure"],
    ["fixed", fixed, "rules.json", 0, "passed"],
  ]) {
    const dir = mkdtempSync(join(root, name));
    const summary = join(dir, "summary");
    const outputs = join(dir, "outputs");
    const action = spawnSync(process.execPath, [fileURLToPath(new URL("./action.mjs", import.meta.url))], {
      cwd: dir, encoding: "utf8", env: { ...env, FLOWLENS_BASE: base, FLOWLENS_HEAD: head,
        FLOWLENS_DIAGRAM: "orders.mmd", FLOWLENS_RULES: policy, FLOWLENS_REPOSITORY: "source",
        RUNNER_TEMP: root, GITHUB_WORKSPACE: root, GITHUB_STEP_SUMMARY: summary, GITHUB_OUTPUT: outputs },
    });
    assert.equal(action.status, code, action.stderr + action.stdout);
    const values = readFileSync(outputs, "utf8");
    assert.equal(values.match(/^status=(.+)$/m)?.[1], status);
    const json = readFileSync(values.match(/^report=(.+)$/m)[1], "utf8");
    copyFileSync("examples/review/before.mmd", join(dir, "before.mmd"));
    copyFileSync("examples/review/" + (head === fixed ? "fixed" : "after") + ".mmd", join(dir, "after.mmd"));
    copyFileSync(join(repo, policy), join(dir, "rules.json"));
    const local = spawnSync(process.execPath, [cli, "diff", "before.mmd", "after.mmd", "--rules", "rules.json",
      "--format", "json"], { cwd: dir, env, encoding: "utf8" });
    assert.equal(local.status, code, local.stderr);
    assert.equal(local.stdout, json);
    writeFileSync(join(output, name + ".json"), json);
    copyFileSync(summary, join(output, name + ".md"));
    console.log(name + " · " + status + " · exit " + code + " · identical CLI and Action JSON");
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
