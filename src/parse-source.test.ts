import { strict as assert } from "node:assert";
import { parseSource } from "./parse-source";

const yaml = ["---", "title: Test", "---"];
const comments = ["", "  %% classDiagram", "  "];
const regression = [...yaml, "sequenceDiagram", " A->>B: hello"].join("\n");
const { doc, warnings } = parseSource(regression);
assert.equal(doc.meta.diagramKind, "sequence");
assert.equal(doc.nodes.length, 2);
assert.equal(doc.edges.length, 1);
assert.equal(doc.edges[0].sourceRef?.startLine, 5);
assert.deepEqual(warnings, []);
assert.deepEqual(parseSource(regression + "\n???").warnings.map(w => w.line), [6]);

for (const [kind, header, edge] of [
  ["flow", "flowchart LR", "A --> B"],
  ["flow", "graph TD", "A --> B"],
  ["sequence", "sequenceDiagram", "A->>B: hello"],
  ["state", "stateDiagram", "A --> B"],
  ["state", "stateDiagram-v2", "A --> B"],
  ["class", "classDiagram", "A --> B"],
  ["class", "classDiagram-v2", "A --> B"],
]) {
  for (const prefix of [[], yaml, comments, [...yaml, ...comments]]) {
    const source = [...prefix, "  " + header, edge].join("\r\n");
    const result = parseSource(source);
    assert.equal(result.doc.meta.diagramKind, kind, source);
    assert.deepEqual(result.warnings, [], source);
    assert.equal(result.doc.edges[0].sourceRef?.startLine, prefix.length + 2, source);
    if (kind === "state" && prefix.includes("---")) {
      assert.equal(result.doc.meta.entityBinding?.entityId, "Test");
    }
  }
}

assert.equal(parseSource("  \n\t").doc.nodes.length, 0);
assert.equal(parseSource("%% comment\nA --> B").doc.edges.length, 1);
assert.equal(parseSource("pie --> B").doc.edges.length, 1);
for (const header of ["pie title Orders", "gantt", "erDiagram"]) {
  const result = parseSource([...yaml, "%% comment", header, "A --> B"].join("\n"));
  assert.equal(result.doc.nodes.length, 0);
  assert.equal(result.warnings[0].line, 5);
  assert.match(result.warnings[0].message, /unsupported/i);
}
console.log("  ok - source dispatch, original positions and fallback");
