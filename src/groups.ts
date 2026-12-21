import type { Core, ElementDefinition } from "cytoscape";
import type { GraphDocument } from "./core";

// Originals stay mounted, including their positions, selection and trace classes.
export function projectGroups(cy: Core, doc: GraphDocument, collapsed: ReadonlySet<string>) {
  cy.elements(".projection").remove();
  cy.elements(".folded").removeClass("folded");
  const owners = new Map<string, string>();
  if (!collapsed.size) return owners;
  const elements: ElementDefinition[] = [];
  let serial = 0;
  function unique() {
    let id: string;
    do { id = "__fold_" + serial++; } while (cy.getElementById(id).length);
    return id;
  }
  for (const id of collapsed) {
    const group = cy.getElementById(id);
    if (!group.length || group.ancestors().map(n => n.id()).some(parent => collapsed.has(parent))) continue;
    const proxy = unique();
    const members = group.descendants().union(group).map(n => n.id());
    for (const member of members) owners.set(member, proxy);
    const count = group.descendants().filter(n => n.data("kind") !== "container").length;
    elements.push({
      group: "nodes", classes: "projection", grabbable: false, selectable: false,
      position: { ...group.position() },
      data: { id: proxy, parent: group.data("parent"), groupId: id, members, count,
        label: group.data("label") + " · " + count, kind: "collapsed" },
    });
  }
  const bundles = new Map<string, string[]>();
  for (const edge of doc.edges) {
    if (!owners.has(edge.source) && !owners.has(edge.target)) continue;
    let source = owners.get(edge.source) ?? edge.source;
    let target = owners.get(edge.target) ?? edge.target;
    if (source === target) continue;
    if (!edge.directed && source > target) [source, target] = [target, source];
    const key = JSON.stringify([source, target, edge.directed, edge.kind]);
    const members = bundles.get(key) ?? [];
    if (!members.length) {
      bundles.set(key, members);
      elements.push({ group: "edges", classes: "projection", selectable: false,
        data: { id: unique(), source, target, members, kind: edge.kind, directed: edge.directed ? "yes" : "no" } });
    }
    members.push(edge.id);
  }
  for (const el of elements) {
    if (el.group !== "edges") continue;
    el.data.count = el.data.members.length;
    el.data.label = "×" + el.data.count;
  }
  cy.batch(() => {
    const hidden = cy.nodes().filter(n => owners.has(n.id()));
    hidden.union(hidden.connectedEdges()).addClass("folded");
    cy.add(elements);
  });
  syncGroups(cy);
  return owners;
}

export function syncGroups(cy: Core) {
  const proxies = cy.elements(".projection");
  if (!proxies.length) return;
  const active = cy.elements(".traced").not(".projection").length > 0;
  proxies.forEach(el => {
    if (el.isNode()) {
      el.toggleClass("found", (el.data("members") as string[]).some(id => cy.getElementById(id).hasClass("found")));
    }
    const hit = (el.data("members") as string[]).some(id => cy.getElementById(id).hasClass("traced"));
    el.toggleClass("traced", hit).toggleClass("dimmed", active && !hit);
  });
}

export function initGroups(cy: Core) {
  const bar = document.querySelector<HTMLElement>("#groups")!;
  const select = bar.querySelector("select")!;
  const toggle = bar.querySelector("button")!;
  const expand = bar.querySelector<HTMLButtonElement>("#expand-all")!;
  const collapsed = new Set<string>();
  let doc: GraphDocument | undefined;
  let owners = new Map<string, string>();

  function buttons() {
    toggle.textContent = collapsed.has(select.value) ? "Expand" : "Collapse";
    expand.disabled = !collapsed.size;
  }
  function redraw() {
    if (doc) owners = projectGroups(cy, doc, collapsed);
    buttons();
  }
  function change(id: string) {
    if (bar.hidden || !id) return;
    select.value = id;
    if (collapsed.has(id)) collapsed.delete(id);
    else collapsed.add(id);
    redraw();
  }
  function reset() {
    collapsed.clear();
    redraw();
  }
  select.onchange = buttons;
  toggle.onclick = () => change(select.value);
  expand.onclick = reset;
  function load(input?: GraphDocument) {
    doc = input?.meta.diagramKind === "flow" ? input : undefined;
    collapsed.clear();
    owners.clear();
    const groups = doc?.nodes.filter(n => n.kind === "container") ?? [];
    bar.hidden = !groups.length;
    select.replaceChildren(...groups.map(n => new Option(n.label === n.id ? n.id : n.label + " [" + n.id + "]", n.id)));
    buttons();
  }
  return { load, change, reset, target: (id: string) => owners.get(id) ?? id,
    get active() { return collapsed.size > 0; } };
}
