import cytoscape from "cytoscape";
import cytoscapeDagre from "cytoscape-dagre";
import type { GraphDocument } from "./graph-model";

cytoscape.use(cytoscapeDagre);

const SEQUENCE_COLUMN_WIDTH = 260;
const SEQUENCE_ROW_HEIGHT = 50;

/**
 * Preset x/y per participant for sequence diagrams: one row, left to
 * right, in first-appearance order (which is already the order
 * sequence-parser.ts inserts nodes in). Dagre's rank algorithm has no
 * concept of "declaration order" or `seq.order`, so a real layout
 * algorithm here would be a research project - this fixed row is the
 * pragmatic v1 the roadmap explicitly sanctions.
 */
export function sequenceParticipantPositions(
  doc: GraphDocument
): Record<string, { x: number; y: number }> {
  const positions: Record<string, { x: number; y: number }> = {};
  doc.nodes.forEach((n, i) => {
    positions[n.id] = { x: i * SEQUENCE_COLUMN_WIDTH, y: 0 };
  });
  return positions;
}

function sequenceMaxOrder(doc: GraphDocument): number {
  return doc.edges.reduce((max, e) => {
    const order = e.ext?.["seq.order"] as number | undefined;
    return order !== undefined ? Math.max(max, order) : max;
  }, -1);
}

/**
 * Explicit fit bounds for sequence diagrams. Cytoscape's own
 * boundingBox()/cy.fit() only look at node positions and each edge's
 * *logical* endpoints - they don't know about the source-endpoint/
 * target-endpoint style overrides igmToCy() uses to pin messages to
 * their time-ordered row, so an un-guided cy.fit() zooms in tight on
 * just the header row and every message ends up rendered off-screen.
 * Returns undefined for non-sequence diagrams so callers fall back to
 * Cytoscape's normal element-bounding-box fit.
 */
export function sequenceFitBounds(
  doc: GraphDocument
): { x1: number; y1: number; x2: number; y2: number } | undefined {
  if (doc.meta.diagramKind !== "sequence") return undefined;
  return {
    x1: -80,
    y1: -60,
    x2: Math.max(0, doc.nodes.length - 1) * SEQUENCE_COLUMN_WIDTH + 80,
    // +100 clears both the last message row and the lifelines' small
    // overrun past it (see igmToCy's lifelineY).
    y2: (sequenceMaxOrder(doc) + 1) * SEQUENCE_ROW_HEIGHT + 100,
  };
}

/** Convert an IGM document into Cytoscape elements. */
export function igmToCy(doc: GraphDocument): cytoscape.ElementDefinition[] {
  const isSequence = doc.meta.diagramKind === "sequence";
  const elements: cytoscape.ElementDefinition[] = [];
  const columnOf = new Map(doc.nodes.map((n, i) => [n.id, i]));
  // One row past the last message, so lifelines run a bit past the
  // final message instead of stopping exactly on it.
  const lifelineY = isSequence ? (sequenceMaxOrder(doc) + 2) * SEQUENCE_ROW_HEIGHT : 0;

  for (const n of doc.nodes) {
    // UML convention: interfaces are labeled above the name, not by shape.
    const label = n.kind === "interface" ? `«interface»\n${n.label}` : n.label;
    elements.push({
      group: "nodes",
      data: {
        id: n.id,
        label,
        kind: n.kind,
        parent: n.parent,
        line: n.sourceRef?.startLine,
      },
    });

    if (isSequence) {
      // Dashed vertical guide from each participant down through the
      // whole diagram, so a message's column is traceable by eye - the
      // one piece of standard sequence-diagram furniture still missing
      // once messages read top-to-bottom by row. This edge is perfectly
      // vertical (same x for both ends) - see the curve-style:straight
      // note on the seq-lifeline stylesheet rule for why that matters.
      const anchorId = `${n.id}::lifeline-end`;
      elements.push({
        group: "nodes",
        data: { id: anchorId, label: "", kind: "seq-anchor" },
        position: { x: (columnOf.get(n.id) ?? 0) * SEQUENCE_COLUMN_WIDTH, y: lifelineY },
      });
      elements.push({
        group: "edges",
        data: { id: `${n.id}::lifeline`, source: n.id, target: anchorId, kind: "seq-lifeline", directed: "no", label: "" },
      });
    }
  }

  for (const e of doc.edges) {
    const order = e.ext?.["seq.order"] as number | undefined;
    const isSelfMessage = isSequence && e.source === e.target;
    // Sequence messages get their order number prefixed onto the label
    // (rendering-only - doesn't touch the IGM); redundant with the row
    // position below, but cheap and removes any doubt about read order.
    const label = isSequence && order !== undefined
      ? `${order + 1}. ${e.label ?? ""}`.trim()
      : e.label ?? "";
    // The actual "looks like a sequence diagram" trick: participants
    // sit in one row (see sequenceParticipantPositions), and every
    // message's visual endpoint is pinned to a fixed offset *below*
    // its node via Cytoscape's source/target-endpoint (data-relative,
    // not absolute canvas coords - but since every participant shares
    // y=0, the same offset lands both ends on the same horizontal row).
    // That gives real top-to-bottom time order instead of a flowchart-
    // style tangle, without moving where the edge actually attaches
    // for trace/successors() purposes - only where it's drawn.
    let srcEndpoint: string | undefined;
    let tgtEndpoint: string | undefined;
    let target = e.target;

    if (isSequence && order !== undefined) {
      const rowY = (order + 1) * SEQUENCE_ROW_HEIGHT;
      srcEndpoint = `0 ${rowY}`;
      tgtEndpoint = `0 ${rowY}`;

      if (isSelfMessage) {
        // A real source===target edge (dx=0, dy=0) reliably corrupted
        // the shared node's rendered visibility - traced to Cytoscape's
        // default bezier curve-style breaking down when the horizontal
        // distance between source and target is exactly zero (the same
        // failure mode hits the lifeline edges below, fixed there with
        // curve-style:straight in the stylesheet). Routing self-messages
        // to a small anchor offset horizontally from the participant
        // sidesteps it by construction - dx is never zero - and the
        // anchor is still a real graph neighbor, so click-to-trace still
        // includes this message.
        const anchorId = `${e.id}::self-anchor`;
        const col = columnOf.get(e.source) ?? 0;
        elements.push({
          group: "nodes",
          data: { id: anchorId, label: "", kind: "seq-anchor" },
          position: { x: col * SEQUENCE_COLUMN_WIDTH + 40, y: rowY },
        });
        target = anchorId;
        tgtEndpoint = "0 0";
      }
    }

    elements.push({
      group: "edges",
      data: {
        id: e.id,
        source: e.source,
        target,
        label,
        kind: e.kind,
        directed: e.directed ? "yes" : "no",
        line: e.sourceRef?.startLine,
        ...(srcEndpoint ? { srcEndpoint, tgtEndpoint } : {}),
      },
    });
  }

  return elements;
}

/** dagre rankDir from IGM layout hints. */
export function rankDir(doc: GraphDocument): "TB" | "BT" | "LR" | "RL" {
  return doc.layoutHints?.direction ?? "TB";
}

/**
 * The one diagramKind-aware layout decision: sequence diagrams use the
 * fixed-row preset above (dagre has nothing meaningful to rank them
 * by); flow/state/class all keep the existing dagre layered layout,
 * per the roadmap's "state reuses flow nearly as-is" and "class needs
 * spacing/arrowheads, not a different algorithm" guidance.
 */
export function layoutOptions(doc: GraphDocument): cytoscape.LayoutOptions {
  if (doc.meta.diagramKind === "sequence") {
    const positions = sequenceParticipantPositions(doc);
    return {
      name: "preset",
      // Falls back to the node's own position for elements outside the
      // IGM (e.g. igmToCy's self-message anchor nodes), which are given
      // an explicit position at creation time instead of being in this map.
      positions: (node: cytoscape.NodeSingular) => positions[node.id()] ?? node.position(),
      // Don't let the layout's own fit run - it has the same
      // bounding-box blindness as cy.fit() (see sequenceFitBounds).
      // The caller fits explicitly afterward with correct bounds.
      fit: false,
    } as cytoscape.LayoutOptions;
  }
  return {
    name: "dagre",
    rankDir: rankDir(doc),
    nodeSep: 40,
    rankSep: 70,
    padding: 30,
  } as cytoscape.LayoutOptions;
}

const css = (v: string) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

/**
 * A real cylinder/database icon: flat sides, elliptical top and bottom
 * caps, plus a seam arc just under the top rim (the back of the top
 * ellipse, giving the layered "lid" look every cylinder icon has - a
 * single closed outline alone reads as a barrel/pill, not a cylinder).
 * Cytoscape has no built-in cylinder shape (checked its shape enum:
 * rectangle variants, ellipse, barrel, polygon, diamond, star, etc. -
 * nothing elliptical-capped), so this renders as a `background-image`
 * SVG instead of a `shape` value. Exported standalone so it's testable
 * without a DOM/Cytoscape instance, per this repo's "pure functions,
 * tested headlessly" convention.
 *
 * The root <svg> declares explicit width/height matching the viewBox,
 * not just the viewBox alone - browsers disagree on the fallback
 * intrinsic size of a viewBox-only SVG used as a background-image,
 * which threw off Cytoscape's background-fit scale-to-node-size math
 * in real-world testing (rendered many times too large, spilling off
 * the node entirely) despite looking correct in headless Chromium.
 */
export function datastoreCylinderSvg(fillColor: string, strokeColor: string): string {
  // viewBox matches the fixed node width/height set below exactly, so
  // background-fit needs no cropping or letterboxing to make the two
  // line up - width/height driven by the label (like every other node)
  // left the aspect ratio unpredictable, which is what caused the SVG
  // and the label's box to disagree about where the edges actually are.
  const body = "M5,16 A60,12 0 0,1 125,16 L125,54 A60,12 0 0,1 5,54 Z";
  const seam = "M5,16 A60,12 0 0,0 125,16";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="130" height="70" viewBox="0 0 130 70">` +
    `<path d="${body}" fill="${fillColor}" stroke="${strokeColor}" stroke-width="3"/>` +
    `<path d="${seam}" fill="none" stroke="${strokeColor}" stroke-width="3"/>` +
    `</svg>`
  );
}

export function buildStyle(): cytoscape.StylesheetJson {
  const C = {
    paper: css("--paper"), muted: css("--muted"), trace: css("--trace"),
    async: css("--async"), data: css("--data"), line: css("--line-faint"),
    raise: css("--ink-raise"), panel: css("--ink-panel"),
  };

  return [
    { selector: "node", style: {
        shape: "round-rectangle",
        "background-color": C.raise,
        "border-width": 1, "border-color": C.muted,
        label: "data(label)", color: C.paper,
        "font-family": "ui-monospace, Menlo, monospace", "font-size": 11,
        "text-valign": "center", "text-halign": "center",
        "text-wrap": "wrap", "text-max-width": "140",
        width: "label", height: "label",
        padding: "10px",
    }},
    /* process: Mermaid's plain rectangle and rounded-rectangle shapes both
       collapse to this kind (see mermaid-parser.ts's shape table) - it's
       the single most common flowchart node, so it gets its own sharp-
       cornered rectangle rather than silently falling through to the
       generic round-rectangle default (which stays reserved for shapes
       with no more specific kind, e.g. stadium/circle/asymmetric). No new
       color - shape alone carries the distinction, per this file's kind-
       is-meaning convention. */
    { selector: 'node[kind = "process"]', style: { shape: "rectangle" }},
    { selector: 'node[kind = "decision"]', style: { shape: "diamond", padding: "16px" }},
    /* datastore: matches Mermaid's [(...)] cylinder/database shape.
       Cytoscape's built-in "barrel" shape (cut corners, no elliptical
       curve) was tried first and rejected - at the aspect ratio a short
       label produces it read as a stretched keg, not a cylinder, and
       Cytoscape has no true cylinder primitive to fall back on. Rendered
       as an SVG background-image instead (see datastoreCylinderSvg
       above); the node's own shape/border/fill are hidden (opacity/width
       0) so only the SVG's curved silhouette is visible - a leftover
       rectangular fill would otherwise poke out around its curves.
       Fixed width/height (not label-driven, same pattern as the
       start/end pseudostate nodes below) matching the SVG's own viewBox
       exactly - letting width auto-fit the label put the box and the
       image's aspect ratio at odds, so text spilled past the visible
       cylinder edge under either "contain" (letterboxed) or "cover"
       (still slightly mismatched by rounding). Generous enough for
       typical short-to-medium datastore labels; text-wrap (inherited
       from the base node rule) is the safety net for longer ones. */
    { selector: 'node[kind = "datastore"]', style: {
        shape: "rectangle",
        "background-opacity": 0, "border-width": 0,
        "background-image": `data:image/svg+xml;utf8,${encodeURIComponent(datastoreCylinderSvg(C.raise, C.data))}`,
        "background-fit": "contain",
        color: C.data,
        width: 130, height: 70,
    }},
    { selector: 'node[kind = "container"]', style: {
        shape: "round-rectangle",
        "background-color": "#ffffff", "background-opacity": 0.02,
        "border-color": C.line, "border-width": 1,
        label: "data(label)", color: C.muted,
        "font-size": 10, "text-transform": "uppercase",
        "text-valign": "top", "text-halign": "center",
        "text-margin-y": -6, padding: "18px",
    }},
    /* state diagram pseudostates - small UML start/end glyphs */
    { selector: 'node[kind = "start"]', style: {
        shape: "ellipse", label: "",
        "background-color": C.paper, "border-width": 0,
        width: 16, height: 16, padding: "0px",
    }},
    { selector: 'node[kind = "end"]', style: {
        shape: "ellipse", label: "",
        "background-color": C.raise, "border-width": 4, "border-color": C.paper,
        width: 18, height: 18, padding: "0px",
    }},
    /* class diagram interfaces - dashed border, «interface» label handled in igmToCy */
    { selector: 'node[kind = "interface"]', style: { "border-style": "dashed" }},
    /* invisible anchor for sequence lifelines/self-messages (see
       igmToCy) - a real graph neighbor so trace works, never meant to
       be seen */
    { selector: 'node[kind = "seq-anchor"]', style: {
        label: "", "background-opacity": 0, "border-width": 0,
        width: 1, height: 1, padding: "0px", events: "no",
    }},
    { selector: "edge", style: {
        width: 1.5, "curve-style": "bezier",
        "line-color": C.muted, "target-arrow-color": C.muted, "source-arrow-color": C.muted,
        "target-arrow-shape": "triangle", "arrow-scale": 0.9,
        label: "data(label)", color: C.muted,
        "font-family": "ui-monospace, Menlo, monospace", "font-size": 9,
        "text-background-color": "#10141F", "text-background-opacity": 1,
        "text-background-padding": "2px",
        "z-index": 1,
    }},
    { selector: 'edge[kind = "async"]', style: {
        "line-style": "dashed", "line-color": C.async,
        "target-arrow-color": C.async, color: C.async,
    }},
    { selector: 'edge[directed = "no"]', style: { "target-arrow-shape": "none" }},
    /* sequence diagrams: the vertical lifeline guide under each
       participant (see igmToCy) - faint and behind everything else so
       messages and their labels stay the visual foreground.
       curve-style:straight is load-bearing, not cosmetic: this edge is
       perfectly vertical (dx=0 between source and target), and
       Cytoscape's default bezier curve-style was observed to corrupt
       the *source node's* rendered visibility entirely whenever dx=0
       (reproduced in isolation; same failure mode as a true self-loop,
       which is also dx=0). straight sidesteps whatever internal bezier
       control-point math divides by dx. */
    { selector: 'edge[kind = "seq-lifeline"]', style: {
        "curve-style": "straight",
        "line-style": "dashed", "line-color": C.line, width: 1,
        "target-arrow-shape": "none", "z-index": 0,
        events: "no",
    }},
    /* sequence diagrams: pin each message to its own horizontal row (see
       igmToCy's srcEndpoint/tgtEndpoint computation) so time reads
       top-to-bottom like a real sequence diagram, not left-to-right
       like a flowchart */
    { selector: "edge[srcEndpoint]", style: {
        "curve-style": "straight",
        "source-endpoint": "data(srcEndpoint)",
        "target-endpoint": "data(tgtEndpoint)",
    }},
    { selector: 'edge[kind = "return"]', style: { "line-style": "dashed" }},
    /* class diagram relationships - shape/fill/line convey kind, not
       color, so the palette stays quiet outside the amber trace */
    { selector: 'edge[kind = "inheritance"], edge[kind = "composition"], edge[kind = "aggregation"], edge[kind = "association"], edge[kind = "dependency"]',
      style: { "curve-style": "taxi", "taxi-direction": "auto" } },
    { selector: 'edge[kind = "inheritance"]', style: {
        "target-arrow-shape": "triangle", "target-arrow-fill": "hollow", "source-arrow-shape": "none",
    }},
    { selector: 'edge[kind = "composition"]', style: {
        "source-arrow-shape": "diamond", "source-arrow-fill": "filled", "target-arrow-shape": "none",
    }},
    { selector: 'edge[kind = "aggregation"]', style: {
        "source-arrow-shape": "diamond", "source-arrow-fill": "hollow", "target-arrow-shape": "none",
    }},
    { selector: 'edge[kind = "association"]', style: {
        "target-arrow-shape": "vee", "source-arrow-shape": "none",
    }},
    { selector: 'edge[kind = "dependency"]', style: {
        "line-style": "dashed", "target-arrow-shape": "vee", "source-arrow-shape": "none",
    }},
    /* the signature: amber trace */
    { selector: ".traced", style: {
        "border-color": C.trace, "border-width": 2, color: C.trace,
        "line-color": C.trace, "target-arrow-color": C.trace, "source-arrow-color": C.trace,
        "z-index": 10,
    }},
    { selector: "edge.traced", style: { width: 2.5 }},
    { selector: "node.traced", style: {
        "background-color": C.trace, "background-opacity": 0.08,
    }},
    /* datastore's border is baked into its SVG background-image (see
       above), not a real border-width - the generic ".traced" rule's
       border-color change has nothing to draw, so without this override
       a traced datastore node would be the one node that doesn't turn
       amber, breaking "the amber trace is the sole bold element,
       everywhere". Swap in an amber-stroked cylinder instead, and
       re-zero border-width/background-opacity - ".traced"/"node.traced"
       above set both back to nonzero (border-width: 2, opacity: 0.08),
       which without this override draws a second, rectangular amber
       outline around the already-amber cylinder. */
    { selector: 'node[kind = "datastore"].traced', style: {
        "background-image": `data:image/svg+xml;utf8,${encodeURIComponent(datastoreCylinderSvg(C.raise, C.trace))}`,
        "border-width": 0, "background-opacity": 0,
    }},
    { selector: "edge.added", style: {
        "line-color": "#58dbb2", "target-arrow-color": "#58dbb2", width: 3,
    }},
    { selector: "edge.removed", style: {
        "line-color": "#ff8990", "target-arrow-color": "#ff8990", "line-style": "dashed", width: 3,
    }},
    { selector: "edge.modified", style: {
        "line-color": C.trace, "target-arrow-color": C.trace, width: 3,
    }},
    { selector: "node.added", style: { "underlay-color": "#58dbb2", "underlay-opacity": 0.24 }},
    { selector: "node.removed", style: { "underlay-color": "#ff8990", "underlay-opacity": 0.24 }},
    { selector: "node.modified", style: { "underlay-color": C.trace, "underlay-opacity": 0.24 }},
    { selector: "node.projection", style: {
        shape: "round-rectangle", "border-style": "double", "border-width": 4,
    }},
    { selector: ".folded", style: { display: "none" }},
    { selector: ".outside-focus", style: { display: "none" }},
    { selector: ".dimmed", style: { opacity: 0.14 }},
    { selector: ".found", style: {
        "overlay-color": C.paper, "overlay-opacity": 0.18, "overlay-padding": "6px",
        opacity: 1,
    }},
  ] as unknown as cytoscape.StylesheetJson;
}
