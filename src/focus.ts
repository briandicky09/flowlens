import type { Core, Position } from "cytoscape";
import { traceFlow, type GraphDocument, type GraphIndex, type Direction } from "./core";

export function initFocus(cy: Core, index: () => GraphIndex, direction: () => Direction | "both",
  selected: () => string | null, clear: () => void, refreshSearch: () => void) {
  const panel = document.querySelector<HTMLDetailsElement>("#focus")!;
  const root = panel.querySelector("select")!;
  const depth = panel.querySelector<HTMLInputElement>("#depth")!;
  const kinds = panel.querySelector<HTMLElement>("#edge-kinds")!;
  const status = panel.querySelector<HTMLElement>("[role=status]")!;
  let original: { zoom: number; pan: Position; positions: Map<string, Position> } | null = null;

  function restore() {
    const saved = original;
    original = null;
    if (!saved) return;
    cy.stop(true);
    cy.elements().removeClass("outside-focus traced");
    cy.nodes().not(":parent").positions(n => saved.positions.get(n.id())!);
    cy.resize();
    cy.viewport(saved);
    refreshSearch();
  }

  function update() {
    if (!panel.open || panel.hidden || !root.value) return;
    if (!depth.checkValidity()) {
      depth.reportValidity();
      return;
    }
    const allowed = new Set(Array.from(kinds.querySelectorAll<HTMLInputElement>(":checked"), el => el.value));
    const graph = index();
    const trace = traceFlow(graph, root.value, direction(), { maxDepth: depth.valueAsNumber, kinds: allowed });
    if (!trace) return;
    if (!original) {
      cy.stop(true);
      const positions = new Map<string, Position>();
      cy.nodes().forEach(n => { positions.set(n.id(), { ...n.position() }); });
      original = { zoom: cy.zoom(), pan: { ...cy.pan() }, positions };
    }
    const nodes = cy.nodes().filter(n => trace.nodeIds.has(n.id()));
    const visible = nodes.union(nodes.ancestors()).union(cy.edges().filter(e => trace.edgeIds.has(e.id())));
    cy.batch(() => {
      cy.elements().removeClass("outside-focus traced").not(visible).addClass("outside-focus");
      cy.getElementById(root.value).addClass("traced");
    });
    status.textContent = trace.nodeIds.size + " of " + graph.ids.length + " nodes · " + trace.edgeIds.size + (trace.edgeIds.size === 1 ? " edge" : " edges");
    refreshSearch();
    cy.resize();
    cy.fit(visible, 44);
  }

  function reset() {
    panel.open = false;
    root.value = "";
    depth.value = "1";
    kinds.querySelectorAll<HTMLInputElement>("input").forEach(el => el.checked = true);
    status.textContent = "Pick a node here or on the canvas.";
    restore();
  }

  function load(doc?: GraphDocument, incomplete = false) {
    reset();
    panel.hidden = doc?.meta.diagramKind !== "flow";
    if (!doc || panel.hidden) return;
    panel.querySelector<HTMLElement>("strong")!.hidden = !incomplete;
    root.replaceChildren(new Option("Choose node", ""));
    for (const { id, label, kind } of doc.nodes) {
      if (kind !== "container") root.add(new Option(label === id ? id : label + " [" + id + "]", id));
    }
    kinds.replaceChildren();
    for (const kind of [...new Set(doc.edges.map(e => e.kind))].sort()) {
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = true;
      box.value = kind;
      label.append(box, " " + kind);
      kinds.append(label);
    }
  }

  panel.ontoggle = () => {
    if (!panel.open) return reset();
    document.querySelector<HTMLDetailsElement>("#finder")!.open = false;
    if (!root.value) root.value = selected() ?? "";
    clear();
    update();
  };
  panel.onchange = e => {
    if (e.target === root && !root.value) reset();
    else update();
  };
  panel.querySelector("button")!.onclick = () => {
    reset();
    panel.querySelector("summary")!.focus();
  };
  return { load, reset, update, panel, pick(id: string) { root.value = id; update(); } };
}
