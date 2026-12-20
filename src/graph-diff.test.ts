import { strict as assert } from "node:assert";
import { compareGraphs } from "./graph-diff";
import { parseMermaid } from "./mermaid-parser";
import { parseSequence } from "./sequence-parser";
import type { GraphDocument } from "./graph-model";

function flow(body: string) {
  const { doc, warnings } = parseMermaid("flowchart LR\n" + body);
  assert.deepEqual(warnings, []);
  return doc;
}

function compare(left: GraphDocument, right: GraphDocument) {
  const result = compareGraphs(left, right);
  assert.ok(result.ok);
  const { edges } = result.diff;
  assert.equal(new Set(edges.map(e => e.id)).size, edges.length);
  for (const [side, doc] of [["left", left], ["right", right]] as const) {
    assert.deepEqual(edges.flatMap(e => e[side] ? [e[side].id] : []).sort(),
      doc.edges.map(e => e.id).sort());
  }
  return result;
}

const base = flow("A --> B");
const warnings = { left: [{ line: 7, message: "Skipped input" }] };
for (const [right, reason] of [
  [{ ...base, schemaVersion: "2.0" }, "schema"],
  [{ ...base, schemaVersion: "1x1" }, "schema"],
  [parseSequence("sequenceDiagram\nA->>B: test").doc, "diagram-kind"],
  [{ ...base, meta: { ...base.meta, identityStrategy: "content-hash" } }, "identity-strategy"],
] as const) {
  assert.deepEqual(compareGraphs(base, right, warnings), { ok: false, reason, warnings });
}
assert.deepEqual(compareGraphs(base, base, warnings).warnings, warnings);
const legacy = structuredClone(base);
legacy.schemaVersion = "1.0";
Reflect.deleteProperty(legacy.meta, "diagramKind");
assert.ok(compareGraphs(legacy, base).ok);

const changed = compare(flow("A[Old] --> B"), flow("subgraph Group\nA{New}\nend\nA --> B"));
assert.deepEqual(changed.diff.nodes.find(n => n.id === "A")?.changedFields, ["label", "kind", "parent"]);
assert.equal(changed.diff.nodes.find(n => n.id === "Group")?.status, "added");
assert.deepEqual(compare(flow("A[Old]"), flow("C[Old]")).diff.nodes.map(n => n.status), ["removed", "added"]);
assert.deepEqual(compare(base, flow("B --> A")).diff.edges.map(e => e.status).sort(), ["added", "removed"]);
assert.equal(compare(flow("A --- B"), flow("B --- A")).diff.edges[0].status, "unchanged");
assert.deepEqual(compare(base, flow("A --- B")).diff.edges.map(e => e.status).sort(), ["added", "removed"]);

const parallel = (...labels: string[]) => flow(labels.map(l => `A -->|${l}| B`).join("\n"));
const old = parallel("read", "write", "read");
const reordered = parallel("read", "read", "write");
const before = structuredClone([old, reordered]);
const same = compare(old, reordered);
assert.ok(same.diff.edges.every(e => e.status === "unchanged"));
assert.deepEqual([old, reordered], before);
assert.deepEqual(compare({ ...old, edges: [...old.edges].reverse() },
  { ...reordered, nodes: [...reordered.nodes].reverse() }), same);

const edited = compare(old, parallel("read", "read", "save"));
const modified = edited.diff.edges.filter(e => e.status === "modified");
assert.equal(modified.length, 1);
assert.equal(modified[0].left?.label, "write");
assert.equal(modified[0].right?.label, "save");
assert.deepEqual(modified[0].changedFields, ["label"]);
assert.deepEqual(edited.ambiguities, []);
const kind = structuredClone(base);
kind.edges[0].kind = "async";
assert.deepEqual(compare(base, kind).diff.edges[0].changedFields, ["kind"]);

const fewer = compare(old, parallel("read", "write"));
assert.equal(fewer.diff.edges.filter(e => e.status === "removed").length, 1);
const reused = compare(parallel("x", "y"), parallel("y"));
assert.equal(reused.diff.edges.find(e => e.status === "removed")?.left?.label, "x");
const ambiguous = compare(old, parallel("read", "update", "delete"));
assert.equal(ambiguous.ambiguities.length, 1);
assert.equal(ambiguous.ambiguities[0].leftIds.length, 2);
assert.equal(ambiguous.ambiguities[0].rightIds.length, 2);
assert.deepEqual(ambiguous.diff.edges.map(e => e.status).sort(),
  ["added", "added", "removed", "removed", "unchanged"]);

const spaced = flow("\n   A --> B  \n");
spaced.meta.createdAt = "2030-01-01T00:00:00Z";
spaced.layoutHints = { direction: "TB" };
spaced.nodes[0].ext = { custom: 123 };
spaced.edges[0].ext = { "seq.order": 9 };
const ignored = compare(base, spaced).diff;
assert.ok([...ignored.nodes, ...ignored.edges].every(e => e.status === "unchanged"));
console.log("  ok - graph comparison, compatibility, multiplicity and ambiguous edits");
