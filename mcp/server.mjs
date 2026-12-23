import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { importGraph } from "../dist/core/flowlens.mjs";
import pkg from "../package.json" with { type: "json" };

const server = new McpServer({ name: "flowlens", version: pkg.version });
server.registerTool("graph_summary", {
  description: "Count nodes, edges and import warnings in inline Mermaid, DOT or IGM JSON.",
  inputSchema: { source: z.string().min(1).max(1_000_000) },
  annotations: { readOnlyHint: true, openWorldHint: false },
}, ({ source }) => {
  const result = importGraph(source);
  if (!result.ok) {
    return { isError: true, content: [{ type: "text", text: result.message }] };
  }
  const summary = {
    format: result.format,
    nodes: result.doc.nodes.length,
    edges: result.doc.edges.length,
    warnings: result.warnings.length,
  };
  return { structuredContent: summary, content: [{ type: "text", text: JSON.stringify(summary) }] };
});

// Parser errors can include fragments of the caller's input.
server.server.onerror = () => console.error("FlowLens MCP: invalid message or transport error");
await server.connect(new StdioServerTransport());
