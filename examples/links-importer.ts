import type { GraphEdge, GraphImporter, GraphNode } from "../src/core";

// Teaching format, deliberately absent from the web app's default registry.
// First line: LINKS. Each remaining line: ID, or FROM TO [LABEL].
export const linksImporter: GraphImporter = {
  id: "links",
  detect: text => /^LINKS(?:\r?\n|$)/.test(text),
  parse(text, fileName) {
    if (!linksImporter.detect(text)) {
      return { ok: false, code: "invalid-input", line: 1, message: "Expected LINKS header.", warnings: [] };
    }
    const nodes = new Map<string, GraphNode>();
    const edges: GraphEdge[] = [];
    const counts = new Map<string, number>();
    const lines = text.split(/\r?\n/);
    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split(/\s+/);
      if (parts.length > 3 || !parts.every(part => /^[A-Za-z][A-Za-z0-9_]*$/.test(part))) {
        return { ok: false, code: "invalid-input", line: i + 1, message: "Expected ID or FROM TO [LABEL].", warnings: [] };
      }
      const [source, target, label] = parts;
      const sourceRef = { file: fileName, startLine: i + 1 };
      for (const id of parts.slice(0, 2)) {
        if (!nodes.has(id)) nodes.set(id, { id, label: id, kind: "node", sourceRef });
      }
      if (!target) continue;
      const key = source + "->" + target;
      const ordinal = counts.get(key) ?? 0;
      counts.set(key, ordinal + 1);
      edges.push({ id: key + "#" + ordinal, source, target, kind: "flow", directed: true, label, sourceRef });
    }
    return { warnings: [], doc: {
      schemaVersion: "1.1",
      meta: { sourceFormat: "links", generator: "flowlens-example", createdAt: new Date().toISOString(),
        diagramKind: "flow", identityStrategy: "source-id" },
      nodes: [...nodes.values()], edges,
    } };
  },
};
