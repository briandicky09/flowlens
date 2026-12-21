/**
 * Mermaid flowchart -> Intermediate Graph Model (IGM) parser.
 *
 * Hand-written, zero-dependency. Deliberately does NOT use mermaid's
 * own parser: it drags in DOM dependencies, exposes unstable internals,
 * and loses line numbers - which we need for sourceRef.
 *
 * Supported subset (v1):
 * - `flowchart`/`graph` header with direction (TB/TD/BT/LR/RL)
 * - Node shapes: [rect] (rounded) ((circle)) ([stadium]) [[subroutine]]
 *   [(cylinder)] {rhombus} {{hexagon}} >asymmetric], quoted labels
 * - Edges: --> --- -.-> ==> with |label| or inline `-- text -->` labels,
 *   chains (A --> B --> C), fan-out/in with `&` (A & B --> C)
 * - Nested subgraphs -> compound nodes (kind "container")
 * - Comments (%%), statement separators (;)
 * - Newer unified shape syntax `id@{ shape: ..., label: "..." }` as a
 *   standalone declaration line: the `label:` is extracted (falling
 *   back to the id when absent); `shape:` is intentionally NOT mapped
 *   to a NodeKind - mermaid ships dozens of shape names and chasing
 *   that vocabulary is a tarpit, so these nodes get kind "node"
 *
 * Tolerated but skipped: classDef, class, style, linkStyle, click,
 * direction-in-subgraph. Unknown lines produce warnings, never errors.
 */

import { version } from "../package.json";
import type {
  GraphNode,
  GraphEdge,
  NodeKind,
  EdgeKind,
  LayoutHints,
} from "./graph-model";
import type { ParseResult, ParseWarning } from "./parser-types";
import { parseFrontmatter } from "./frontmatter";

export type { ParseResult, ParseWarning };

const GENERATOR = `flowlens-mermaid-parser@${version}`;

/* ------------------------------------------------------------------ */
/* Shape tables                                                        */
/* ------------------------------------------------------------------ */

interface ShapeDef {
  open: string;
  close: string;
  kind: NodeKind;
}

/** Order matters: longest openers first so `[[` wins over `[`. */
const SHAPES: ShapeDef[] = [
  { open: "([", close: "])", kind: "node" }, // stadium
  { open: "[[", close: "]]", kind: "process" }, // subroutine
  { open: "[(", close: ")]", kind: "datastore" }, // cylinder
  { open: "((", close: "))", kind: "node" }, // circle
  { open: "{{", close: "}}", kind: "decision" }, // hexagon
  { open: "[", close: "]", kind: "process" }, // rectangle
  { open: "(", close: ")", kind: "process" }, // rounded
  { open: "{", close: "}", kind: "decision" }, // rhombus
  { open: ">", close: "]", kind: "node" }, // asymmetric
];

const SKIP_PREFIXES = [
  "classDef",
  "class ",
  "style ",
  "linkStyle",
  "click ",
  "direction ",
  "accTitle",
  "accDescr",
];

/* ------------------------------------------------------------------ */
/* Parser                                                              */
/* ------------------------------------------------------------------ */

export function parseMermaid(
  source: string,
  fileName: string = "inline"
): ParseResult {
  const warnings: ParseWarning[] = [];
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeOrdinals = new Map<string, number>();
  const subgraphStack: string[] = [];
  let synthCounter = 0;

  let direction: LayoutHints["direction"] | undefined;
  let sawHeader = false;

  const lines = source.split(/\r?\n/);
  const fm = parseFrontmatter(lines);

  for (let i = fm?.endLine ?? 0; i < lines.length; i++) {
    const lineNo = i + 1;
    // Strip comments, then trim. (%% only starts a comment at top level;
    // labels containing %% are rare enough to ignore in v1.)
    const raw = lines[i];
    const commentIdx = raw.indexOf("%%");
    const line = (commentIdx >= 0 ? raw.slice(0, commentIdx) : raw).trim();
    if (!line) continue;

    // Header
    const header = line.match(/^(flowchart|graph)\b\s*(TB|TD|BT|LR|RL)?/i);
    if (header && !sawHeader) {
      sawHeader = true;
      const d = header[2]?.toUpperCase();
      direction = d === "TD" ? "TB" : (d as LayoutHints["direction"]);
      continue;
    }

    // Subgraph open / close
    const sub = line.match(/^subgraph\s+(.+)$/);
    if (sub) {
      const containerId = openSubgraph(sub[1].trim(), lineNo);
      subgraphStack.push(containerId);
      continue;
    }
    if (/^end$/i.test(line)) {
      if (subgraphStack.pop() === undefined) {
        warnings.push({ line: lineNo, message: "`end` without open subgraph" });
      }
      continue;
    }

    // Known-but-ignored statements
    if (SKIP_PREFIXES.some((p) => line.startsWith(p))) continue;

    // Newer unified shape syntax: `id@{ shape: x, label: "y" }` as a
    // standalone line. Only the label is extracted - see file header.
    const shapeDecl = line.match(/^([\w.-]+)@\{([^}]*)\}$/);
    if (shapeDecl) {
      const label = shapeDecl[2].match(/label:\s*"([^"]*)"/)?.[1];
      upsertNode({ id: shapeDecl[1], label }, lineNo);
      continue;
    }

    // Everything else: node/edge statements, possibly ;-separated
    for (const stmt of splitStatements(line)) {
      try {
        parseStatement(stmt, lineNo);
      } catch (e) {
        warnings.push({
          line: lineNo,
          message: `Skipped unparseable statement "${stmt}": ${(e as Error).message}`,
        });
      }
    }
  }

  if (!sawHeader) {
    warnings.push({
      line: 1,
      message: "No `flowchart`/`graph` header found; parsed as headerless flowchart",
    });
  }

  return {
    doc: {
      schemaVersion: "1.1",
      meta: {
        sourceFormat: "mermaid-flowchart",
        generator: GENERATOR,
        createdAt: new Date().toISOString(),
        identityStrategy: "source-id",
        diagramKind: "flow",
      },
      nodes: [...nodes.values()],
      edges,
      layoutHints: direction
        ? { direction, preferredLayout: "layered" }
        : { preferredLayout: "layered" },
    },
    warnings,
  };

  /* ---------------- helpers (closures over parser state) ------------- */

  function openSubgraph(decl: string, lineNo: number): string {
    // Forms: `subgraph id`, `subgraph id [Title]`, `subgraph "Title"`
    let id: string;
    let label: string;
    const withTitle = decl.match(/^([\w.-]+)\s*\[(.+)\]$/);
    if (withTitle) {
      id = withTitle[1];
      label = stripQuotes(withTitle[2]);
    } else if (/^".+"$/.test(decl)) {
      label = stripQuotes(decl);
      id = `sg_${++synthCounter}_${slug(label)}`;
    } else if (/^[\w.-]+$/.test(decl)) {
      id = decl;
      label = decl;
    } else {
      label = decl;
      id = `sg_${++synthCounter}_${slug(label)}`;
    }

    const existing = nodes.get(id);
    if (existing) {
      existing.kind = "container";
      existing.label = label;
    } else {
      nodes.set(id, {
        id,
        label,
        kind: "container",
        parent: subgraphStack.at(-1),
        sourceRef: { file: fileName, startLine: lineNo },
      });
    }
    return id;
  }

  function parseStatement(stmt: string, lineNo: number): void {
    const s = new Scanner(stmt);
    // Validate the entire statement before changing labels, nodes or edge ordinals.
    const groups = [parseNodeGroup(s)];
    const links: ScannedEdge[] = [];
    if (groups[0].length === 0) throw new Error("expected node");

    while (!s.eof()) {
      const edge = s.matchEdge();
      if (!edge) {
        if (s.rest().trim()) throw new Error(`unexpected input at "${s.rest()}"`);
        break;
      }
      const right = parseNodeGroup(s);
      if (right.length === 0) throw new Error("edge without target node");

      groups.push(right);
      links.push(edge);
    }
    for (const group of groups) {
      for (const node of group) upsertNode(node, lineNo);
    }
    links.forEach((edge, i) => {
      for (const src of groups[i]) {
        for (const dst of groups[i + 1]) addEdge(src.id, dst.id, edge, lineNo);
      }
    });
  }

  function parseNodeGroup(s: Scanner) {
    const nodes = [];
    for (;;) {
      const node = s.matchNode();
      if (!node) {
        if (nodes.length) throw new Error("expected node after &");
        break;
      }
      nodes.push(node);
      if (!s.matchAmp()) break;
    }
    return nodes;
  }

  function upsertNode(
    n: { id: string; label?: string; kind?: NodeKind },
    lineNo: number
  ): string {
    const existing = nodes.get(n.id);
    if (existing) {
      // A later declaration with an explicit shape upgrades a bare reference,
      // but never downgrades a container.
      if (n.label !== undefined && existing.kind !== "container") {
        existing.label = n.label;
        existing.kind = n.kind ?? existing.kind;
      }
      return n.id;
    }
    nodes.set(n.id, {
      id: n.id,
      label: n.label ?? n.id,
      kind: n.kind ?? "node",
      parent: subgraphStack.at(-1),
      sourceRef: { file: fileName, startLine: lineNo },
    });
    return n.id;
  }

  function addEdge(
    source: string,
    target: string,
    e: ScannedEdge,
    lineNo: number
  ): void {
    const key = `${source}->${target}`;
    const ordinal = edgeOrdinals.get(key) ?? 0;
    edgeOrdinals.set(key, ordinal + 1);
    edges.push({
      id: `${key}#${ordinal}`,
      source,
      target,
      label: e.label,
      kind: e.kind,
      directed: e.directed,
      sourceRef: { file: fileName, startLine: lineNo },
    });
  }
}

/* ------------------------------------------------------------------ */
/* Scanner: tokenizes one statement                                    */
/* ------------------------------------------------------------------ */

interface ScannedEdge {
  kind: EdgeKind;
  directed: boolean;
  label?: string;
}

class Scanner {
  private pos = 0;
  constructor(private readonly text: string) {}

  eof(): boolean {
    this.skipWs();
    return this.pos >= this.text.length;
  }

  rest(): string {
    return this.text.slice(this.pos);
  }

  private skipWs(): void {
    while (this.pos < this.text.length && /\s/.test(this.text[this.pos])) this.pos++;
  }

  matchAmp(): boolean {
    this.skipWs();
    if (this.text[this.pos] === "&") {
      this.pos++;
      return true;
    }
    return false;
  }

  matchNode(): { id: string; label?: string; kind?: NodeKind } | null {
    this.skipWs();
    // Deliberately excludes "-" (unlike the subgraph/@{} id matchers):
    // an id token sitting directly against an edge with no space, e.g.
    // `A-->B`, would otherwise greedily eat the arrow's dashes before
    // matchEdge() ever sees them.
    const idMatch = this.rest().match(/^[\w.]+/);
    if (!idMatch) return null;
    const id = idMatch[0];
    this.pos += id.length;

    for (const shape of SHAPES) {
      if (this.rest().startsWith(shape.open)) {
        const start = this.pos + shape.open.length;
        const closeIdx = this.text.indexOf(shape.close, start);
        if (closeIdx < 0) throw new Error(`unclosed "${shape.open}" on node "${id}"`);
        const label = stripQuotes(this.text.slice(start, closeIdx).trim());
        this.pos = closeIdx + shape.close.length;
        return { id, label, kind: shape.kind };
      }
    }
    return { id }; // bare reference
  }

  matchEdge(): ScannedEdge | null {
    this.skipWs();

    // Inline-text forms: `-- text -->`, `-. text .->`, `== text ==>`
    const inline =
      this.rest().match(/^--\s+([^-](?:[^-]|-(?!-))*?)\s*-{2,}(>|o|x)?/) ??
      this.rest().match(/^-\.\s+([^.]+?)\s*\.-+(>|o|x)?/) ??
      this.rest().match(/^==\s+([^=]+?)\s*={2,}(>|o|x)?/);
    if (inline) {
      this.pos += inline[0].length;
      const style = inline[0].includes(".") ? "dotted" : "solid";
      return {
        kind: style === "dotted" ? "async" : "flow",
        directed: !!inline[2],
        label: stripQuotes(inline[1].trim()),
      };
    }

    // Compact forms: `-->`, `---`, `-.->`, `==>`, optionally `<` prefixed
    const compact = this.rest().match(/^(<)?([-.=]{2,})(>|o|x)?/);
    if (!compact) return null;
    const run = compact[2];
    // Guard against matching `--` inside something odd: require line chars
    if (!/[-=]/.test(run)) return null;
    this.pos += compact[0].length;

    const edge: ScannedEdge = {
      kind: run.includes(".") ? "async" : "flow",
      directed: !!(compact[1] || compact[3]),
    };

    // Optional |label|
    this.skipWs();
    const label = this.rest().match(/^\|([^|]*)\|/);
    if (label) {
      this.pos += label[0].length;
      edge.label = stripQuotes(label[1].trim());
    }
    return edge;
  }
}

/* ------------------------------------------------------------------ */
/* Small utilities                                                     */
/* ------------------------------------------------------------------ */

function stripQuotes(s: string): string {
  return /^".*"$/.test(s) ? s.slice(1, -1) : s;
}

function slug(s: string): string {
  return s.toLowerCase().replace(/[^\w]+/g, "_").slice(0, 24);
}

/** Bracket-aware split on `;` so labels containing `;` survive. */
function splitStatements(line: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of line) {
    if ("[({".includes(ch)) depth++;
    else if ("])}".includes(ch)) depth = Math.max(0, depth - 1);
    if (ch === ";" && depth === 0) {
      if (cur.trim()) out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
