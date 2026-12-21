/**
 * Parser test suite. Run: npx tsx src/mermaid-parser.test.ts
 * Plain assertions, no framework - keeps the repo dependency-free.
 */
import { strict as assert } from "node:assert";
import { parseMermaid } from "./mermaid-parser";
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

test("basic chain with shapes and direction", () => {
  const { doc, warnings } = parseMermaid(`
flowchart LR
  A[Start] --> B{Valid?}
  B -->|yes| C[(Database)]
  B -->|no| D[Reject]
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.layoutHints?.direction, "LR");
  assert.equal(doc.nodes.length, 4);
  assert.equal(byId(doc.nodes, "A").kind, "process");
  assert.equal(byId(doc.nodes, "B").kind, "decision");
  assert.equal(byId(doc.nodes, "C").kind, "datastore");
  assert.equal(doc.edges.length, 3);
  const yes = doc.edges.find((e) => e.label === "yes")!;
  assert.equal(yes.source, "B");
  assert.equal(yes.target, "C");
  assert.equal(yes.directed, true);
});

test("chained edges A --> B --> C", () => {
  const { doc } = parseMermaid(`graph TD\n  A --> B --> C`);
  assert.equal(doc.edges.length, 2);
  assert.equal(doc.edges[0].id, "A->B#0");
  assert.equal(doc.edges[1].id, "B->C#0");
  assert.equal(doc.layoutHints?.direction, "TB"); // TD normalizes to TB
});

test("fan-out and fan-in with &", () => {
  const { doc } = parseMermaid(`flowchart TB\n  A & B --> C & D`);
  assert.equal(doc.edges.length, 4);
  const pairs = doc.edges.map((e) => `${e.source}${e.target}`).sort();
  assert.deepEqual(pairs, ["AC", "AD", "BC", "BD"]);
});

test("nested subgraphs become compound containers", () => {
  const { doc } = parseMermaid(`
flowchart TB
  subgraph api [API Layer]
    subgraph handlers [Handlers]
      H1[CreateOrder]
    end
    MW[Auth Middleware]
  end
  H1 --> DB[(Postgres)]
`);
  const api = byId(doc.nodes, "api");
  const handlers = byId(doc.nodes, "handlers");
  assert.equal(api.kind, "container");
  assert.equal(api.label, "API Layer");
  assert.equal(handlers.parent, "api");
  assert.equal(byId(doc.nodes, "H1").parent, "handlers");
  assert.equal(byId(doc.nodes, "MW").parent, "api");
  assert.equal(byId(doc.nodes, "DB").parent, undefined);
});

test("edge styles map to kinds; --- is undirected", () => {
  const { doc } = parseMermaid(`
flowchart LR
  A -.-> B
  B ==> C
  C --- D
`);
  assert.equal(doc.edges[0].kind, "async");
  assert.equal(doc.edges[0].directed, true);
  assert.equal(doc.edges[1].kind, "flow");
  assert.equal(doc.edges[2].directed, false);
});

test("inline edge text: -- label -->", () => {
  const { doc } = parseMermaid(`flowchart LR\n  A -- publishes --> B\n  B -. retries .-> A`);
  assert.equal(doc.edges[0].label, "publishes");
  assert.equal(doc.edges[1].label, "retries");
  assert.equal(doc.edges[1].kind, "async");
});

test("quoted labels, comments, semicolons, bare re-reference", () => {
  const { doc, warnings } = parseMermaid(`
flowchart TB
  %% this is a comment
  A["Order Service; v2"] --> B; B --> C
  A --> C %% trailing comment
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "A").label, "Order Service; v2");
  assert.equal(doc.nodes.length, 3);
  assert.equal(doc.edges.length, 3);
});

test("unspaced arrows (A-->B) parse the same as spaced ones", () => {
  const { doc, warnings } = parseMermaid(`flowchart LR\n  A-->B\n  B-->C`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.edges.length, 2);
  assert.equal(doc.edges[0].source, "A");
  assert.equal(doc.edges[0].target, "B");
});

test("parallel edges get distinct ordinals", () => {
  const { doc } = parseMermaid(`flowchart LR\n  A -->|create| B\n  A -->|update| B`);
  assert.equal(doc.edges[0].id, "A->B#0");
  assert.equal(doc.edges[1].id, "A->B#1");
});

test("shape upgrade: bare ref first, shape later", () => {
  const { doc } = parseMermaid(`flowchart LR\n  A --> B\n  B{Retry?} --> A`);
  assert.equal(byId(doc.nodes, "B").kind, "decision");
  assert.equal(byId(doc.nodes, "B").label, "Retry?");
});

test("YAML frontmatter is skipped without warnings", () => {
  const { doc, warnings } = parseMermaid(`---
title: Node
---
flowchart LR
  A --> B
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.layoutHints?.direction, "LR");
  assert.equal(doc.nodes.length, 2);
});

test("new-style @{ shape: ..., label: \"...\" } node syntax extracts the label", () => {
  const { doc, warnings } = parseMermaid(`
flowchart TB
  A@{ shape: manual-file, label: "File Handling" }
  B@{ shape: circle, label: "Start" }
  A --> B
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "A").label, "File Handling");
  assert.equal(byId(doc.nodes, "A").kind, "node");
  assert.equal(byId(doc.nodes, "B").label, "Start");
});

test("@{ ... } node syntax without a label falls back to the id", () => {
  const { doc, warnings } = parseMermaid(`
flowchart TB
  A@{ shape: braces }
`);
  assert.equal(warnings.length, 0);
  assert.equal(byId(doc.nodes, "A").label, "A");
});

test("style/classDef/click lines are skipped without warnings", () => {
  const { doc, warnings } = parseMermaid(`
flowchart LR
  A --> B
  classDef red fill:#f00
  class A red
  style B stroke:#333
  click A "https://example.com"
  linkStyle 0 stroke:red
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.length, 2);
});

test("sourceRef line numbers survive", () => {
  const src = `flowchart TB\nA[One]\nA --> B`;
  const { doc } = parseMermaid(src, "demo.mmd");
  assert.equal(byId(doc.nodes, "A").sourceRef?.startLine, 2);
  assert.equal(doc.edges[0].sourceRef?.startLine, 3);
  assert.equal(doc.edges[0].sourceRef?.file, "demo.mmd");
});

test("skipped chains cannot change labels, add nodes or consume edge IDs", () => {
  const { doc, warnings } = parseMermaid("flowchart LR\nA[Original]\nA[Changed] --> B --> C -->\nA --> B");
  assert.equal(warnings.length, 1);
  assert.deepEqual(doc.nodes.map(n => n.label), ["Original", "B"]);
  assert.deepEqual(doc.edges.map(e => e.id), ["A->B#0"]);
});

test("garbage lines produce warnings, not crashes", () => {
  const { doc, warnings } = parseMermaid(`
flowchart LR
  A --> B
  this is === not ((( valid
`);
  assert.equal(doc.edges.length, 1);
  assert.ok(warnings.length >= 1);
});

test("realistic diagram: TMS-style module flow", () => {
  const { doc, warnings } = parseMermaid(`
flowchart LR
  subgraph contractors [Contractors]
    CC[CreateContractor] --> CV{Validate}
  end
  subgraph fleet [Fleet]
    FA[AssignVehicle]
  end
  CV -->|ok| CR[(contractors db)]
  CV -.->|ContractorCreated| BUS([Message Bus])
  BUS -.-> FA
  FA --> FR[(fleet db)]
`);
  assert.equal(warnings.length, 0);
  assert.equal(doc.nodes.filter((n) => n.kind === "container").length, 2);
  assert.equal(doc.nodes.filter((n) => n.kind === "datastore").length, 2);
  assert.equal(doc.edges.filter((e) => e.kind === "async").length, 2);
  // path-tracing sanity: everything downstream of CC
  const downstream = reachable(doc.edges, "CC");
  assert.deepEqual(
    [...downstream].sort(),
    ["BUS", "CR", "CV", "FA", "FR"]
  );
});

/** Tiny BFS - stand-in for what Cytoscape's successors() will do in the UI. */
function reachable(edges: GraphEdge[], from: string): Set<string> {
  const out = new Set<string>();
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const e of edges) {
      if (e.source === cur && !out.has(e.target)) {
        out.add(e.target);
        queue.push(e.target);
      }
    }
  }
  return out;
}

console.log(`\n${passed} tests passed`);
