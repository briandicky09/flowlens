import { annotation, checkReport } from "./ci-checks.mjs";
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { counters } from "./pr-comment.mjs";
import { render } from "../cli/report.mjs";

const env = process.env;
const cli = fileURLToPath(new URL("../dist/cli/flowlens.mjs", import.meta.url));
const limit = 4 * 1024 * 1024;

class InputError extends Error {
  constructor(message, file, line) {
    super(message);
    this.file = file;
    this.line = line;
  }
}

function checkout() {
  const root = realpathSync(env.GITHUB_WORKSPACE);
  const repo = realpathSync(resolve(root, env.FLOWLENS_REPOSITORY || "."));
  const path = relative(root, repo);
  if (path === ".." || path.startsWith(".." + sep)) throw new InputError("Checkout outside workspace.");
  return repo;
}

function readBlob(repo, sha, path, role) {
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(sha ?? "")) {
    throw new InputError("Expected a full commit SHA for " + role + ".");
  }
  if (!path || /[\\\x00-\x1f]/.test(path) || path.split("/").some(p => !p || p === "." || p === "..")) {
    throw new InputError("Invalid repository path for " + role + ".");
  }
  function git(...args) {
    return execFileSync("git", ["--literal-pathspecs", ...args], {
      cwd: repo, stdio: ["ignore", "pipe", "pipe"], maxBuffer: limit, timeout: 15000,
    });
  }
  // Never dereference symlinks or execute a checkout filter on diagram data.
  let entry;
  try {
    entry = git("ls-tree", "-z", sha + "^{commit}", "--", path).toString();
  } catch {
    throw new InputError("Cannot read " + role + " revision. Fetch both commits.");
  }
  const match = /^100(?:644|755) blob ([a-f0-9]+)\t/.exec(entry);
  if (!match || entry.slice(match[0].length) !== path + "\0") {
    throw new InputError("Missing file or unsupported file type for " + role + ".");
  }
  if (Number(git("cat-file", "-s", match[1])) > limit) throw new InputError("File exceeds 4 MiB for " + role + ".");
  return git("cat-file", "blob", match[1]);
}

function compare() {
  const repo = checkout();
  const dir = mkdtempSync(join(env.RUNNER_TEMP, "flowlens-"));
  const head = env.FLOWLENS_DIAGRAM;
  writeFileSync(join(dir, "before.mmd"), readBlob(repo, env.FLOWLENS_BASE, env.FLOWLENS_BEFORE || head, "base diagram"));
  const proposed = readBlob(repo, env.FLOWLENS_HEAD, head, "head diagram");
  writeFileSync(join(dir, "after.mmd"), proposed);
  const args = [cli, "diff", "before.mmd", "after.mmd", "--format", "json"];
  if (env.FLOWLENS_RULES) {
    writeFileSync(join(dir, "rules.json"), readBlob(repo, env.FLOWLENS_BASE, env.FLOWLENS_RULES, "base rules"));
    args.push("--rules", "rules.json");
  }
  const run = spawnSync(process.execPath, args, {
    cwd: dir, env: {}, encoding: "utf8", timeout: 60000, maxBuffer: 32 * 1024 * 1024,
  });
  if (run.error || run.signal) throw new InputError("CLI stopped before producing a report. Check resource limits.");
  if (run.status !== 0 && run.status !== 1) {
    // Extract only the numeric position from a CLI-owned diagnostic prefix.
    const position = /^flowlens: after after\.mmd:(\d+): /m.exec(run.stderr);
    if (position) throw new InputError("Invalid proposed diagram.", head, Number(position[1]));
    throw new InputError("Invalid diagram or rules. Reproduce with flowlens diff locally.");
  }
  const report = JSON.parse(run.stdout);
  const check = checkReport(report, head, proposed);
  for (const command of check.annotations) console.log(command);
  appendFileSync(env.GITHUB_OUTPUT, "status=" + check.status + "\n");
  const file = join(dir, "report.json");
  writeFileSync(file, run.stdout);
  appendFileSync(env.GITHUB_OUTPUT, "report=" + file + "\n");
  const revisions = env.FLOWLENS_BASE.slice(0, 12) + " → " + env.FLOWLENS_HEAD.slice(0, 12);
  let summary = render(report, "markdown") + "\n\nCommits · " + revisions;
  if (Buffer.byteLength(summary) > 950000) {
    summary = "## FlowLens\n\nSummary too large. Read the JSON report. CLI exit code " + run.status + ".";
  }
  summary += "\n\n**CI check** · " + check.status;
  if (check.omitted) summary += "\n\nAdditional findings in JSON · " + check.omitted;
  appendFileSync(env.GITHUB_STEP_SUMMARY, summary + "\n");
  appendFileSync(env.GITHUB_OUTPUT, "counts=" + JSON.stringify(counters(report)) + "\n");
  return run.status;
}

try {
  process.exitCode = compare();
} catch (error) {
  // Do not forward untrusted input or subprocess diagnostics as runner commands.
  const message = error instanceof InputError ? error.message : "Could not run FlowLens. Check the checkout and runner paths.";
  const input = error instanceof InputError ? error : undefined;
  console.log(annotation("error", "input error", message, input?.file, input?.line));
  appendFileSync(env.GITHUB_STEP_SUMMARY, "## FlowLens review failed\n\n" + message + "\n");
  appendFileSync(env.GITHUB_OUTPUT, "counts=invalid\nstatus=input-error\n");
  process.exitCode = 2;
}
appendFileSync(env.GITHUB_OUTPUT, "exit-code=" + process.exitCode + "\n");
