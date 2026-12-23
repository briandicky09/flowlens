import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

const args = ["mcp/server.mjs"];
const client = new Client({ name: "flowlens-test", version: "1" });
try {
  await client.connect(new StdioClientTransport({ command: process.execPath, args }));
  assert.equal(client.getServerVersion().name, "flowlens");
  assert.ok((await client.listTools()).tools.some(tool => tool.name === "graph_summary"));
  const summarize = source => client.callTool({ name: "graph_summary", arguments: { source } });
  assert.equal((await summarize(42)).isError, true);
  assert.equal((await summarize("gantt")).isError, true);
  const result = await summarize("flowchart LR\nA --> B");
  assert.deepEqual(result.structuredContent, { format: "mermaid", nodes: 2, edges: 1, warnings: 0 });
} finally {
  await client.close();
}

// Send broken frames directly, then check recovery and clean exit on EOF.
const child = spawn(process.execPath, args, { timeout: 10000 });
let stdout = "", stderr = "";
child.stdout.setEncoding("utf8").on("data", chunk => stdout += chunk);
child.stderr.setEncoding("utf8").on("data", chunk => stderr += chunk);
const closed = once(child, "close");
child.stdin.end('{"private-input"\n{}\n{"jsonrpc":"2.0","id":7,"method":"ping"}\n');
assert.deepEqual(await closed, [0, null]);
assert.match(stderr, /FlowLens MCP/);
assert.doesNotMatch(stderr, /private-input/);
assert.deepEqual(JSON.parse(stdout), { jsonrpc: "2.0", id: 7, result: {} });
console.log("MCP stdio tests passed");
