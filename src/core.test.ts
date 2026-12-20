import { strict as assert } from "node:assert";
import { createRequire } from "node:module";
import { compareGraphs, parseSource, pathChanges, traceFlow, traverse, validateGraph, witness } from "./core";

assert.equal(typeof document, "undefined");
const require = createRequire(import.meta.url);
assert.equal(require.cache[require.resolve("cytoscape")], undefined);

for (const [kind, text] of [
  ["flow", "flowchart LR\nA --> B"],
  ["sequence", "sequenceDiagram\nA->>B: hello"],
  ["state", "stateDiagram-v2\nA --> B"],
  ["class", "classDiagram\nA --> B"],
]) {
  const { doc, warnings } = parseSource(text);
  assert.equal(doc.meta.diagramKind, kind);
  assert.deepEqual(warnings, []);
  assert.deepEqual(validateGraph(doc), []);
}

const { doc } = parseSource("flowchart LR\nA --> B --> C\nA --> C\nB -->|second| C\nC --> C");
const original = structuredClone(doc);
const both = traceFlow(doc, "B", "both")!;
assert.deepEqual(both.nodeIds, new Set(["A", "B", "C"]));
assert.deepEqual(both.edgeIds, new Set(doc.edges.filter(e => !(e.source === "A" && e.target === "C")).map(e => e.id)));
assert.equal(traceFlow(doc, "missing", "both"), null);
for (const dir of ["up", "down"] as const) {
  const tree = traverse(doc, "B", dir)!;
  assert.deepEqual(traceFlow(doc, "B", dir)?.nodeIds, new Set(["B", ...tree.keys()]));
  assert.deepEqual(pathChanges(doc, doc, "B", dir).changes, []);
}
assert.deepEqual(witness(traverse(doc, "A", "down")!, "C", "down"), ["A", "C"]);
assert.ok(compareGraphs(doc, doc).ok);
assert.deepEqual(doc, original);

const undirected = parseSource("flowchart LR\nsubgraph Group\nA --- B\nend").doc;
assert.deepEqual(traceFlow(undirected, "B", "down")?.nodeIds, new Set(["A", "B"]));
assert.equal(traceFlow(undirected, "Group", "both"), null);
const invalid = structuredClone(doc);
invalid.nodes[0].parent = "B";
invalid.nodes[1].parent = "A";
invalid.nodes[2].parent = "absent";
invalid.edges[0].target = "missing";
invalid.edges[1].source = "missing";
invalid.edges[1].id = invalid.edges[0].id;
invalid.edges[2].id = "A";
invalid.edges[3].id = "";
assert.deepEqual(validateGraph(invalid).map(i => i.code).sort(),
  ["duplicate-id", "duplicate-id", "empty-id", "missing-parent", "missing-source", "missing-target", "parent-cycle"]);
console.log("  ok - core imports, graph integrity and tracing under Node");
