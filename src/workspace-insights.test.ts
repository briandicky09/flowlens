import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { workspaceInsights, Workspace } from "./core";

const data = JSON.parse(readFileSync(new URL("../tests/fixtures/workspace-1.2.flowlens.json", import.meta.url), "utf8"));
const ws = Workspace.restore(data);
function counts() {
  const s = workspaceInsights(ws);
  return [s.confirmed.length, s.singles.length, s.candidates.length, s.failed.length];
}
const rejection = ws.matching.decisions.find(r => r.type === "reject")!;
ws.matching.remove(rejection);
if (rejection.type !== "reject") throw new Error("Expected rejection");
assert.deepEqual([...workspaceInsights(ws).formats].map(([key, docs]) => [key, docs.length]), [["mermaid", 5], ["dot", 1]]);
// OrderService and Checkout are confirmed. Both the alias and the participant ID suggest pairs.
assert.deepEqual(counts(), [2, 5, 2, 0]);
ws.matching.decide(ws.matching.resolve(rejection.left)!, ws.matching.resolve(rejection.right)!, "reject");
assert.deepEqual(counts(), [2, 5, 1, 0]);
ws.update("doc-4", {source:"erDiagram"});
assert.deepEqual(counts(), [1, 6, 0, 1]);
ws.remove("doc-2");
assert.deepEqual(counts(), [1, 5, 0, 1]);
