/**
 * Mermaid sequence diagram -> Intermediate Graph Model (IGM) parser.
 *
 * Hand-written, zero-dependency, mirrors mermaid-parser.ts conventions
 * (warnings-never-errors, sourceRef line numbers, no DOM deps).
 *
 * Supported subset (v1):
 * - `sequenceDiagram` header
 * - `participant`/`actor` declarations, with `as` aliasing
 * - Messages: ->, -->, ->>, -->>, -x, --x, -), --) with an optional
 *   `+`/`-` activation marker immediately before the target id.
 *   Activations are parsed and discarded - they are rendering detail,
 *   not graph semantics (per roadmap phase 1 task 1.2)
 * - Participants are implicitly declared from first message appearance
 *   when not explicitly declared
 * - loop/alt/opt/par/critical/break/rect blocks (and their else/and/
 *   option branch keywords) are attached to contained edges as
 *   ext["seq.fragment"] - fragments are control flow, never
 *   represented as containers
 * - Message ordering recorded as ext["seq.order"] (0-based, source order)
 * - `box ... end` groups participants visually; the box label is
 *   discarded (rendering detail) but its `end` is tracked separately
 *   from fragment `end`s so it never produces a false "stray end"
 *   warning
 * - `create participant`/`create actor` declares like a normal
 *   declaration; standalone `destroy <id>` is tolerated but skipped,
 *   like activate/deactivate - actor lifecycle is rendering detail
 * - Leading YAML frontmatter (`--- ... ---`), comments (%%),
 *   autonumber, Note statements, activate/deactivate lines: tolerated
 *   but skipped
 *
 * Unknown lines produce warnings, never errors.
 */

import { version } from "../package.json";
import type { GraphNode, GraphEdge } from "./graph-model";
import type { ParseResult, ParseWarning } from "./parser-types";
import { parseFrontmatter } from "./frontmatter";

export type { ParseResult, ParseWarning };

const GENERATOR = `flowlens-sequence-parser@${version}`;

const FRAGMENT_OPENERS = /^(loop|alt|opt|par|critical|break|rect)\b\s*(.*)$/i;
const FRAGMENT_BRANCHES = /^(else|and|option)\b\s*(.*)$/i;
const PARTICIPANT_DECL = /^(?:create\s+)?(participant|actor)\s+([\w.]+)(?:\s+as\s+(.+))?$/i;
// Note: actor ids deliberately exclude "-" (unlike flowchart node ids) so
// they can't be confused with the arrow dashes that immediately follow.
const MESSAGE = /^([\w.]+)\s*(-{1,2})(?:>>|>|x|\))?\s*([+-])?\s*([\w.]+)\s*:\s*(.*)$/;

interface Frame {
  kind: string;
  label: string;
}

export function parseSequence(
  source: string,
  fileName: string = "inline"
): ParseResult {
  const warnings: ParseWarning[] = [];
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const edgeOrdinals = new Map<string, number>();
  const fragmentStack: Frame[] = [];
  let boxDepth = 0;
  let seqOrder = 0;
  let sawHeader = false;

  const lines = source.split(/\r?\n/);
  const fm = parseFrontmatter(lines);

  for (let i = fm?.endLine ?? 0; i < lines.length; i++) {
    const lineNo = i + 1;
    const raw = lines[i];
    const commentIdx = raw.indexOf("%%");
    const line = (commentIdx >= 0 ? raw.slice(0, commentIdx) : raw).trim();
    if (!line) continue;

    if (/^sequenceDiagram\b/.test(line)) {
      sawHeader = true;
      continue;
    }
    if (/^autonumber\b/i.test(line)) continue;
    if (/^(activate|deactivate|destroy)\s+\S+$/i.test(line)) continue;
    if (/^Note\s+(left of|right of|over)\b/i.test(line)) continue;
    if (/^box\b/i.test(line)) {
      boxDepth++;
      continue;
    }

    const opener = line.match(FRAGMENT_OPENERS);
    if (opener) {
      fragmentStack.push({ kind: opener[1].toLowerCase(), label: opener[2].trim() });
      continue;
    }
    const branch = line.match(FRAGMENT_BRANCHES);
    if (branch) {
      const top = fragmentStack.at(-1);
      if (!top) {
        warnings.push({ line: lineNo, message: `\`${branch[1]}\` without open block` });
      } else {
        top.label = branch[2].trim();
      }
      continue;
    }
    if (/^end$/i.test(line)) {
      if (fragmentStack.pop() === undefined) {
        if (boxDepth > 0) boxDepth--;
        else warnings.push({ line: lineNo, message: "`end` without open block" });
      }
      continue;
    }

    const decl = line.match(PARTICIPANT_DECL);
    if (decl) {
      const kind = decl[1].toLowerCase() as "participant" | "actor";
      const id = decl[2];
      const label = decl[3]?.trim() ?? id;
      const existing = nodes.get(id);
      if (existing) {
        existing.kind = kind;
        existing.label = label;
      } else {
        nodes.set(id, {
          id,
          label,
          kind,
          sourceRef: { file: fileName, startLine: lineNo },
        });
      }
      continue;
    }

    const msg = line.match(MESSAGE);
    if (msg) {
      const [, sourceId, dashes, , targetId, text] = msg;
      upsertParticipant(sourceId, lineNo);
      upsertParticipant(targetId, lineNo);

      const key = `${sourceId}->${targetId}`;
      const ordinal = edgeOrdinals.get(key) ?? 0;
      edgeOrdinals.set(key, ordinal + 1);

      const ext: Record<string, unknown> = { "seq.order": seqOrder++ };
      const frame = fragmentStack.at(-1);
      if (frame) ext["seq.fragment"] = `${frame.kind}: ${frame.label}`;

      edges.push({
        id: `${key}#${ordinal}`,
        source: sourceId,
        target: targetId,
        label: text.trim(),
        kind: dashes.length === 1 ? "message" : "return",
        directed: true,
        sourceRef: { file: fileName, startLine: lineNo },
        ext,
      });
      continue;
    }

    warnings.push({ line: lineNo, message: `Skipped unparseable line "${line}"` });
  }

  if (!sawHeader) {
    warnings.push({
      line: 1,
      message: "No `sequenceDiagram` header found; parsed as headerless sequence diagram",
    });
  }
  for (const frame of fragmentStack) {
    warnings.push({
      line: lines.length,
      message: `Unclosed \`${frame.kind}\` block (missing \`end\`)`,
    });
  }
  for (let b = 0; b < boxDepth; b++) {
    warnings.push({ line: lines.length, message: "Unclosed `box` block (missing `end`)" });
  }

  return {
    doc: {
      schemaVersion: "1.1",
      meta: {
        sourceFormat: "mermaid-sequence",
        generator: GENERATOR,
        createdAt: new Date().toISOString(),
        identityStrategy: "source-id",
        diagramKind: "sequence",
      },
      nodes: [...nodes.values()],
      edges,
      layoutHints: { preferredLayout: "layered" },
    },
    warnings,
  };

  function upsertParticipant(id: string, lineNo: number): void {
    if (nodes.has(id)) return;
    nodes.set(id, {
      id,
      label: id,
      kind: "participant",
      sourceRef: { file: fileName, startLine: lineNo },
    });
  }
}
