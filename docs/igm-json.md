# IGM JSON interchange

[Schema 1.1](../schemas/igm-1.1.schema.json) · [Minimal flow](../examples/checkout.igm.json) · [Legacy fixture](../tests/fixtures/igm-1.0.json)

An IGM file contains a single GraphDocument. It carries the graph, provenance and layout hints. It omits editor text, comments, warnings and the current camera or selection. Keep the original Mermaid file if you need to edit its syntax later.

## Try a round trip

Open the Checkout demo and choose **Export JSON**. Use **Open JSON** to replace the editor with that file. An invalid file leaves the editor unchanged. For comparison, paste the JSON into Before and the original Mermaid into After. Both must be flowcharts with matching identity strategies. The report should show no structural changes.

The browser disables JSON export while editing, on empty input or unresolved parser warnings, and hides it in comparison mode. This prevents accidentally saving partial input or a synthetic graph that merges two versions.

Run this example from the repository root with `node --import tsx --input-type=module` using standard input.

```js
import { importGraph, serializeGraph } from "./src/core.ts";
const first = importGraph("flowchart LR\nCheckout --> Orders");
if (!first.ok) throw new Error(first.message);
const text = serializeGraph(first.doc);
const second = importGraph(text, { format: "igm-json" });
if (!second.ok) throw new Error(second.message);
console.log(second.doc.nodes.map(node => node.id));
```

## Compatibility

- The importer recognizes an opening brace or bracket after whitespace. Only a JSON object matching the document schema is valid. Use the explicit format ID `igm-json` to bypass detection.
- For version `1.0` only, a missing `meta.diagramKind` becomes `flow` before validation. The original version, generator and timestamps stay intact. An explicit kind is preserved. A missing kind in 1.1 or later is an error.
- The bundled Draft 7 schema checks the normalized 1.x document, including source positions, metadata and reserved extension types. New minor versions may add fields. Unknown fields and extension data survive import and export. Other major versions are rejected.
- The registry then checks ID uniqueness across nodes and edges, endpoints, parent references and containment cycles. Ordinary graph cycles are valid. Schema errors return `invalid-input`. Reference errors return `invalid-graph` with structured issues.
- The exporter validates typed documents before writing. It throws for invalid graph data. JSON output preserves graph values rather than original indentation or key formatting.
- FlowLens validates against the bundled schema offline. It does not download schemas named by the input. Review source file names and extension data before sharing.
