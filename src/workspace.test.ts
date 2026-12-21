import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Workspace, type WorkspaceEntry } from "./core";

function graph(entry: WorkspaceEntry) {
  assert.ok(entry.result.ok);
  return entry.result.doc;
}

assert.throws(() => new Workspace(" ", "Orders"), /ID/);
const ws = new Workspace("store", "Storefront");
assert.equal(ws.documents.length, 0);
const flow = ws.add({ name: "orders.mmd", source: "flowchart LR\nA --> B" });
const seq = ws.add({ name: "orders.mmd", source: "sequenceDiagram\nA->>B: submit" });
const dot = ws.add({ name: "orders.dot", source: "digraph { A:p -> B }" });
const json = ws.add({ name: "orders.json", source: readFileSync(
  new URL("../examples/parity/orders.igm.json", import.meta.url), "utf8") });
assert.equal(graph(flow).meta.diagramKind, "flow");
assert.equal(graph(seq).meta.diagramKind, "sequence");
assert.notEqual(flow.document.id, seq.document.id);
assert.equal(graph(dot).meta.sourceFormat, "dot");
assert.ok(dot.result.warnings.length);
assert.equal(graph(json).schemaVersion, "1.1");
assert.equal(graph(json).nodes.length, 6);
assert.equal(new Set(ws.documents.map(e => e.document.id)).size, 4);

const id = flow.document.id;
const snapshot = ws.snapshot();
assert.equal(snapshot.schemaVersion, "1.0");
assert.ok(!("result" in snapshot.documents[0]));
assert.equal(ws.update(id, { source: flow.document.source }), flow);
const renamed = ws.update(id, { name: "checkout.mmd" });
assert.equal(renamed.document.id, id);
assert.equal(graph(renamed).nodes[0].sourceRef?.file, "checkout.mmd");
assert.equal(snapshot.documents[0].name, "orders.mmd");
assert.throws(() => ws.update(id, { name: " " }), /blank/);
assert.equal(ws.get(id), renamed);

const broken = ws.update(id, { source: "erDiagram" });
assert.equal(broken.result.ok, false);
assert.equal(ws.snapshot().documents[0].source, "erDiagram");
assert.equal(ws.get(seq.document.id), seq);
assert.equal(ws.get(dot.document.id), dot);
assert.equal(ws.get(json.document.id), json);
const badJson = ws.add({ name: "draft.json", format: "igm-json", source: "{" });
assert.equal(badJson.result.ok, false);
assert.equal(ws.update(badJson.document.id, { source: "A --> B" }).result.ok, false);
assert.equal(ws.update(badJson.document.id, { format: null }).result.ok, true);
const repaired = ws.update(id, { source: "digraph { X -> Y }" });
assert.equal(graph(repaired).meta.sourceFormat, "dot");
assert.equal(ws.documents[0], repaired);
assert.equal(ws.remove(badJson.document.id), true);
assert.equal(ws.remove(badJson.document.id), false);
assert.throws(() => ws.update(badJson.document.id, {}), /Unknown/);
const empty = ws.add({ name: "draft.json", source: "" });
assert.notEqual(empty.document.id, badJson.document.id);
assert.equal(ws.snapshot().nextDocumentNumber, 7);
assert.equal(ws.snapshot().documents.length, 5);
console.log("Workspace identity, mixed imports, warnings, invalid drafts, recovery and snapshots passed");

const fixture = JSON.parse(readFileSync(new URL("../tests/fixtures/workspace-1.0.flowlens.json", import.meta.url), "utf8"));
const reopened = Workspace.restore(fixture);
assert.deepEqual(reopened.snapshot(), fixture);
assert.equal(graph(reopened.get("doc-4")!).nodes[0].sourceRef?.file, "orders.mmd");
assert.equal(reopened.get("doc-6")!.result.ok, false);
assert.equal(reopened.add({ name: "new", source: "" }).document.id, "doc-8");
const roundTrip = Workspace.restore(JSON.parse(JSON.stringify(ws.snapshot())));
assert.deepEqual(roundTrip.snapshot(), ws.snapshot());
assert.equal(graph(roundTrip.get(json.document.id)!).schemaVersion, "1.1");
assert.deepEqual(Workspace.restore(snapshot).snapshot(), snapshot);
for (const nextDocumentNumber of [0, 6, 0.5, "9", NaN, Infinity, Number.MAX_SAFE_INTEGER]) {
  assert.throws(() => Workspace.restore({ ...fixture, nextDocumentNumber }));
}
for (const invalid of [null, [], {}, { ...fixture, schemaVersion: "2.0" }, { ...fixture, name: "" },
  { ...fixture, documents: [...fixture.documents, fixture.documents[0]] },
  ...[null, { id: "doc-01" }, { source: 7 }, { format: {} }, { name: " " }].map(patch =>
    ({ ...fixture, documents: [patch && { ...fixture.documents[0], ...patch }] }))]) {
  assert.throws(() => Workspace.restore(invalid));
}
console.log("Workspace 1.0 fixture, ID gaps, schema checks and mixed-document round trips passed");
