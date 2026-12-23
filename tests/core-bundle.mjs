import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { analyzeSource, compareSources, compareGraphs, reviewChanges } from "../dist/core/flowlens.mjs";

assert.equal(typeof document, "undefined");
for (const ext of ["mmd", "dot", "igm.json"]) {
  const fileName = "orders." + ext;
  const text = await readFile(new URL("../examples/parity/" + fileName, import.meta.url), "utf8");
  const report = analyzeSource({ text, fileName });
  assert.ok(report.ok);
  assert.equal(report.insights.nodeCount, 6);
  assert.deepEqual(report.insights.cyclicGroups, [["Billing", "Orders", "Queue"]]);
  assert.deepEqual(report, analyzeSource({ text, fileName }));
}
const before = { text: "flowchart LR\nA --> B", fileName: "before.mmd" };
const after = { text: before.text + "\nB --> C\n???", fileName: "after.mmd" };
const result = compareSources(before, after);
assert.ok(result.ok);
assert.equal(result.left.doc.edges[0].sourceRef.file, before.fileName);
assert.deepEqual(result.warnings.right.map(w => w.line), [4]);
assert.deepEqual(result.diff, compareGraphs(result.left.doc, result.right.doc).diff);
const review = reviewChanges(before, after);
assert.deepEqual(review.nodes, result.diff.nodes);
assert.deepEqual(review.edges, result.diff.edges);
assert.equal(JSON.stringify(review).includes("createdAt"), false);
assert.deepEqual(review, reviewChanges(before, after));
assert.equal(analyzeSource({ text: "" }).code, "empty-input");
assert.equal(compareSources(before, { text: "flowchart LR" }).reason, "empty-input");
assert.equal(compareSources(before, { text: "sequenceDiagram\nA->>B: hi" }).reason, "diagram-kind");
const invalid = compareSources({ text: "erDiagram" }, { text: "{", format: "igm-json" });
assert.equal(invalid.reason, "import");
assert.equal(invalid.left.code, "unsupported-input");
assert.equal(invalid.right.ok, false);
assert.equal("diff" in invalid, false);
console.log("Standalone ESM analysis, comparison and diagnostics passed in Node");
