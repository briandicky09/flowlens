import { dotImporter } from "./dot";
import { igmJsonImporter } from "./igm-json";
import { createImporter, type GraphImporter } from "./importer";
import { parseFrontmatter } from "./frontmatter";
import { parseMermaid } from "./mermaid-parser";
import { parseSequence } from "./sequence-parser";
import { parseState } from "./state-parser";
import { parseClass } from "./class-parser";
import type { ParseResult } from "./parser-types";

// Match complete declarations only. A headerless edge such as "pie --> B"
// still belongs to the flowchart parser.
const unsupportedHeaders = new Set([
  "gantt", "erDiagram", "journey", "mindmap", "timeline", "gitGraph",
  "quadrantChart", "requirementDiagram", "zenuml", "C4Context", "C4Container",
  "C4Component", "C4Dynamic", "C4Deployment",
]);

function isUnsupported(header: string): boolean {
  const declaration = header.replace(/;$/, "").trimEnd();
  return unsupportedHeaders.has(declaration)
    || /^pie(?:\s+showData)?(?:\s+title\b.*)?$/.test(declaration)
    || /^(?:architecture|block|kanban|packet|radar|sankey|treemap|xychart)(?:-beta)?$/.test(declaration);
}

function firstStatement(text: string) {
  const lines = text.split(/\r?\n/);
  const start = parseFrontmatter(lines)?.endLine ?? 0;
  for (let i = start; i < lines.length; i++) {
    const header = lines[i].split("%%", 1)[0].trim();
    if (header) return { header, line: i + 1 };
  }
  return { header: "", line: 1 };
}

function selectParser(header: string) {
  if (/^sequenceDiagram\b/.test(header)) return parseSequence;
  if (/^stateDiagram(?:-v2)?\b/.test(header)) return parseState;
  if (/^classDiagram(?:-v2)?\b/.test(header)) return parseClass;
  if (/^(?:flowchart|graph)\b/.test(header)) return parseMermaid;
}

export const mermaidImporter: GraphImporter = {
  id: "mermaid",
  detect(text) {
    const { header } = firstStatement(text);
    // Both languages use "graph". A braced DOT declaration must not
    // be interpreted as a headerless or partially parsed Mermaid diagram.
    if (/^graph\b/.test(header) && dotImporter.detect(text)) return false;
    return !!selectParser(header) || isUnsupported(header);
  },
  parse(text, fileName) {
    const { header, line } = firstStatement(text);
    if (isUnsupported(header)) {
      return { ok: false, code: "unsupported-input", line, warnings: [],
        message: `Unsupported Mermaid diagram: ${header}` };
    }
    // Keep the full source so offsets and frontmatter survive dispatch.
    const parser = selectParser(header) ?? parseMermaid;
    return parser(text, fileName);
  },
};

export const importGraph = createImporter([mermaidImporter, igmJsonImporter, dotImporter], "mermaid");

/** Compatibility for Mermaid-only callers using the original warnings-only API. */
export function parseSource(text: string): ParseResult {
  const parsed = mermaidImporter.parse(text, "inline");
  if (!("ok" in parsed)) return parsed;
  return { doc: parseMermaid("").doc, warnings: [{ line: parsed.line ?? 1, message: parsed.message }] };
}
