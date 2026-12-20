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

/** Inspect the first statement, but keep the original text for source positions. */
export function parseSource(text: string): ParseResult {
  const lines = text.split(/\r?\n/);
  const start = parseFrontmatter(lines)?.endLine ?? 0;
  for (let i = start; i < lines.length; i++) {
    const header = lines[i].split("%%", 1)[0].trim();
    if (!header) continue;
    if (/^sequenceDiagram\b/.test(header)) return parseSequence(text);
    if (/^stateDiagram(?:-v2)?\b/.test(header)) return parseState(text);
    if (/^classDiagram(?:-v2)?\b/.test(header)) return parseClass(text);
    if (isUnsupported(header)) {
      const { doc } = parseMermaid("");
      return { doc, warnings: [{ line: i + 1, message: `Unsupported Mermaid diagram: ${header}` }] };
    }
    break;
  }
  return parseMermaid(text);
}
