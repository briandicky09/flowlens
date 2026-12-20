/**
 * Mermaid state diagram -> Intermediate Graph Model (IGM) parser.
 *
 * Hand-written, zero-dependency, mirrors mermaid-parser.ts conventions
 * (warnings-never-errors, sourceRef line numbers, no DOM deps).
 *
 * Supported subset (v1):
 * - `stateDiagram`/`stateDiagram-v2` header, `direction` directive
 * - `state <id>` and `state "Label" as <id>` declarations
 * - Composite states (`state <id> { ... }`) -> compound containers,
 *   reusing the same parent/child mechanism as flowchart subgraphs
 * - `state <id> <<choice|fork|join>>` pseudostate declarations: kept
 *   as kind "state" (no new NodeKind for these) and tagged instead,
 *   same "tag, don't invent a kind" stance as class's `<<abstract>>`
 * - A bare `<id>` line declares an empty state; `<id> : description`
 *   sets/updates a state's label without a body block
 * - A bare `--` line (concurrent-region divider inside a composite
 *   state) is tolerated but not modeled - all its transitions land in
 *   the same container rather than separate regions. Pragmatic v1
 *   loss, not a crash or a warning
 * - Transitions `A --> B` and `A --> B: event`
 * - `[*]` pseudostates: as a transition source it's a "start" node, as
 *   a target it's an "end" node. Each composite scope (and the root)
 *   gets its own start/end pseudostate, created lazily on first use
 * - `title <text>` sets meta.entityBinding as a best-effort guess -
 *   this is NOT real entity resolution (that's Phase 2's job and
 *   Phase 3's manual binding UI); it only fires when the diagram
 *   spells out an explicit title
 * - `classDef`/`class <ids> <style>` styling directives and a
 *   `:::style` suffix on any state token: skipped/stripped, same
 *   semantics-not-visuals stance as the flowchart parser
 * - Leading YAML frontmatter (`--- ... ---`); its `title:` is a
 *   best-effort entityBinding source, same as the inline `title` form
 * - Comments (%%), accTitle/accDescr, single-line and block `note`
 *   statements: tolerated but skipped
 *
 * Unknown lines produce warnings, never errors.
 */

import { version } from "../package.json";
import type { GraphNode, GraphEdge } from "./graph-model";
import type { ParseResult, ParseWarning } from "./parser-types";
import { parseFrontmatter } from "./frontmatter";

export type { ParseResult, ParseWarning };

const GENERATOR = `flowlens-state-parser@${version}`;

const HEADER = /^stateDiagram(?:-v2)?\b/;
const DIRECTION = /^direction\s+(TB|BT|LR|RL)$/i;
const TITLE = /^title\s+(.+)$/i;
const NOTE_LINE = /^note\s+(?:left of|right of)\s+\S+\s*:.*$/i;
const NOTE_BLOCK_OPEN = /^note\s+(?:left of|right of)\s+\S+$/i;
const NOTE_BLOCK_END = /^end note$/i;
const STATE_DECL_OPEN = /^state\s+(?:"([^"]+)"\s+as\s+)?([\w.]+)\s*\{$/i;
const STATE_DECL = /^state\s+(?:"([^"]+)"\s+as\s+)?([\w.]+)$/i;
const STATE_STEREOTYPE = /^state\s+([\w.]+)\s+<<(choice|fork|join)>>$/i;
const CLOSE_BRACE = /^\}$/;
const TRANSITION = /^(\[\*\]|[\w.]+)\s*-->\s*(\[\*\]|[\w.]+)\s*(?::\s*(.*))?$/;
const STATE_DESC = /^([\w.]+)\s*:\s*(.+)$/;
const CONCURRENCY_DIVIDER = /^--+$/;
const BARE_ID = /^[\w.]+$/;

export function parseState(
  source: string,
  fileName: string = "inline"
): ParseResult {
  const warnings: ParseWarning[] = [];
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeOrdinals = new Map<string, number>();
  const containerStack: string[] = [];
  let direction: "TB" | "BT" | "LR" | "RL" | undefined;
  let entityBinding: { entityId: string } | undefined;
  let sawHeader = false;
  let insideNote = false;

  const lines = source.split(/\r?\n/);
  const fm = parseFrontmatter(lines);
  if (fm?.title) entityBinding = { entityId: fm.title };

  for (let i = fm?.endLine ?? 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const commentIdx = raw.indexOf("%%");
    const line = (commentIdx >= 0 ? raw.slice(0, commentIdx) : raw)
      .replace(/:::[\w-]+/g, "")
      .trim();
    if (!line) continue;

    if (insideNote) {
      if (NOTE_BLOCK_END.test(line)) insideNote = false;
      continue;
    }

    if (HEADER.test(line)) {
      sawHeader = true;
      continue;
    }
    if (/^classDef\b/.test(line)) continue;
    if (/^class\s+\S/.test(line)) continue;
    if (/^accTitle:|^accDescr:/.test(line)) continue;

    const dir = line.match(DIRECTION);
    if (dir) {
      direction = dir[1].toUpperCase() as typeof direction;
      continue;
    }

    const title = line.match(TITLE);
    if (title) {
      entityBinding = { entityId: title[1].trim() };
      continue;
    }

    if (NOTE_LINE.test(line)) continue;
    if (NOTE_BLOCK_OPEN.test(line)) {
      insideNote = true;
      continue;
    }

    const open = line.match(STATE_DECL_OPEN);
    if (open) {
      const id = open[2];
      const label = open[1]?.trim() ?? id;
      upsertContainer(id, label, lineNo);
      containerStack.push(id);
      continue;
    }
    if (CLOSE_BRACE.test(line)) {
      if (containerStack.pop() === undefined) {
        warnings.push({ line: lineNo, message: "`}` without open `state {`" });
      }
      continue;
    }

    const stereo = line.match(STATE_STEREOTYPE);
    if (stereo) {
      const node = upsertState(stereo[1], stereo[1], lineNo);
      node.tags = [...(node.tags ?? []), stereo[2].toLowerCase()];
      continue;
    }

    const decl = line.match(STATE_DECL);
    if (decl) {
      const id = decl[2];
      const label = decl[1]?.trim() ?? id;
      upsertState(id, label, lineNo);
      continue;
    }

    if (CONCURRENCY_DIVIDER.test(line)) continue;

    const trans = line.match(TRANSITION);
    if (trans) {
      const [, srcTok, dstTok, label] = trans;
      const source = resolveEndpoint(srcTok, "start", lineNo);
      const target = resolveEndpoint(dstTok, "end", lineNo);
      const key = `${source}->${target}`;
      const ordinal = edgeOrdinals.get(key) ?? 0;
      edgeOrdinals.set(key, ordinal + 1);
      edges.push({
        id: `${key}#${ordinal}`,
        source,
        target,
        label: label?.trim() || undefined,
        kind: "transition",
        directed: true,
        sourceRef: { file: fileName, startLine: lineNo },
      });
      continue;
    }

    const desc = line.match(STATE_DESC);
    if (desc) {
      upsertState(desc[1], desc[2].trim(), lineNo);
      continue;
    }
    if (BARE_ID.test(line)) {
      upsertState(line, line, lineNo);
      continue;
    }

    warnings.push({ line: lineNo, message: `Skipped unparseable line "${line}"` });
  }

  if (!sawHeader) {
    warnings.push({
      line: 1,
      message: "No `stateDiagram` header found; parsed as headerless state diagram",
    });
  }
  for (const id of containerStack) {
    warnings.push({
      line: lines.length,
      message: `Unclosed \`state ${id} {\` (missing \`}\`)`,
    });
  }

  return {
    doc: {
      schemaVersion: "1.1",
      meta: {
        sourceFormat: "mermaid-state",
        generator: GENERATOR,
        createdAt: new Date().toISOString(),
        identityStrategy: "source-id",
        diagramKind: "state",
        entityBinding,
      },
      nodes: [...nodes.values()],
      edges,
      layoutHints: direction ? { direction, preferredLayout: "layered" } : { preferredLayout: "layered" },
    },
    warnings,
  };

  function currentParent(): string | undefined {
    return containerStack.at(-1);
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

  function upsertState(id: string, label: string, lineNo: number): GraphNode {
    const existing = nodes.get(id);
    if (existing) {
      if (existing.kind !== "container") existing.label = label;
      return existing;
    }
    const node: GraphNode = {
      id,
      label,
      kind: "state",
      parent: currentParent(),
      sourceRef: { file: fileName, startLine: lineNo },
    };
    nodes.set(id, node);
    return node;
  }

  /** Resolves a transition endpoint token to a node id, materializing
   * `[*]` as a start/end pseudostate scoped to the current container. */
  function resolveEndpoint(token: string, pseudoKind: "start" | "end", lineNo: number): string {
    if (token !== "[*]") {
      if (!nodes.has(token)) upsertState(token, token, lineNo);
      return token;
    }
    const scope = currentParent() ?? "__root__";
    const id = `${scope}::${pseudoKind}`;
    if (!nodes.has(id)) {
      nodes.set(id, {
        id,
        label: "*",
        kind: pseudoKind,
        parent: currentParent(),
        sourceRef: { file: fileName, startLine: lineNo },
      });
    }
    return id;
  }
}
