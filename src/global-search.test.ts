import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { workspaceSearch, Workspace } from "./core";

const data = JSON.parse(readFileSync(new URL("../tests/fixtures/workspace-1.2.flowlens.json", import.meta.url), "utf8"));
const ws = Workspace.restore(data);
const { search } = workspaceSearch(ws);
assert.deepEqual(search(" Orders API ").map(r => [r.type, r.documentId]),
  [["alias", "doc-1"], ["entity", "doc-3"]]);
assert.deepEqual(search("orderservice", { type: "entity" }).map(r => r.documentId), ["doc-1", "doc-5"]);
assert.equal(search("orders api", { documentId: "doc-3", kind: "participant" }).length, 1);
assert.equal(search("deployment.dot")[0].documentId, "doc-2");
assert.deepEqual(ws.snapshot(), data);
ws.update("doc-1", { source: "erDiagram" });
const changed = workspaceSearch(ws);
assert.equal(changed.search("Orders API", { type: "alias" }).length, 0);
assert.equal(changed.search("", { documentId: "doc-1" }).length, 1);
console.log("Workspace search passed");
