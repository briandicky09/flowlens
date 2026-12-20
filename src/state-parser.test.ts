/**
 * State diagram parser test suite. Run: npx tsx src/state-parser.test.ts
 * Plain assertions, no framework - mirrors mermaid-parser.test.ts.
 */
import { strict as assert } from "node:assert";
import { parseState } from "./state-parser";
import type { GraphNode } from "./graph-model";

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

test("simple transition creates two state nodes and a transition edge", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  A --> B
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 2);
  assert.equal(byId(doc.nodes, "A").kind, "state");
  assert.equal(byId(doc.nodes, "B").kind, "state");
  assert.equal(doc.edges.length, 1);
  assert.equal(doc.edges[0].kind, "transition");
  assert.equal(doc.edges[0].directed, true);
  assert.equal(doc.edges[0].source, "A");
  assert.equal(doc.edges[0].target, "B");
});

test("transition event label is captured", () => {
  const { doc } = parseState(`
stateDiagram-v2
  A --> B: submit
`);
  assert.equal(doc.edges[0].label, "submit");
});

test("[*] as source maps to a start pseudostate", () => {
  const { doc } = parseState(`
stateDiagram-v2
  [*] --> A
`);
  const starts = doc.nodes.filter((n) => n.kind === "start");
  assert.equal(starts.length, 1);
  assert.equal(doc.edges[0].source, starts[0].id);
  assert.equal(doc.edges[0].target, "A");
});

test("[*] as target maps to an end pseudostate", () => {
  const { doc } = parseState(`
stateDiagram-v2
  A --> [*]
`);
  const ends = doc.nodes.filter((n) => n.kind === "end");
  assert.equal(ends.length, 1);
  assert.equal(doc.edges[0].source, "A");
  assert.equal(doc.edges[0].target, ends[0].id);
});

test("start and end pseudostates in the same scope are distinct nodes", () => {
  const { doc } = parseState(`
stateDiagram-v2
  [*] --> A
  A --> [*]
`);
  const starts = doc.nodes.filter((n) => n.kind === "start");
  const ends = doc.nodes.filter((n) => n.kind === "end");
  assert.equal(starts.length, 1);
  assert.equal(ends.length, 1);
  assert.notEqual(starts[0].id, ends[0].id);
});

test("state declaration with `as` alias sets label", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  state "Waiting for payment" as Waiting
  [*] --> Waiting
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "Waiting").label, "Waiting for payment");
});

test("composite state becomes a compound container", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  state Active {
    [*] --> Idle
    Idle --> Running : start
  }
`);
  assert.equal(warnings.length, 0);
  const active = byId(doc.nodes, "Active");
  assert.equal(active.kind, "container");
  assert.equal(byId(doc.nodes, "Idle").parent, "Active");
  assert.equal(byId(doc.nodes, "Running").parent, "Active");
  const start = doc.nodes.find((n) => n.kind === "start")!;
  assert.equal(start.parent, "Active");
});

test("unmatched closing brace produces a warning, not a crash", () => {
  const { warnings } = parseState(`
stateDiagram-v2
  A --> B
  }
`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /`}` without open `state \{`/);
});

test("unclosed composite state produces a warning", () => {
  const { warnings } = parseState(`
stateDiagram-v2
  state Active {
    [*] --> Idle
`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /Unclosed `state Active \{`/);
});

test("YAML frontmatter sets entityBinding from its title", () => {
  const { doc, warnings } = parseState(`---
title: Simple sample
---
stateDiagram-v2
  [*] --> Still
  Still --> [*]
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.meta.entityBinding?.entityId, "Simple sample");
});

test("classDef and class-assignment styling lines are skipped without warnings", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  classDef notMoving fill:white
  [*] --> Still
  Still --> Moving
  Moving --> Crash
  class Still notMoving
  class Moving, Crash movement
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.some((n) => n.id === "Still"), true);
});

test("a `:::style` suffix on a state token is stripped before matching", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  [*] --> Still:::notMoving
  Still --> Moving:::movement
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "Still").kind, "state");
  assert.equal(byId(doc.nodes, "Moving").kind, "state");
});

test("accTitle/accDescr accessibility lines are skipped without warnings", () => {
  const { warnings } = parseState(`
stateDiagram-v2
  accTitle: This is the accessible title
  accDescr: This is an accessible description
  [*] --> Still
`);
  assert.equal(warnings.length, 0);
});

test("a bare identifier line declares an empty state", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  stateId
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "stateId").kind, "state");
});

test("colon-form description sets a state's label", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  s2 : This is a state description
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "s2").label, "This is a state description");
});

test("colon-form description on an already-declared state updates its label", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  [*] --> NamedComposite
  NamedComposite: Another Composite
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "NamedComposite").label, "Another Composite");
});

test("choice/fork/join pseudostate declarations are tagged, not warned", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  state if_state <<choice>>
  [*] --> if_state
  if_state --> A: yes
  if_state --> B: no
`);
  assert.equal(warnings.length, 0);
  const s = byId(doc.nodes, "if_state");
  assert.ok(s.tags?.includes("choice"));
});

test("bare -- concurrency divider inside a composite state is tolerated", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  state Active {
    [*] --> NumLockOff
    --
    [*] --> CapsLockOff
  }
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "NumLockOff").parent, "Active");
  assert.equal(byId(doc.nodes, "CapsLockOff").parent, "Active");
});

test("direction directive sets layoutHints.direction", () => {
  const { doc } = parseState(`
stateDiagram-v2
  direction LR
  A --> B
`);
  assert.equal(doc.layoutHints?.direction, "LR");
});

test("title directive sets a best-effort entityBinding", () => {
  const { doc } = parseState(`
stateDiagram-v2
  title Order Lifecycle
  A --> B
`);
  assert.equal(doc.meta.entityBinding?.entityId, "Order Lifecycle");
});

test("no title means entityBinding is left unset", () => {
  const { doc } = parseState(`
stateDiagram-v2
  A --> B
`);
  assert.equal(doc.meta.entityBinding, undefined);
});

test("note statements (inline and block) are skipped without warnings", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  note right of A: a quick note
  A --> B
  note left of B
    a longer
    block note
  end note
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 2);
});

test("missing stateDiagram header produces a warning", () => {
  const { warnings } = parseState(`A --> B`);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].message, /No `stateDiagram` header/);
});

test("unparseable line produces a warning and parsing continues", () => {
  const { doc, warnings } = parseState(`
stateDiagram-v2
  A --> B
  this is not valid syntax
  B --> C
`);
  assert.equal(warnings.length, 1);
  assert.equal(doc.edges.length, 2);
});

test("sourceRef line numbers survive", () => {
  const { doc } = parseState(`
stateDiagram-v2
  A --> B
`);
  assert.equal(doc.edges[0].sourceRef?.startLine, 3);
});

test("meta.diagramKind is state, schemaVersion is 1.1", () => {
  const { doc } = parseState(`
stateDiagram-v2
  A --> B
`);
  assert.equal(doc.schemaVersion, "1.1");
  assert.equal(doc.meta.diagramKind, "state");
});

test("stateDiagram (v1 header, no -v2) is also accepted", () => {
  const { warnings } = parseState(`
stateDiagram
  A --> B
`);
  assert.equal(warnings.length, 0);
});

/* ------------------------------------------------------------------ */

console.log(`\n${passed} tests passed`);
