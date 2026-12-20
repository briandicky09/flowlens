import { strict as assert } from "node:assert";
import sample from "../examples/checkout.igm.json";
import legacy from "../tests/fixtures/igm-1.0.json";
import { importGraph, serializeGraph, type GraphIssue } from "./core";

function accepted(value: unknown) {
  const result = importGraph(JSON.stringify(value));
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.format, "igm-json");
  return result.doc;
}
function rejected(value: unknown, issue?: GraphIssue["code"]) {
  const result = importGraph(JSON.stringify(value), { format: "igm-json" });
  assert.ok(!result.ok);
  assert.ok(!("doc" in result));
  if (issue) assert.equal(result.issues?.[0].code, issue);
  else assert.equal(result.code, "invalid-input");
  return result.message;
}

const original = accepted(sample);
assert.deepEqual(original, sample);
const migrated = accepted(legacy);
assert.deepEqual(migrated, { ...legacy, meta: { ...legacy.meta, diagramKind: "flow" } });
assert.deepEqual(accepted(JSON.parse(serializeGraph(migrated))), migrated);
assert.equal(accepted({ ...legacy, meta: sample.meta }).meta.diagramKind, "flow");
assert.equal(accepted({ ...legacy, meta: { ...legacy.meta, diagramKind: "state" } }).meta.diagramKind, "state");
assert.match(rejected({ ...legacy, schemaVersion: "1.1" }), /diagramKind/);
assert.match(rejected({ ...legacy, schemaVersion: "2.0" }), /1.x/);
const ext = { "future.settings": { a: ["x", 2, true, null] } };
const future = { ...sample, schemaVersion: "1.2", ext, meta: { ...sample.meta, ext },
  nodes: sample.nodes.map(n => ({ ...n, ext })), edges: sample.edges.map(e => ({ ...e, ext })) };
assert.deepEqual(JSON.parse(serializeGraph(accepted(future))), future);

const [a, b] = sample.nodes;
const [e] = sample.edges;
rejected({ ...sample, nodes: [a, b, a] }, "duplicate-id");
rejected({ ...sample, edges: [e, e] }, "duplicate-id");
rejected({ ...sample, edges: [{ ...e, target: "absent" }] }, "missing-target");
rejected({ ...sample, nodes: [{ ...a, parent: b.id }, { ...b, parent: a.id }] }, "parent-cycle");
rejected({ ...sample, nodes: [{ ...a, parent: "absent" }, b] }, "missing-parent");
rejected({ ...sample, edges: [{ ...e, directed: "yes" }] });
rejected({ ...sample, edges: [{ ...e, ext: { "seq.order": -1 } }] });
rejected({ ...sample, meta: { ...sample.meta, createdAt: "bad" } });
rejected({ ...sample, nodes: [{ ...a, sourceRef: { file: "a", startLine: 0 } }, b] });
for (const value of [null, [], {}, { ...sample, nodes: [null] }]) rejected(value);
assert.equal(importGraph("{bad").ok, false);
assert.throws(() => serializeGraph({ ...original, nodes: [] }), /missing-source/);
console.log("  ok - IGM migration, schema, extensions and graph integrity");
