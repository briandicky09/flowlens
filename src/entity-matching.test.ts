import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { Workspace } from "./core";

const fixture = JSON.parse(readFileSync(new URL("../tests/fixtures/workspace-1.1.flowlens.json", import.meta.url), "utf8"));
const ws = Workspace.restore(fixture);
assert.deepEqual(ws.snapshot(), fixture);
const get = (documentId: string, elementId: string) =>
  ws.entities.get({ workspaceId: ws.id, documentId, elementId })!;
const a = get("doc-1", "OrderService");
const b = get("doc-2", "order-service");
const c = get("doc-3", "Orders");
const book = ws.matching;
assert.ok(a && b && c);
assert.equal(book.decisions.some(r => book.unresolved(r)), false);
assert.deepEqual(book.members(a), [a, b]);
assert.deepEqual(book.members(c), [c]);
assert.equal(book.candidates(a).length, 0);
assert.throws(() => book.decide(b, c, "confirm"), /rejected/);
assert.throws(() => book.decide(b, a, "confirm"), /existing/);
assert.equal(book.canUndo, false);
book.remove(book.decisions[2]);
assert.deepEqual(book.candidates(a).find(x => x.item === c)?.evidence, ["Alias"]);
book.decide(b, c, "confirm");
assert.deepEqual(book.members(a), [a, b, c]);
book.split(b);
assert.deepEqual(book.members(a), [a]);
assert.deepEqual(book.members(c), [c]);
book.undo();
assert.deepEqual(book.members(b), [a, b, c]);
book.undo();
book.undo();
assert.deepEqual(ws.snapshot(), fixture);
ws.update("doc-2", { name: "renamed.dot" });
assert.equal(book.members(a).length, 2);
ws.update("doc-2", { source: "erDiagram" });
assert.equal(book.unresolved(book.decisions[1]), true);
assert.deepEqual(book.members(a), [a]);
assert.throws(() => book.split(b), /changed/);
assert.ok(Workspace.restore(ws.snapshot()).matching.decisions.length);
ws.remove("doc-2");
assert.equal(book.decisions.length, 2);
assert.equal(book.canUndo, false);
const [alias, link, reject] = fixture.matching;
for (const matching of [null, [{}], [link, link], [{...alias, alias:" "}], [{...link, right:["missing"]}],
  [link, reject, { ...link, left: link.right, right: reject.right }]]) {
  assert.throws(() => Workspace.restore({ ...fixture, matching }));
}
const fresh = Workspace.restore({ ...fixture, matching: [] });
const [left, right] = fresh.entities.all().filter(x => x.elementId.toLowerCase().replace("-", "") === "orderservice");
assert.deepEqual(fresh.matching.candidates(left)[0].evidence, ["Normalized ID", "Normalized label"]);
assert.equal(fresh.matching.members(left).length, 1);
fresh.matching.decide(left, right, "confirm");
assert.equal(fresh.snapshot().schemaVersion, "1.1");
fresh.matching.undo();
assert.equal(fresh.snapshot().schemaVersion, "1.0");
console.log("Entity candidates, alias, rejection, transitive conflicts, split, undo and restore passed");
