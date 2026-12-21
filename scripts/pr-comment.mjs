import { readFileSync, appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

// Transfer only fixed counters between the read-only job and the writer.
// Labels, node IDs, diagnostic text and source snippets stay in the review job.
const fields = ["added", "removed", "modified", "warnings", "ambiguous", "cycles",
  "routes", "unknown", "blocking"];

export function counters(report) {
  const counts = Object.fromEntries(fields.map(key => [key, 0]));
  counts.warnings = report.inputs.reduce((n, input) => n + input.warnings.length, 0);
  counts.ambiguous = report.ambiguities.length;
  for (const change of report.changes) {
    if (["added", "removed", "modified"].includes(change.status)) counts[change.status]++;
  }
  for (const finding of report.policy?.findings ?? []) {
    if (finding.reason === "new-cycle") counts.cycles++;
    else if (finding.reason === "unreachable") counts.routes++;
    else { counts.unknown++; continue; }
    if (finding.severity === "error") counts.blocking++;
  }
  return counts;
}

export function commentBody(env) {
  const { GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run, FLOWLENS_REVIEW_ID: key,
    FLOWLENS_HEAD: sha, FLOWLENS_COUNTS: data } = env;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo ?? "") || !/^\d+$/.test(run ?? "") ||
      !/^[a-z0-9_]{1,48}$/.test(key ?? "") || !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(sha ?? "")) {
    throw new Error("Invalid review context");
  }
  const marker = "<!-- flowlens:review:" + key + " -->";
  const heading = "### FlowLens · `" + key + "` · `" + sha.slice(0, 12) + "`";
  const rows = [marker, heading, ""];
  if (data === "invalid") {
    rows.push("**Review unavailable.** Check the workflow summary for input errors.");
  } else {
    const c = JSON.parse(data);
    if (!fields.every(k => Number.isSafeInteger(c[k]) && c[k] >= 0)) throw new Error("Invalid review counters");
    const status = c.blocking ? "Blocked" : c.warnings || c.unknown ? "Inconclusive"
      : c.cycles || c.routes || c.ambiguous ? "Review needed" : "Comparison complete";
    rows.push("**" + status + "**", "", "| Added | Removed | Modified |", "| ---: | ---: | ---: |",
      "| " + c.added + " | " + c.removed + " | " + c.modified + " |", "");
    if (c.warnings) rows.push("- Incomplete coverage · " + c.warnings + " import warnings");
    if (c.ambiguous) rows.push("- Ambiguous edge groups · " + c.ambiguous);
    if (c.cycles) rows.push("- New cyclic groups · " + c.cycles);
    if (c.routes) rows.push("- Unreachable required routes · " + c.routes);
    if (c.unknown) rows.push("- Inconclusive checks · " + c.unknown);
    if (c.blocking) rows.push("- Blocking violations · " + c.blocking);
  }
  const server = new URL(env.GITHUB_SERVER_URL);
  if (server.protocol !== "https:") throw new Error("Invalid server");
  rows.push("", "[View the workflow summary](" + server.origin + "/" + repo + "/actions/runs/" + run + ")");
  const body = rows.join("\n");
  if (Buffer.byteLength(body) > 2048) throw new Error("Comment too long");
  return { marker, body };
}

export async function publish(env, event, request = fetch) {
  try {
    return await update(env, event, request);
  } catch {
    // Never forward HTTP errors, tokens or untrusted response bodies into logs.
    return "summary-only";
  }
}

async function update(env, event, request) {
  const pr = event.pull_request;
  if (env.FLOWLENS_ENABLED !== "true" || env.GITHUB_EVENT_NAME !== "pull_request" ||
      !env.FLOWLENS_TOKEN || !pr || pr.head.repo?.full_name !== env.GITHUB_REPOSITORY ||
      pr.base.repo?.full_name !== env.GITHUB_REPOSITORY || pr.head.sha !== env.FLOWLENS_HEAD ||
      !Number.isSafeInteger(pr.number) || pr.number < 1) return "summary-only";
  const { marker, body } = commentBody(env);
  const endpoint = env.GITHUB_API_URL + "/repos/" + env.GITHUB_REPOSITORY;
  async function api(path, method = "GET") {
    const response = await request(endpoint + path, {
      method, redirect: "error", signal: AbortSignal.timeout(15000),
      headers: { authorization: "Bearer " + env.FLOWLENS_TOKEN, accept: "application/vnd.github+json",
        "content-type": "application/json" },
      body: method === "GET" ? undefined : JSON.stringify({ body }),
    });
    if (!response.ok) throw new Error("Comment API unavailable");
    if (method === "GET") return response.json();
  }

  const collection = "/issues/" + pr.number + "/comments";
  let existing;
  for (let page = 1; ; page++) {
    const comments = await api(collection + "?per_page=100&page=" + page);
    existing = comments.find(c => c.user?.login === "github-actions[bot]" && c.user.type === "Bot"
      && c.body?.startsWith(marker + "\n"));
    if (existing || comments.length < 100) break;
  }
  const live = await api("/pulls/" + pr.number);
  if (live.state !== "open" || live.head.sha !== pr.head.sha || live.base.sha !== pr.base.sha) return "stale";
  if (existing) {
    if (existing.body === body) return "unchanged";
    if (!Number.isSafeInteger(existing.id)) throw new Error("Invalid comment ID");
    await api("/issues/comments/" + existing.id, "PATCH");
    return "updated";
  }
  await api(collection, "POST");
  return "created";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = process.env;
  try {
    const event = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, "utf8"));
    const status = await publish(env, event);
    appendFileSync(env.GITHUB_STEP_SUMMARY, "FlowLens PR comment · " + status + "\n");
  } catch {
    appendFileSync(env.GITHUB_STEP_SUMMARY, "FlowLens could not publish a comment. See the review job summary.\n");
  }
}
