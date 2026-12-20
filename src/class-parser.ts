/**
 * Mermaid class diagram -> Intermediate Graph Model (IGM) parser.
 *
 * Hand-written, zero-dependency, mirrors mermaid-parser.ts conventions
 * (warnings-never-errors, sourceRef line numbers, no DOM deps).
 *
 * Supported subset (v1):
 * - `classDiagram`/`classDiagram-v2` header, `direction` directive
 * - `class Name`, `class Name["Label"]`, and `class Name { ... }` with
 *   members and a `<<stereotype>>` line. Members go in
 *   ext["class.members"], never in the label. `<<interface>>` sets
 *   kind "interface"; any other stereotype (abstract, enumeration,
 *   service, ...) becomes a tag instead of inventing a new NodeKind
 * - `namespace Name { ... }` / `namespace Name["Label"] { ... }`,
 *   nestable, groups classes into a compound container exactly like
 *   flowchart subgraphs and state composite states
 * - Colon-form member declarations (`Name : +field`) outside a body,
 *   implicitly creating the class like the sequence parser's implicit
 *   participants
 * - Relationships: mermaid lets either end carry the relationship
 *   marker (`<|--` and `--|>` are the same relationship, mirrored) -
 *   so classification is marker-position-based, not token-based.
 *   The angle-bracket-pipe marker means inheritance (also covers
 *   realization on a dashed line), a star means composition, a
 *   lowercase o means aggregation, and a bare angle bracket means
 *   association (or dependency if the line is dashed instead of
 *   solid); no marker at all means an undirected association.
 *   Inheritance/realization ALWAYS point child/implementer ->
 *   parent/interface regardless of which side carries the marker or
 *   which side it's written on - this is the one direction flip;
 *   for composition/aggregation the marked end is always the "whole"
 *   and the other end the "part"; for association/dependency the
 *   marked end is always the arrowhead's target
 * - `classDef`/`class <ids> <style>` styling directives and a
 *   `:::style` suffix on any class token: skipped/stripped, same
 *   semantics-not-visuals stance as the flowchart parser
 * - Leading YAML frontmatter (`--- ... ---`), comments (%%),
 *   single-line `note`/`note for` statements: tolerated but skipped
 *
 * Deferred (documented gap, not silently mis-parsed): multiplicity/
 * cardinality annotations (`"1" --> "many"`), generics (`Shape~T~`),
 * backtick-quoted class names, and lollipop interface notation
 * (`Class --() Interface`) fall through to the unparseable-line
 * warning rather than being guessed at.
 *
 * Unknown lines produce warnings, never errors.
 */

import { version } from "../package.json";
import type { GraphNode, GraphEdge, NodeKind, EdgeKind } from "./graph-model";
import type { ParseResult, ParseWarning } from "./parser-types";
import { parseFrontmatter } from "./frontmatter";

export type { ParseResult, ParseWarning };

const GENERATOR = `flowlens-class-parser@${version}`;

const HEADER = /^classDiagram(?:-v2)?\b/;
const DIRECTION = /^direction\s+(TB|BT|LR|RL)$/i;
const NOTE = /^note\b/i;
const NAMESPACE_OPEN = /^namespace\s+([\w.]+)(?:\["([^"]+)"\])?\s*\{$/;
const CLASS_OPEN = /^class\s+([\w.]+)(?:\["([^"]+)"\])?\s*\{$/;
const CLASS_DECL = /^class\s+([\w.]+)(?:\["([^"]+)"\])?$/;
const CLOSE_BRACE = /^\}$/;
const STEREOTYPE = /^<<(\w+)>>$/;
const MEMBER_COLON = /^([\w.]+)\s*:\s*(.+)$/;

// Left marker tried longest-first ("<|" before "<"); right marker order
// doesn't matter since "|>"/"*"/"o"/">" start with distinct characters.
const RELATION_LINE =
  /^([\w.]+)\s*(<\||\*|o|<)?(--|\.\.)(\|>|\*|o|>)?\s*([\w.]+)\s*(?::\s*(.*))?$/;

interface Relation {
  source: string;
  target: string;
  kind: EdgeKind;
  directed: boolean;
  label?: string;
}

function classifyRelation(
  left: string,
  leftMarker: string | undefined,
  lineStyle: string,
  rightMarker: string | undefined,
  right: string,
  label: string | undefined
): Relation {
  if (leftMarker === "<|" || rightMarker === "|>") {
    const parent = leftMarker === "<|" ? left : right;
    const child = leftMarker === "<|" ? right : left;
    return { source: child, target: parent, kind: "inheritance", directed: true, label };
  }
  if (leftMarker === "*" || rightMarker === "*") {
    const whole = leftMarker === "*" ? left : right;
    const part = leftMarker === "*" ? right : left;
    return { source: whole, target: part, kind: "composition", directed: true, label };
  }
  if (leftMarker === "o" || rightMarker === "o") {
    const whole = leftMarker === "o" ? left : right;
    const part = leftMarker === "o" ? right : left;
    return { source: whole, target: part, kind: "aggregation", directed: true, label };
  }
  if (leftMarker === "<" || rightMarker === ">") {
    const kind: EdgeKind = lineStyle === ".." ? "dependency" : "association";
    return leftMarker === "<"
      ? { source: right, target: left, kind, directed: true, label }
      : { source: left, target: right, kind, directed: true, label };
  }
  return { source: left, target: right, kind: "association", directed: false, label };
}

export function parseClass(
  source: string,
  fileName: string = "inline"
): ParseResult {
  const warnings: ParseWarning[] = [];
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeOrdinals = new Map<string, number>();
  let direction: "TB" | "BT" | "LR" | "RL" | undefined;
  let sawHeader = false;

  const namespaceStack: string[] = [];
  let openClassId: string | null = null;
  let openClassMembers: string[] = [];
  let openClassKind: NodeKind = "class";
  let openClassTags: string[] = [];

  const lines = source.split(/\r?\n/);
  const fm = parseFrontmatter(lines);

  for (let i = fm?.endLine ?? 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const commentIdx = raw.indexOf("%%");
    const line = (commentIdx >= 0 ? raw.slice(0, commentIdx) : raw)
      .replace(/:::[\w-]+/g, "")
      .trim();
    if (!line) continue;

    if (openClassId !== null) {
      if (CLOSE_BRACE.test(line)) {
        commitClassBody();
        continue;
      }
      const stereo = line.match(STEREOTYPE);
      if (stereo) {
        const s = stereo[1].toLowerCase();
        if (s === "interface") openClassKind = "interface";
        else openClassTags.push(s);
        continue;
      }
      openClassMembers.push(line);
      continue;
    }

    if (HEADER.test(line)) {
      sawHeader = true;
      continue;
    }
    const dir = line.match(DIRECTION);
    if (dir) {
      direction = dir[1].toUpperCase() as typeof direction;
      continue;
    }
    if (NOTE.test(line)) continue;
    if (/^classDef\b/.test(line)) continue;

    const nsOpen = line.match(NAMESPACE_OPEN);
    if (nsOpen) {
      const id = nsOpen[1];
      const label = nsOpen[2]?.trim() ?? id;
      upsertContainer(id, label, lineNo);
      namespaceStack.push(id);
      continue;
    }

    const open = line.match(CLASS_OPEN);
    if (open) {
      openClassId = open[1];
      openClassMembers = [];
      openClassKind = "class";
      openClassTags = [];
      upsertClass(openClassId, open[2]?.trim(), lineNo);
      continue;
    }
    if (CLOSE_BRACE.test(line)) {
      if (namespaceStack.pop() === undefined) {
        warnings.push({ line: lineNo, message: "`}` without open `class {` or `namespace {`" });
      }
      continue;
    }
    const decl = line.match(CLASS_DECL);
    if (decl) {
      upsertClass(decl[1], decl[2]?.trim(), lineNo);
      continue;
    }

    const rel = line.match(RELATION_LINE);
    if (rel) {
      const [, left, leftMarker, lineStyle, rightMarker, right, label] = rel;
      upsertClass(left, undefined, lineNo);
      upsertClass(right, undefined, lineNo);
      const r = classifyRelation(left, leftMarker, lineStyle, rightMarker, right, label?.trim());
      const key = `${r.source}->${r.target}`;
      const ordinal = edgeOrdinals.get(key) ?? 0;
      edgeOrdinals.set(key, ordinal + 1);
      edges.push({
        id: `${key}#${ordinal}`,
        source: r.source,
        target: r.target,
        label: r.label || undefined,
        kind: r.kind,
        directed: r.directed,
        sourceRef: { file: fileName, startLine: lineNo },
      });
      continue;
    }

    const member = line.match(MEMBER_COLON);
    if (member) {
      const node = upsertClass(member[1], undefined, lineNo);
      const members = (node.ext?.["class.members"] as string[] | undefined) ?? [];
      members.push(member[2].trim());
      node.ext = { ...node.ext, "class.members": members };
      continue;
    }

    warnings.push({ line: lineNo, message: `Skipped unparseable line "${line}"` });
  }

  if (openClassId !== null) {
    warnings.push({
      line: lines.length,
      message: `Unclosed \`class ${openClassId} {\` (missing \`}\`)`,
    });
  }
  for (const id of namespaceStack) {
    warnings.push({
      line: lines.length,
      message: `Unclosed \`namespace ${id} {\` (missing \`}\`)`,
    });
  }
  if (!sawHeader) {
    warnings.push({
      line: 1,
      message: "No `classDiagram` header found; parsed as headerless class diagram",
    });
  }

  return {
    doc: {
      schemaVersion: "1.1",
      meta: {
        sourceFormat: "mermaid-class",
        generator: GENERATOR,
        createdAt: new Date().toISOString(),
        identityStrategy: "source-id",
        diagramKind: "class",
      },
      nodes: [...nodes.values()],
      edges,
      layoutHints: direction ? { direction, preferredLayout: "layered" } : { preferredLayout: "layered" },
    },
    warnings,
  };

  function currentParent(): string | undefined {
    return namespaceStack.at(-1);
  }

  function upsertContainer(id: string, label: string, lineNo: number): void {
    const existing = nodes.get(id);
    if (existing) {
      existing.kind = "container";
      existing.label = label;
    } else {
      nodes.set(id, {
        id,
        label,
        kind: "container",
        parent: currentParent(),
        sourceRef: { file: fileName, startLine: lineNo },
      });
    }
  }

  function upsertClass(id: string, label: string | undefined, lineNo: number): GraphNode {
    const existing = nodes.get(id);
    if (existing) {
      if (label !== undefined && existing.kind !== "container") existing.label = label;
      return existing;
    }
    const node: GraphNode = {
      id,
      label: label ?? id,
      kind: "class",
      parent: currentParent(),
      sourceRef: { file: fileName, startLine: lineNo },
    };
    nodes.set(id, node);
    return node;
  }

  function commitClassBody(): void {
    const node = nodes.get(openClassId!)!;
    node.kind = openClassKind;
    if (openClassTags.length) node.tags = openClassTags;
    if (openClassMembers.length) {
      node.ext = { ...node.ext, "class.members": openClassMembers };
    }
    openClassId = null;
  }
}
