# Graph importers

The [core](../src/core.ts) exports a synchronous text import API. Both the explorer and comparison view use it. Format detection and conversion belong to adapters. Traversal, comparison and layout consume the resulting IGM document.

## Read a source

```ts
import { importGraph } from "./src/core";

const result = importGraph("flowchart LR\nA --> B", {
  fileName: "docs/orders.mmd",
  format: "mermaid",
});
if (result.ok) {
  console.log(result.format, result.doc.nodes, result.warnings);
} else {
  console.error(result.code, result.message, result.line, result.issues);
}
```

The built-in formats are `mermaid`, `dot` and [`igm-json`](igm-json.md). Detection runs before the headerless Mermaid fallback. A Mermaid document retains the more specific `meta.sourceFormat` of `mermaid-flowchart`, `mermaid-sequence`, `mermaid-state` or `mermaid-class`. File names are provenance only. No file is opened. The default is `inline`.

## Directed DOT

Use `importGraph(text, { format: "dot", fileName: "services.dot" })` to select [the adapter](../src/dot.ts) explicitly. It reads a subset of the [Graphviz DOT language](https://graphviz.org/doc/info/lang.html) locally. The viewer computes its own layout.

- A named or anonymous `digraph` produces a flow document. IDs are case-sensitive. Unquoted keywords are case-insensitive. Quoted IDs may include whitespace, punctuation and escaped quotes.
- Standalone declarations create nodes. Arrow chains create any missing nodes and one directed edge per step. A later declaration can change a node label without changing its ID. Nodes retain their first source line.
- A simple label on a chain applies to every edge. Parallel edges keep separate ordinals. In a `strict digraph`, repeated pairs update the same edge. Comments, optional semicolons and numeric IDs are supported.
- Subgraphs, brace groups and ports cause the entire affected statement to be skipped with a line warning. Defaults, assignments and attributes other than label generate warnings. Check warnings before using a partial graph.
- Undirected graphs, HTML labels, concatenated strings, node lists and multiple graphs per input are outside this subset. Convert these constructs before importing. An undirected DOT declaration receives an explicit error while Mermaid `graph LR` still uses its original parser.

## Register an adapter

Implement [GraphImporter](../src/importer.ts) and pass it to `createImporter([mermaidImporter, adapter])` for an isolated reader. Add the adapter to the default registry in [parse-source.ts](../src/parse-source.ts) to expose it to both views. Keep the adapter independent of the DOM and Cytoscape.

1. Give the format a unique, stable ID matching `^[a-z][a-z0-9-]*$`. Duplicate IDs and missing fallback registrations are configuration errors.
2. Implement `detect(text)` as a side-effect-free test for a distinctive declaration. An explicit format bypasses detection, even when unknown. Automatic selection accepts exactly one match. Multiple matches produce `ambiguous-format` independently of order.
3. With no match, the default reader tries Mermaid for headerless flowcharts. A registry created without a fallback returns `unknown-format`. Use an explicit ID or a strict registry when accepting only known formats.
4. Implement `parse(text, fileName)`. Always parse the unmodified input. Preserve file names and one-based original line numbers in source references and warnings, including lines occupied by YAML and comments.
5. Return a typed [GraphDocument](../src/graph-model.ts) and warnings, or a failure for unusable input. Adapters must validate raw external data before constructing a document. The shared validator checks structural integrity and assumes typed input.

## Identity and diagnostics

Use explicit source node IDs with `meta.identityStrategy = "source-id"` when available. Preserve IDs across label edits. Prefer source identifiers to generated labels. For Mermaid edges, use source, target and the zero-based parallel ordinal. Ordinals distinguish occurrences within a document. The comparison engine matches equal signatures before treating residual edges as edits. Keep source-specific attributes in namespaced extension fields.

A skipped statement may leave a usable graph. Return a line-numbered warning so comparison can mark the result incomplete. For recognized unsupported syntax return `unsupported-input`. For malformed input that cannot produce a graph return `invalid-input`. Include a message, warnings and an optional source line. Unexpected programming errors are not converted to input failures.

The registry returns `invalid-graph` with structural issues for empty or duplicate IDs, missing endpoints, missing parents or containment cycles. A failure never exposes a document. Both views stop rendering the affected input. The legacy Mermaid-only `parseSource(text)` retains its original warnings-only behavior for compatibility.

## Checks

Run `npm test` for registry selection, failure propagation and parity with the golden parser fixtures. Run `npm run typecheck` for the DOM-free core and application. Build before running `npm run test:browser` to verify errors, recovery and comparison in the standalone viewer.

## Check equivalent inputs

Run `npm run test:parity` after `npm ci`. The [test](../src/importer-parity.test.ts) reads the same six nodes and seven directed edges from [Mermaid](../examples/parity/orders.mmd), [DOT](../examples/parity/orders.dot) and [IGM JSON](../examples/parity/orders.igm.json). The files intentionally declare nodes and edges in different orders. The retry edge closes a cycle. Queue has two parallel edges to Audit (one unlabeled and one labeled `replay`). Archive is isolated.

| Start | Upstream | Downstream |
| --- | --- | --- |
| Archive | none | none |
| Audit | Billing, Checkout, Orders, Queue | none |
| Billing | Checkout, Orders, Queue | Audit, Orders, Queue |
| Checkout | none | Audit, Billing, Orders, Queue |
| Orders | Billing, Checkout, Queue | Audit, Billing, Queue |
| Queue | Billing, Checkout, Orders | Audit, Billing, Orders |

These sets exclude the start node. The trace also highlights the selected node. Compare any two built-in samples in the browser to see zero structural changes. The test also checks edge direction, multiplicity, labels and a shortest path independently of input order, timestamps and source positions.

## Try a fourth importer locally

The [LINKS example](../examples/links-importer.ts) implements GraphImporter with an explicit header. Each subsequent line contains a single node ID or a source, target and optional one-word label. It preserves file and line references and numbers parallel edges separately. Invalid lines stop the import.

From the repository root, run the following command to check the example without changing the default registry.

```sh
node --import tsx --input-type=module <<'JS'
import { readFileSync } from "node:fs";
import { createImporter, mermaidImporter, dotImporter, igmJsonImporter, traverse } from "./src/core.ts";
import { linksImporter } from "./examples/links-importer.ts";

const read = createImporter([mermaidImporter, dotImporter, igmJsonImporter, linksImporter]);
const fileName = "examples/parity/orders.links";
const result = read(readFileSync(fileName, "utf8"), { fileName });
if (!result.ok) throw new Error(result.message);
const reachable = traverse(result.doc, "Queue", "down");
console.log(result.format, [...reachable.keys()].sort().join(", "));
JS
```

Expected output is `links Audit, Billing, Orders`. The test compares all six pairs of encodings. LINKS stays outside the production bundle.

To add a real adapter, put it in src, export it from [core.ts](../src/core.ts), register it in the default array in [parse-source.ts](../src/parse-source.ts) and extend the parity test with its format ID and fixture. Exercise automatic selection and malformed input. Browser paste and comparison use the registry directly. The file picker has its own extension allowlist.

For a small first contribution, try the [parallel-edge task](first-issue.md).
