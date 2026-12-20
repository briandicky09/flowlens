/**
 * Sequence parser test suite. Run: npx tsx src/sequence-parser.test.ts
 * Plain assertions, no framework - mirrors mermaid-parser.test.ts.
 */
import { strict as assert } from "node:assert";
import { parseSequence } from "./sequence-parser";
import type { GraphNode, GraphEdge } from "./graph-model";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ok - ${name}`);
  } catch (e) {
    console.error(`  FAIL - ${name}`);
    throw e;
  }
}

const byId = (nodes: GraphNode[], id: string) => nodes.find((n) => n.id === id)!;

/* ------------------------------------------------------------------ */

test("explicit participant/actor declarations", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  participant Alice
  actor Bob
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 2);
  assert.equal(byId(doc.nodes, "Alice").kind, "participant");
  assert.equal(byId(doc.nodes, "Bob").kind, "actor");
});

test("participant with `as` alias sets label but keeps short id", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  participant A as Alice Smith
  A->>A: noop
`);
  assert.equal(warnings.length, 0);
  const a = byId(doc.nodes, "A");
  assert.equal(a.label, "Alice Smith");
});

test("participants are implicitly declared from first message appearance", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  Alice->>Bob: Hello
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 2);
  assert.equal(byId(doc.nodes, "Alice").kind, "participant");
  assert.equal(byId(doc.nodes, "Bob").kind, "participant");
});

test("solid arrow with arrowhead is a message", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice->>Bob: Hello
`);
  const e = doc.edges[0];
  assert.equal(e.kind, "message");
  assert.equal(e.directed, true);
  assert.equal(e.source, "Alice");
  assert.equal(e.target, "Bob");
  assert.equal(e.label, "Hello");
});

test("dashed arrow with arrowhead is a return", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice->>Bob: Hello
  Bob-->>Alice: Hi back
`);
  const e = doc.edges[1];
  assert.equal(e.kind, "return");
  assert.equal(e.source, "Bob");
  assert.equal(e.target, "Alice");
  assert.equal(e.label, "Hi back");
});

test("solid/dashed arrows without arrowhead still classify as message/return", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice->Bob: fire and forget
  Bob-->Alice: quiet ack
`);
  assert.equal(doc.edges[0].kind, "message");
  assert.equal(doc.edges[1].kind, "return");
});

test("cross and open-arrow variants classify by dash count", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice-xBob: timeout
  Bob--xAlice: dashed timeout
  Alice-)Bob: async fire
  Bob--)Alice: async dashed
`);
  assert.equal(doc.edges[0].kind, "message");
  assert.equal(doc.edges[1].kind, "return");
  assert.equal(doc.edges[2].kind, "message");
  assert.equal(doc.edges[3].kind, "return");
});

test("seq.order increments per message in source order", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice->>Bob: one
  Bob-->>Alice: two
  Alice->>Bob: three
`);
  assert.deepEqual(
    doc.edges.map((e) => e.ext?.["seq.order"]),
    [0, 1, 2]
  );
});

test("activation shorthand is stripped and never leaks into ids", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  Alice->>+Bob: Hello
  Bob-->>-Alice: Hi
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 2);
  assert.equal(doc.edges[0].target, "Bob");
  assert.equal(doc.edges[1].source, "Bob");
  assert.equal(doc.edges[1].target, "Alice");
});

test("standalone activate/deactivate lines are ignored without warnings", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  Alice->>Bob: Hello
  activate Bob
  deactivate Bob
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.edges.length, 1);
});

test("loop block tags contained edges with seq.fragment", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  Alice->>Bob: outside
  loop Every minute
    Alice->>Bob: inside
  end
  Alice->>Bob: outside again
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.edges[0].ext?.["seq.fragment"], undefined);
  assert.equal(doc.edges[1].ext?.["seq.fragment"], "loop: Every minute");
  assert.equal(doc.edges[2].ext?.["seq.fragment"], undefined);
});

test("alt/else branches get their own fragment label", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  alt Condition A
    Alice->>Bob: branch A
  else Condition B
    Alice->>Bob: branch B
  end
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.edges[0].ext?.["seq.fragment"], "alt: Condition A");
  assert.equal(doc.edges[1].ext?.["seq.fragment"], "alt: Condition B");
});

test("fragments are never represented as container nodes", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  loop Every minute
    Alice->>Bob: inside
  end
`);
  assert.ok(doc.nodes.every((n) => n.kind !== "container"));
});

test("unmatched end produces a warning, not a crash", () => {
  const { warnings } = parseSequence(`
sequenceDiagram
  Alice->>Bob: hi
  end
`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /`end` without open block/);
});

test("unclosed block produces a warning", () => {
  const { warnings } = parseSequence(`
sequenceDiagram
  loop Forever
    Alice->>Bob: hi
`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /Unclosed `loop` block/);
});

test("unparseable line produces a warning and parsing continues", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  Alice->>Bob: hi
  this is not valid syntax
  Bob->>Alice: bye
`);
  assert.equal(warnings.length, 1);
  assert.equal(doc.edges.length, 2);
});

test("YAML frontmatter is skipped without warnings", () => {
  const { doc, warnings } = parseSequence(`---
title: Greeting
---
sequenceDiagram
  Alice->>Bob: hi
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.edges.length, 1);
});

test("box...end groups participants without leaking a stray-end warning", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  box Purple Alice & John
    participant Alice
    participant John
  end
  Alice->>John: hi
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.edges.length, 1);
});

test("create participant/actor declares like a normal declaration", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  Alice->>Bob: hi
  create participant Carl
  Alice->>Carl: welcome
  create actor D as Donald
  Carl->>D: hi
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "Carl").kind, "participant");
  assert.equal(byId(doc.nodes, "D").kind, "actor");
  assert.equal(byId(doc.nodes, "D").label, "Donald");
});

test("standalone destroy line is ignored without warnings", () => {
  const { warnings } = parseSequence(`
sequenceDiagram
  Alice->>Bob: hi
  destroy Bob
`);
  assert.equal(warnings.length, 0);
});

test("Note statements are skipped without warnings", () => {
  const { doc, warnings } = parseSequence(`
sequenceDiagram
  Note over Alice,Bob: they are friends
  Alice->>Bob: hi
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 2);
});

test("missing sequenceDiagram header produces a warning", () => {
  const { warnings } = parseSequence(`Alice->>Bob: hi`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /No `sequenceDiagram` header/);
});

test("sourceRef line numbers survive", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice->>Bob: hi
`);
  assert.equal(doc.edges[0].sourceRef?.startLine, 3);
});

test("parallel messages between the same pair get distinct edge-id ordinals", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice->>Bob: first
  Alice->>Bob: second
`);
  assert.equal(doc.edges[0].id, "Alice->Bob#0");
  assert.equal(doc.edges[1].id, "Alice->Bob#1");
});

test("meta.diagramKind is sequence, schemaVersion is 1.1", () => {
  const { doc } = parseSequence(`
sequenceDiagram
  Alice->>Bob: hi
`);
  assert.equal(doc.schemaVersion, "1.1");
  assert.equal(doc.meta.diagramKind, "sequence");
});

/* ------------------------------------------------------------------ */

console.log(`\n${passed} tests passed`);
