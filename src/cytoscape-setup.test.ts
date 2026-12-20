/**
 * Tests for the pure, DOM-free pieces of cytoscape-setup.ts. The
 * stylesheet/rendering itself is visually QA'd (Playwright, ad hoc),
 * matching this project's existing convention for canvas-adjacent code
 * - see flowlens-handover.md.
 */
import { strict as assert } from "node:assert";
import { sequenceParticipantPositions, sequenceFitBounds, igmToCy, buildStyle, datastoreCylinderSvg } from "./cytoscape-setup";
import type { GraphDocument } from "./graph-model";

// buildStyle() reads CSS custom properties via getComputedStyle(document...),
// which don't exist under plain node/tsx (no DOM here, per this file's own
// header comment on canvas-adjacent code). The rule shapes/selectors we want
// to assert on don't depend on resolved color values, so a minimal stub is
// enough to let buildStyle() run without pulling in a real DOM.
(globalThis as any).document = { documentElement: {} };
(globalThis as any).getComputedStyle = () => ({ getPropertyValue: () => "" });

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ok - ${name}`);
  } catch (e) {
    console.error(`  FAIL - ${name}`);
    throw e;
  }
}

function sequenceDoc(): GraphDocument {
  return {
    schemaVersion: "1.1",
    meta: {
      sourceFormat: "mermaid-sequence",
      generator: "test",
      createdAt: "1970-01-01T00:00:00.000Z",
      identityStrategy: "source-id",
      diagramKind: "sequence",
    },
    nodes: [
      { id: "Alice", label: "Alice", kind: "participant" },
      { id: "Bob", label: "Bob", kind: "participant" },
      { id: "Carl", label: "Carl", kind: "participant" },
    ],
    edges: [
      { id: "Alice->Bob#0", source: "Alice", target: "Bob", kind: "message", directed: true, label: "hi", ext: { "seq.order": 0 } },
      { id: "Bob->Alice#0", source: "Bob", target: "Alice", kind: "return", directed: true, label: "hi back", ext: { "seq.order": 1 } },
    ],
  };
}

/* ------------------------------------------------------------------ */

test("sequence participants get a fixed row of x positions in declaration order", () => {
  const positions = sequenceParticipantPositions(sequenceDoc());
  assert.equal(positions["Alice"].y, 0);
  assert.equal(positions["Bob"].y, 0);
  assert.ok(positions["Alice"].x < positions["Bob"].x);
  assert.ok(positions["Bob"].x < positions["Carl"].x);
});

test("sequenceFitBounds covers every message row, not just the header", () => {
  const bounds = sequenceFitBounds(sequenceDoc())!;
  // 2 messages -> the last row is at order 1 -> (1+1)*50 = 100
  assert.ok(bounds.y2 >= 100);
  assert.ok(bounds.x2 > 0);
});

test("sequenceFitBounds is undefined for non-sequence diagrams", () => {
  const doc: GraphDocument = {
    schemaVersion: "1.1",
    meta: {
      sourceFormat: "mermaid-flowchart",
      generator: "test",
      createdAt: "1970-01-01T00:00:00.000Z",
      identityStrategy: "source-id",
      diagramKind: "flow",
    },
    nodes: [],
    edges: [],
  };
  assert.equal(sequenceFitBounds(doc), undefined);
});

test("igmToCy prefixes sequence edge labels with their 1-based order", () => {
  const els = igmToCy(sequenceDoc());
  const edges = els.filter((e) => e.group === "edges" && e.data.kind !== "seq-lifeline");
  assert.equal(edges[0].data.label, "1. hi");
  assert.equal(edges[1].data.label, "2. hi back");
});

test("igmToCy pins each sequence message to its own row, increasing with order", () => {
  const els = igmToCy(sequenceDoc());
  const edges = els.filter((e) => e.group === "edges" && e.data.kind !== "seq-lifeline");
  const rowOf = (s: string) => Number(s.split(" ")[1]);
  assert.ok(rowOf(edges[0].data.srcEndpoint as string) > 0);
  assert.ok(rowOf(edges[1].data.srcEndpoint as string) > rowOf(edges[0].data.srcEndpoint as string));
  // src and tgt land on the same row - that's what makes the line horizontal.
  assert.equal(rowOf(edges[0].data.srcEndpoint as string), rowOf(edges[0].data.tgtEndpoint as string));
});

test("igmToCy never emits a real source===target edge for self-messages", () => {
  const doc = sequenceDoc();
  doc.edges.push({ id: "Alice->Alice#0", source: "Alice", target: "Alice", kind: "message", directed: true, label: "reflect", ext: { "seq.order": 2 } });
  const els = igmToCy(doc);
  const selfEdge = els.find((e) => e.data.id === "Alice->Alice#0")!;
  // Routed to an invisible anchor node instead - a real source/target
  // self-loop was observed to corrupt the shared node's rendered
  // visibility once mixed with the manual endpoint overrides above.
  assert.notEqual(selfEdge.data.target, selfEdge.data.source);
  const anchor = els.find((e) => e.data.id === selfEdge.data.target)!;
  assert.equal(anchor.data.kind, "seq-anchor");
});

test("igmToCy gives every sequence participant a lifeline down to a shared anchor", () => {
  const els = igmToCy(sequenceDoc());
  const lifelines = els.filter((e) => e.data.kind === "seq-lifeline");
  // 3 participants (Alice, Bob, Carl) -> 3 lifelines, even though Carl
  // has no messages at all.
  assert.equal(lifelines.length, 3);
  const aliceLifeline = lifelines.find((e) => e.data.source === "Alice")!;
  const anchor = els.find((e) => e.data.id === aliceLifeline.data.target)!;
  assert.equal(anchor.data.kind, "seq-anchor");
});

test("igmToCy does not add srcEndpoint or lifelines for non-sequence diagrams", () => {
  const doc: GraphDocument = {
    schemaVersion: "1.1",
    meta: {
      sourceFormat: "mermaid-flowchart",
      generator: "test",
      createdAt: "1970-01-01T00:00:00.000Z",
      identityStrategy: "source-id",
      diagramKind: "flow",
    },
    nodes: [
      { id: "A", label: "A", kind: "node" },
      { id: "B", label: "B", kind: "node" },
    ],
    edges: [{ id: "A->B#0", source: "A", target: "B", kind: "flow", directed: true }],
  };
  const els = igmToCy(doc);
  const edge = els.find((e) => e.group === "edges")!;
  assert.equal("srcEndpoint" in edge.data, false);
  assert.equal(edge.data.label, "");
  assert.equal(els.some((e) => e.data.kind === "seq-lifeline"), false);
});

test("igmToCy prefixes interface node labels with the «interface» stereotype", () => {
  const doc: GraphDocument = {
    schemaVersion: "1.1",
    meta: {
      sourceFormat: "mermaid-class",
      generator: "test",
      createdAt: "1970-01-01T00:00:00.000Z",
      identityStrategy: "source-id",
      diagramKind: "class",
    },
    nodes: [{ id: "Shape", label: "Shape", kind: "interface" }],
    edges: [],
  };
  const els = igmToCy(doc);
  assert.equal(els[0].data.label, "«interface»\nShape");
});

test("buildStyle gives node[kind = \"process\"] a shape distinct from the base node default", () => {
  const stylesheet = buildStyle() as unknown as { selector: string; style: Record<string, unknown> }[];
  const base = stylesheet.find((r) => r.selector === "node");
  const process = stylesheet.find((r) => r.selector === 'node[kind = "process"]');
  assert.ok(base, "base node rule should exist");
  assert.ok(process, 'node[kind = "process"] rule should exist');
  assert.notEqual(process!.style.shape, base!.style.shape);
});

test("datastoreCylinderSvg embeds the given fill and stroke colors and draws a top-seam arc", () => {
  const svg = datastoreCylinderSvg("#111111", "#4FB8A8");
  assert.ok(svg.startsWith("<svg"), "should be an SVG document");
  // Explicit width/height (not just viewBox) is required: browsers
  // disagree on the fallback intrinsic size of a viewBox-only SVG used
  // as a background-image (some default to 300x150, some to something
  // else), which threw off background-fit's scale-to-node-size math in
  // at least one real browser and rendered the cylinder many times too
  // large, spilling off-canvas.
  assert.ok(svg.includes('width="130"') && svg.includes('height="70"'), "svg must declare explicit width/height matching its viewBox, not rely on browsers to infer an intrinsic size");
  assert.ok(svg.includes("#111111"), "fill color should appear in the markup");
  assert.ok(svg.includes("#4FB8A8"), "stroke color should appear in the markup");
  // Two <path> elements: the outer body silhouette, and the top-rim seam arc
  // that gives the layered "lid" illusion real cylinder icons have - a
  // single closed outline reads as a barrel/pill, not a cylinder.
  assert.equal((svg.match(/<path/g) ?? []).length, 2);
});

test("buildStyle renders node[kind = \"datastore\"] as the cylinder SVG, not a built-in shape - Cytoscape has no true cylinder primitive", () => {
  const stylesheet = buildStyle() as unknown as { selector: string; style: Record<string, unknown> }[];
  const datastore = stylesheet.find((r) => r.selector === 'node[kind = "datastore"]');
  assert.ok(datastore, 'node[kind = "datastore"] rule should exist');
  assert.equal(typeof datastore!.style["background-image"], "string");
  assert.ok((datastore!.style["background-image"] as string).startsWith("data:image/svg+xml"));
  // The node's own shape must be fully invisible so only the SVG cylinder
  // renders - otherwise a rectangular fill/border shows through around the
  // SVG's curved silhouette.
  assert.equal(datastore!.style["background-opacity"], 0);
  assert.equal(datastore!.style["border-width"], 0);
});

test("buildStyle gives node[kind = \"datastore\"] a fixed width/height instead of the label-driven default", () => {
  const stylesheet = buildStyle() as unknown as { selector: string; style: Record<string, unknown> }[];
  const base = stylesheet.find((r) => r.selector === "node");
  const datastore = stylesheet.find((r) => r.selector === 'node[kind = "datastore"]');
  assert.ok(base, "base node rule should exist");
  assert.ok(datastore, 'node[kind = "datastore"] rule should exist');
  // Label-driven width/height sized the box independently of the SVG's
  // own aspect ratio, so the label spilled past the visible cylinder
  // edge under either "contain" (letterboxed) or "cover" (rounding still
  // left a mismatch) - a fixed size matching the SVG's viewBox exactly
  // is what actually closed the gap.
  assert.notEqual(datastore!.style.width, base!.style.width);
  assert.notEqual(datastore!.style.height, base!.style.height);
  assert.equal(typeof datastore!.style.width, "number");
  assert.equal(typeof datastore!.style.height, "number");
});

console.log(`\n${passed} tests passed`);
