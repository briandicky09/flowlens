import { strict as assert } from "node:assert";
import { createImporter, importGraph, mermaidImporter, type GraphImporter } from "./core";

const text = "---\ntitle: Example\n---\n%% example\nsequenceDiagram\nA->>B: ping\n???";
const sequence = importGraph(text, { fileName: "docs/example.mmd" });
assert.ok(sequence.ok);
assert.equal(sequence.format, "mermaid");
assert.equal(sequence.doc.meta.sourceFormat, "mermaid-sequence");
assert.equal(sequence.doc.meta.identityStrategy, "source-id");
assert.equal(sequence.doc.edges[0].sourceRef?.file, "docs/example.mmd");
assert.equal(sequence.doc.edges[0].sourceRef?.startLine, 6);
assert.deepEqual(sequence.warnings.map(w => w.line), [7]);

const headerless = importGraph("A --> B");
assert.ok(headerless.ok);
assert.equal(headerless.doc.edges.length, 1);
assert.equal(headerless.doc.edges[0].sourceRef?.file, "inline");
const unsupported = importGraph("%% first\nerDiagram\nA --> B");
assert.ok(!unsupported.ok);
assert.equal(unsupported.code, "unsupported-input");
assert.equal(unsupported.line, 2);
assert.ok(!("doc" in unsupported));

const fixture: GraphImporter = {
  id: "fixture",
  detect: input => input.startsWith("flowchart"),
  parse: (_, file) => mermaidImporter.parse("graph LR\nX --> Y", file),
};
const custom = createImporter([mermaidImporter, fixture]);
const tied = custom("flowchart LR\nA --> B");
assert.ok(!tied.ok);
assert.equal(tied.code, "ambiguous-format");
assert.deepEqual(createImporter([fixture, mermaidImporter])("flowchart LR\nA --> B"), tied);
const explicit = custom("anything", { format: "fixture", fileName: "demo" });
assert.ok(explicit.ok);
assert.equal(explicit.format, "fixture");
assert.equal(explicit.doc.edges[0].sourceRef?.file, "demo");
for (const failure of [custom("anything"), importGraph(text, { format: "bogus" })]) {
  assert.ok(!failure.ok);
  assert.equal(failure.code, "unknown-format");
}
assert.throws(() => createImporter([fixture, fixture]), /duplicate/);
assert.throws(() => createImporter([{ ...fixture, id: "Bad ID" }]), /Invalid/);
assert.throws(() => createImporter([], "missing"), /fallback/);

const invalid = createImporter([{
  ...fixture,
  parse() {
    const doc = structuredClone(headerless.doc);
    doc.edges[0].target = "unknown";
    return { doc, warnings: [{ line: 1, message: "warning" }] };
  },
}])("flowchart LR");
assert.ok(!invalid.ok);
assert.equal(invalid.code, "invalid-graph");
assert.equal(invalid.issues?.[0].code, "missing-target");
assert.equal(invalid.warnings.length, 1);
assert.ok(!("doc" in invalid));
console.log("  ok - importer selection, diagnostics, source provenance and validation");
