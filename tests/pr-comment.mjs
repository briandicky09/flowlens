import assert from "node:assert/strict";
import { counters, commentBody, publish } from "../scripts/pr-comment.mjs";

const repo = { full_name: "test/flowlens" };
const pr = { number: 7, state: "open", base: { repo, sha: "a".repeat(40) }, head: { repo, sha: "b".repeat(40) } };
const event = { pull_request: pr };
const untrusted = "@team <script> \n```\nPRIVATE SOURCE";
const counts = counters({
  inputs: [{ warnings: [{ message: untrusted }] }],
  changes: [{ status: "added", after: { label: untrusted } }, { status: "removed" }],
  policy: { findings: [{ reason: "new-cycle", severity: "warn", nodes: [untrusted] },
    { reason: "unreachable", severity: "error" }] }, ambiguities: [],
});
const env = {
  FLOWLENS_ENABLED: "true", FLOWLENS_TOKEN: "testonly", FLOWLENS_REVIEW_ID: "orders",
  FLOWLENS_HEAD: pr.head.sha, FLOWLENS_COUNTS: JSON.stringify(counts),
  GITHUB_API_URL: "https://api.github.test", GITHUB_SERVER_URL: "https://github.test",
  GITHUB_REPOSITORY: repo.full_name, GITHUB_RUN_ID: "11", GITHUB_EVENT_NAME: "pull_request",
};
const { marker, body } = commentBody(env);
assert.match(body, /Blocked[\s\S]*Incomplete coverage/);
assert.doesNotMatch(body, /@team|PRIVATE SOURCE|<script>|testonly/);
assert.match(commentBody({ ...env, FLOWLENS_COUNTS: "invalid" }).body, /Review unavailable/);
assert.throws(() => commentBody({ ...env, FLOWLENS_REVIEW_ID: "orders\n@team" }));
assert.throws(() => commentBody({ ...env, FLOWLENS_COUNTS: JSON.stringify({ ...counts, added: untrusted }) }));
const max = Object.fromEntries(Object.keys(counts).map(k => [k, Number.MAX_SAFE_INTEGER]));
assert.ok(Buffer.byteLength(commentBody({ ...env, FLOWLENS_COUNTS: JSON.stringify(max) }).body) <= 2048);

const bot = { type: "Bot", login: "github-actions[bot]" };
const comments = Array.from({ length: 100 }, () => ({ user: { login: "alice", type: "User" }, body }));
comments.push({ user: bot, body: "<!-- flowlens:review:other -->\nExisting" });
const writes = [];
let calls = 0;
let live = pr;
const bad = [];
async function api(url, options) {
  calls++;
  const { method, headers } = options;
  const prefix = env.GITHUB_API_URL + "/repos/test/flowlens";
  if (!url.startsWith(prefix) || headers.authorization !== "Bearer testonly" || options.redirect !== "error") bad.push(url);
  const path = url.slice(prefix.length);
  if (method === "GET") {
    if (path === "/pulls/7") return Response.json(live);
    const page = Number(new URL(url).searchParams.get("page"));
    if (!path.startsWith("/issues/7/comments?per_page=100&page=") || page > 2) throw Error("Bad page");
    return Response.json(comments.slice((page - 1) * 100, page * 100));
  }
  writes.push([method, path]);
  const { body } = JSON.parse(options.body);
  if (method === "POST") comments.push({ id: 901, user: bot, body });
  else comments.at(-1).body = body;
  return Response.json({});
}
for (const override of [{FLOWLENS_ENABLED:"false"}, {FLOWLENS_TOKEN:""}, {GITHUB_EVENT_NAME:"push"}]) {
  assert.equal(await publish({ ...env, ...override }, event, api), "summary-only");
}
const fork = { ...pr, head: { ...pr.head, repo: { full_name: "fork/flowlens" } } };
assert.equal(await publish(env, { pull_request: fork }, api), "summary-only");
assert.equal(calls, 0);
assert.equal(await publish(env, event, api), "created");
assert.equal(await publish(env, event, api), "unchanged");
assert.equal(await publish({ ...env, GITHUB_RUN_ID: "12" }, event, api), "updated");
assert.ok(comments.at(-1).body.startsWith(marker));
assert.match(comments.at(-1).body, /runs\/12/);
assert.deepEqual(writes, [["POST", "/issues/7/comments"], ["PATCH", "/issues/comments/901"]]);
assert.equal(await publish(env, event, (url, opts) => opts.method === "GET"
  ? api(url, opts) : new Response(null, { status: 403 })), "summary-only");
assert.equal(await publish(env, event, () => { throw Error("testonly"); }), "summary-only");
live = { ...pr, head: { sha: "c".repeat(40) } };
assert.equal(await publish(env, event, api), "stale");
assert.equal(writes.length, 2);
assert.deepEqual(bad, []);
console.log("PR comments passed for pagination, ownership, create/update, forks, denied writes and stale runs");
