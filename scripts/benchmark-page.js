import cytoscape from "cytoscape";
import { importGraph, indexGraph, impactAnalysis } from "../src/core";
import { buildStyle, igmToCy, layoutOptions } from "../src/cytoscape-setup";

export function runSample(shape) {
  const lines = ["flowchart LR"];
  if (shape === "dense") {
    for (let i = 0; i < 20; i++) for (let j = 20; j < 40; j++) lines.push("N" + i + " --> N" + j);
  } else {
    for (let i = 1; i < 200; i++) lines.push("N" + Math.floor((i - 1) / 2) + " --> N" + i);
    if (shape === "cyclic") for (let i = 100; i < 200; i++) lines.push("N" + i + " --> N0");
  }
  const source = lines.join("\n");
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;inset:0;width:960px;height:600px";
  document.body.append(host);
  const cy = cytoscape({ container: host, style: buildStyle() });
  try {
    const t0 = performance.now();
    const result = importGraph(source);
    if (!result.ok || result.warnings.length) throw Error("Benchmark import failed");
    const t1 = performance.now();
    const graph = indexGraph(result.doc);
    const t2 = performance.now();
    const builds = window.indexCount;
    for (let i = 0; i < 100; i++) {
      const id = graph.ids[i % graph.ids.length];
      impactAnalysis(graph, id, "up");
      impactAnalysis(graph, id, "down");
    }
    const t3 = performance.now();
    if (window.indexCount !== builds) throw Error("Query rebuilt graph");
    cy.add(igmToCy(result.doc));
    const t4 = performance.now();
    cy.layout(layoutOptions(result.doc)).run();
    cy.fit(undefined, 40);
    const t5 = performance.now();
    const canvas = document.createElement("canvas");
    canvas.width = 960;
    canvas.height = 600;
    const ctx = canvas.getContext("2d");
    const t6 = performance.now();
    cy.renderTo(ctx, cy.zoom(), cy.pan(), 1);
    ctx.getImageData(0, 0, 1, 1);
    return { nodes: graph.ids.length, edges: graph.edgeCount, import: t1-t0, index: t2-t1,
      queries100: t3-t2, add: t4-t3, layout: t5-t4, paint: performance.now()-t6 };
  } finally { cy.destroy(); host.remove(); }
}
