import { strict as assert } from "node:assert";
import { compareGraphs, importGraph, serializeGraph, traceFlow } from "./core";

function read(text: string) {
  const result = importGraph(text, { fileName: "test.dot" });
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.format, "dot");
  assert.equal(result.doc.meta.diagramKind, "flow");
  return result;
}

const { doc, warnings } = read(`/* header
 comment */
DiGraph "Service graph" {
  "API: 1" -> Worker -> Queue [label="notify; // { }"];
  Worker [label="Worker service"]
  Idle; // isolated
  42 -> "node";
}`.replaceAll("\n", "\r\n"));
assert.deepEqual(warnings, []);
assert.equal(doc.meta.title, "Service graph");
assert.equal(doc.nodes.length, 6);
assert.equal(doc.nodes.find(n => n.id === "Worker")?.label, "Worker service");
assert.deepEqual(doc.edges.map(e => e.label), ["notify; // { }", "notify; // { }", undefined]);
assert.deepEqual(doc.edges[0].sourceRef, { file: "test.dot", startLine: 4 });
assert.deepEqual(traceFlow(doc, "API: 1", "down")?.nodeIds, new Set(["API: 1", "Worker", "Queue"]));
assert.equal(importGraph(serializeGraph(doc)).ok, true);
assert.equal(read(String.raw`digraph { A [label="a \"quote\""] }`).doc.nodes[0].label, 'a "quote"');
assert.equal(read('digraph { "A->B#0"; A -> B }').doc.edges[0].id, "edge:A->B#0");
assert.equal(read("digraph { A->B; A->B; B->A }").doc.edges.length, 3);
const strict = read("strict digraph { A->B; A->B [label=updated] }").doc;
assert.equal(strict.edges.length, 1);
assert.equal(strict.edges[0].label, "updated");

const partial = read(`digraph {
  subgraph cluster { A -> B; subgraph inner { C -> D; } }
  X -> Y:p -> Z;
  Q -> { R; S; } -> T
  Good -> Last
}`);
assert.deepEqual(partial.warnings.map(w => w.line), [2, 3, 4]);
assert.deepEqual(partial.doc.nodes.map(n => n.id), ["Good", "Last"]);
assert.equal(read("digraph { A [label=X,color=red] }").warnings.length, 1);
for (const source of ["graph G { A -- B }", "strict graph { A -- B }", "digraph { A -- B }",
  "digraph { X -> }", "digraph {", 'digraph { "oops }', "digraph { A } trailing"]) {
  const failure = importGraph(source);
  assert.ok(!failure.ok && failure.line, source);
}
for (const text of ["graph LR\nA --> B", "digraph --> B"]) {
  const result = importGraph(text);
  assert.ok(result.ok && result.format === "mermaid");
}
const mermaid = importGraph("flowchart LR\nA --> B --> C");
assert.ok(mermaid.ok);
const result = compareGraphs(mermaid.doc, read("digraph { A -> B -> C }").doc);
assert.ok(result.ok);
assert.ok([...result.diff.nodes, ...result.diff.edges].every(e => e.status === "unchanged"));
console.log("  ok - directed DOT import, warnings, source positions and Mermaid parity");
