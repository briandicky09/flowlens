import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { linksImporter } from "../examples/links-importer";
import {
  compareGraphs, createImporter, dotImporter, igmJsonImporter, importGraph,
  mermaidImporter, pathChanges, traceFlow, traverse, witness,
} from "./core";

// Independent expectations catch mistakes common to all importers.
// The selected node is excluded even when a cycle leads back to it.
const expected = {
  Archive:  { up: [], down: [] },
  Audit:    { up: ["Billing", "Checkout", "Orders", "Queue"], down: [] },
  Billing:  { up: ["Checkout", "Orders", "Queue"], down: ["Audit", "Orders", "Queue"] },
  Checkout: { up: [], down: ["Audit", "Billing", "Orders", "Queue"] },
  Orders:   { up: ["Billing", "Checkout", "Queue"], down: ["Audit", "Billing", "Queue"] },
  Queue:    { up: ["Billing", "Checkout", "Orders"], down: ["Audit", "Billing", "Orders"] },
};
const connections = [
  "Billing->Orders:retry", "Checkout->Orders", "Orders->Audit",
  "Orders->Queue", "Queue->Audit", "Queue->Audit:replay", "Queue->Billing",
];

const extended = createImporter([mermaidImporter, dotImporter, igmJsonImporter, linksImporter]);
const badInput = extended("LINKS\nA B\nA -> B");
assert.ok(!badInput.ok && badInput.code === "invalid-input" && badInput.line === 3);

const fixtures = [
  ["mermaid", "orders.mmd"],
  ["dot", "orders.dot"],
  ["igm-json", "orders.igm.json"],
  ["links", "orders.links"],
];

const graphs = fixtures.map(([format, fileName]) => {
  const source = readFileSync(new URL("../examples/parity/" + fileName, import.meta.url), "utf8");
  const result = extended(source, { fileName });
  if (format !== "links") {
    const builtIn = importGraph(source, { fileName });
    assert.ok(builtIn.ok && builtIn.format === format, fileName);
  }
  assert.ok(result.ok, JSON.stringify(result));
  assert.equal(result.format, format);
  assert.deepEqual(result.warnings, [], fileName);
  const { doc } = result;
  if (format === "links") {
    assert.deepEqual(doc.edges[0].sourceRef, { file: fileName, startLine: 2 });
  }
  assert.equal(doc.meta.identityStrategy, "source-id");
  assert.deepEqual(doc.nodes.map(n => n.id).sort(), Object.keys(expected).sort(), fileName);
  assert.deepEqual(doc.edges.map(e => {
    assert.equal(e.directed, true, fileName);
    return e.source + "->" + e.target + (e.label ? ":" + e.label : "");
  }).sort(), connections, fileName);

  for (const [id, directions] of Object.entries(expected)) {
    for (const dir of ["up", "down"] as const) {
      const tree = traverse(doc, id, dir);
      const trace = traceFlow(doc, id, dir);
      const context = [format, id, dir].join(" ");
      assert.ok(tree && trace, context);
      assert.deepEqual([...tree.keys()].sort(), directions[dir], context);
      assert.deepEqual(trace.nodeIds, new Set([id, ...directions[dir]]), context);
    }
  }
  assert.deepEqual(witness(traverse(doc, "Checkout", "down")!, "Audit", "down"),
    ["Checkout", "Orders", "Audit"], fileName);
  const queueDown = traceFlow(doc, "Queue", "down")!;
  const queueToAuditIds = doc.edges
    .filter(e => e.source === "Queue" && e.target === "Audit")
    .map(e => e.id);
  assert.equal(queueToAuditIds.length, 2, fileName);
  for (const edgeId of queueToAuditIds) {
    assert.ok(queueDown.edgeIds.has(edgeId), `${fileName} missing ${edgeId} in Queue downstream trace`);
  }
  return doc;
});

for (const [i, left] of graphs.entries()) {
  for (const right of graphs.slice(i + 1)) {
    const result = compareGraphs(left, right);
    assert.ok(result.ok);
    assert.deepEqual(result.ambiguities, []);
    for (const item of [...result.diff.nodes, ...result.diff.edges]) {
      assert.equal(item.status, "unchanged", item.id);
    }
    for (const id of Object.keys(expected)) {
      for (const dir of ["up", "down"] as const) {
        assert.deepEqual(pathChanges(left, right, id, dir).changes, [], id + " " + dir);
      }
    }
  }
}
console.log("  ok - importer parity across Mermaid, DOT, IGM JSON and a local adapter");
