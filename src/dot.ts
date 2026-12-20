import { version } from "../package.json";
import type { GraphImporter } from "./importer";
import type { GraphEdge, GraphNode } from "./graph-model";
import type { ParseWarning } from "./parser-types";

interface Token {
  kind: "id" | "quoted" | "symbol" | "end";
  value: string;
  line: number;
}

class DotError extends Error {
  constructor(readonly line: number, message: string) { super(message); }
}

// Tokenize before interpreting punctuation. Braces, colons and comment markers
// inside quoted strings are literal, including when skipping a subgraph.
function* tokens(text: string): Generator<Token> {
  const pattern = /\s+|\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:[^"\\]|\\[\s\S])*"|->|--|[a-zA-Z_\u0080-\uffff][\w\u0080-\uffff]*|-?(?:\.\d+|\d+(?:\.\d*)?)|./g;
  let line = 1;
  for (const match of text.replace(/\r\n?/g, "\n").matchAll(pattern)) {
    const raw = match[0];
    const start = line;
    line += raw.split("\n").length - 1;
    if (/^(?:\s|\/\/|\/\*|#)/.test(raw)) continue;
    if (raw.startsWith('"') && raw.length > 1) {
      const value = raw.slice(1, -1).replace(/\\(["\\\n])/g, (_, c) => c === "\n" ? "" : c);
      yield { kind: "quoted", value, line: start };
    } else {
      const kind = /^[a-zA-Z_\u0080-\uffff]|^-?[.\d]/.test(raw) ? "id" : "symbol";
      yield { kind, value: raw, line: start };
    }
  }
  yield { kind: "end", value: "", line };
}

function is(token: Token, value: string) {
  return token.kind !== "quoted" && token.value.toLowerCase() === value;
}

// Distinguish Graphviz "graph G { ... }" from Mermaid "graph LR".
export function detectDot(text: string): boolean {
  const input = tokens(text);
  const next = (): Token => input.next().value;
  let first = next();
  if (is(first, "strict")) first = next();
  if (is(first, "digraph")) return !is(next(), "--");
  if (!is(first, "graph")) return false;
  const name = next();
  return is(name, "{") || (name.kind !== "end" && is(next(), "{"));
}

function parseDot(text: string, file: string): ReturnType<GraphImporter["parse"]> {
  const input = tokens(text);
  const warnings: ParseWarning[] = [];
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const firstEdges = new Map<string, GraphEdge>();
  const counts = new Map<string, number>();
  let token: Token = input.next().value;

  function take() {
    const current = token;
    if (current.kind === "end") throw new DotError(current.line, "Unexpected end of DOT input.");
    token = input.next().value;
    return current;
  }
  function accept(value: string) {
    if (!is(token, value)) return false;
    take();
    return true;
  }
  function expect(value: string) {
    if (!accept(value)) throw new DotError(token.line, `Expected '${value}' in DOT input.`);
  }
  function identifier() {
    if (token.kind !== "quoted" && (token.kind !== "id" || /^(strict|digraph|graph|node|edge|subgraph)$/i.test(token.value))) {
      throw new DotError(token.line, "Expected a DOT identifier or a quoted string.");
    }
    return take();
  }
  function attributes() {
    let label: string | undefined;
    while (accept("[")) {
      while (!accept("]")) {
        const key = identifier();
        expect("=");
        const value = identifier().value;
        if (key.value === "label") label = value;
        else warnings.push({ line: key.line, message: `Ignored DOT attribute "${key.value}".` });
        if (!accept(",")) accept(";");
      }
    }
    return label;
  }
  function endpoint(): Token | null {
    const line = token.line;
    if (is(token, "subgraph") || is(token, "{")) {
      if (accept("subgraph") && !is(token, "{")) identifier();
      expect("{");
      let depth = 1;
      while (depth) {
        const part = take();
        if (is(part, "{")) depth++;
        if (is(part, "}")) depth--;
      }
      warnings.push({ line, message: "Skipped DOT subgraph and any connected statement." });
      return null;
    }
    const id = identifier();
    if (accept(":")) {
      identifier();
      if (accept(":")) identifier();
      warnings.push({ line, message: "Skipped DOT statement with a port." });
      return null;
    }
    return id;
  }

  try {
    const strict = accept("strict");
    if (is(token, "graph")) {
      return { ok: false, code: "unsupported-input", line: token.line, warnings,
        message: "Undirected DOT is unsupported. Use digraph with directed edges." };
    }
    expect("digraph");
    const title = is(token, "{") ? undefined : identifier().value;
    expect("{");
    while (!accept("}")) {
      if (accept(";")) continue;
      const line = token.line;
      if (accept("node") || accept("edge") || accept("graph")) {
        if (!is(token, "[")) throw new DotError(line, "Expected a DOT attribute list.");
        attributes();
        warnings.push({ line, message: "Ignored DOT default attributes." });
        continue;
      }
      const chain = [endpoint()];
      if (accept("=")) {
        identifier();
        warnings.push({ line, message: "Ignored DOT graph assignment." });
        continue;
      }
      while (accept("->")) chain.push(endpoint());
      if (is(token, "--")) throw new DotError(token.line, "Use -> for directed DOT edges.");
      const label = attributes();
      // Commit only complete statements. Unsupported endpoints invalidate the whole chain.
      const parts = chain.filter((part): part is Token => part !== null);
      if (parts.length !== chain.length) continue;
      for (const part of parts) {
        const id = part.value;
        if (!nodes.has(id)) nodes.set(id, { id, label: id, kind: "node", sourceRef: { file, startLine: part.line } });
        if (parts.length === 1 && label !== undefined) nodes.get(id)!.label = label;
      }
      for (let i = 1; i < parts.length; i++) {
        const source = parts[i - 1].value;
        const target = parts[i].value;
        const key = JSON.stringify([source, target]);
        const previous = firstEdges.get(key);
        if (strict && previous) {
          if (label !== undefined) previous.label = label;
          continue;
        }
        const ordinal = counts.get(key) ?? 0;
        counts.set(key, ordinal + 1);
        const edge: GraphEdge = {
          id: `${source}->${target}#${ordinal}`, source, target, kind: "flow", directed: true,
          ...(label === undefined ? {} : { label }), sourceRef: { file, startLine: parts[i - 1].line },
        };
        edges.push(edge);
        if (strict) firstEdges.set(key, edge);
      }
    }
    if (token.kind !== "end") throw new DotError(token.line, "Expected a single DOT graph.");
    // Quoted node IDs can themselves look like generated edge IDs.
    const used = new Set(nodes.keys());
    for (const edge of edges) {
      while (used.has(edge.id)) edge.id = "edge:" + edge.id;
      used.add(edge.id);
    }
    return { warnings, doc: {
      schemaVersion: "1.1",
      meta: { sourceFormat: "dot", generator: `flowlens-dot@${version}`, createdAt: new Date().toISOString(),
        identityStrategy: "source-id", diagramKind: "flow", title },
      nodes: [...nodes.values()], edges,
    } };
  } catch (error) {
    if (!(error instanceof DotError)) throw error;
    return { ok: false, code: "invalid-input", message: error.message, line: error.line, warnings };
  }
}

export const dotImporter: GraphImporter = { id: "dot", detect: detectDot, parse: parseDot };
