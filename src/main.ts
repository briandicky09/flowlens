import { startSession } from "./session";
import { initWorkspace } from "./workspace-ui";
import { initImpact } from "./impact-panel";
import { initInsights } from "./insights";
import { initCycles } from "./cycles";
import { initGroups, syncGroups } from "./groups";
import { initFocus } from "./focus";
import { initFinder } from "./path-finder";
import { prepareComparison, showPaths } from "./comparison";
import sample from "../examples/checkout.mmd?raw";
import cytoscape from "cytoscape";
import "./style.css";
import { indexGraph, traceFlow, type GraphIndex, type GraphDocument, type GraphNode } from "./core";
import { igmToCy, layoutOptions, sequenceFitBounds, buildStyle } from "./cytoscape-setup";
import { initSharing } from "./sharing";
import { findMatches } from "./search";
import { exportPng, exportJson } from "./export";

const cy = cytoscape({ container: document.getElementById("cy"), style: buildStyle(), wheelSensitivity: 0.25 });

const els = {
  src: document.getElementById("src") as HTMLTextAreaElement,
  dirChip: document.getElementById("dir-chip") as HTMLElement,
  warnChip: document.getElementById("warn-chip") as HTMLElement,
  warnPanel: document.getElementById("warnings-panel") as HTMLElement,
  counts: document.getElementById("status-counts") as HTMLElement,
  traceStatus: document.getElementById("status-trace") as HTMLElement,
  hover: document.getElementById("status-hover") as HTMLElement,
  empty: document.getElementById("empty-state") as HTMLElement,
  fit: document.getElementById("fit") as HTMLElement,
  exportPng: document.getElementById("export-png") as HTMLElement,
  search: document.getElementById("search") as HTMLInputElement,
  searchStatus: document.getElementById("status-search") as HTMLElement,
};

type TraceMode = "up" | "both" | "down";
let traceMode: TraceMode = "both";
let tracedId: string | null = null;

let traceIndex: GraphIndex | null = null;
let lastDoc: GraphDocument | null = null;
let searchMatches: GraphNode[] = [];
let searchIndex = 0;


const jsonExport = document.querySelector<HTMLButtonElement>("#export-json")!;
const fileError = document.querySelector<HTMLElement>("#file-error")!;
const compare = document.querySelector<HTMLButtonElement>("#compare")!;
const after = document.querySelector<HTMLTextAreaElement>("#after")!;
const selector = document.querySelector<HTMLSelectElement>("#path-node")!;

let comparing = false;
let initialized = false;
let pair: ReturnType<typeof prepareComparison> = null;

const groups = initGroups(cy);
const activeIndex = () => traceIndex ??= indexGraph(lastDoc!);
const focus = initFocus(cy, activeIndex, () => traceMode, () => tracedId, () => {
  impactPanel.panel.open = false;
  insights.panel.open = false;
  cycles.panel.open = false;
  groups.reset();
  finder.reset();
  clearTrace();
}, () => runSearch(false));
document.querySelectorAll("#groups button").forEach(button =>
  button.addEventListener("click", () => focus.reset(), true));
const finderPanel = document.querySelector<HTMLDetailsElement>("#finder")!;
finderPanel.addEventListener("toggle", () => {
  if (finderPanel.open) {
    impactPanel.panel.open = false;
    insights.panel.open = false;
    cycles.panel.open = false;
    focus.reset();
  }
});
const finder = initFinder(activeIndex, route => {
  if (focus.panel.open) return;
  clearTrace();
  if (!route) return;
  highlightIds(new Set([...route.nodeIds, ...route.edgeIds]));
});
const insights = initInsights(activeIndex, () => {
  cycles.panel.open = false;
  impactPanel.panel.open = false;
  enterAnalysis();
}, id => {
  applyTrace(id);
  centerNode(id);
}, ids => {
  clearTrace();
  highlightIds(ids);
  cy.fit(cy.elements(".traced:visible"), 40);
});
const cycles = initCycles(activeIndex, () => {
  insights.panel.open = false;
  impactPanel.panel.open = false;
  enterAnalysis();
}, highlightIds, clearTrace);

const impactPanel = initImpact(activeIndex, () => {
  const selected = tracedId;
  insights.panel.open = false;
  cycles.panel.open = false;
  enterAnalysis();
  return selected;
}, ids => {
  highlightIds(ids);
  if (ids.size > 1) cy.fit(cy.elements(".traced:visible"), 40);
}, clearTrace);

function enterAnalysis() {
  focus.reset();
  finderPanel.open = false;
  finder.reset();
  clearTrace();
}

function highlightIds(ids: Set<string>) {
  emphasize(cy.elements().filter(el => ids.has(el.id())));
}

new ResizeObserver(() => cy.resize()).observe(document.getElementById("cy")!);

// Reuse manually adjusted positions and viewport for edits that leave the union intact.
function layoutKey(doc: GraphDocument) {
  return JSON.stringify([
    doc.layoutHints?.direction,
    doc.nodes.map(n => [n.id, n.parent, n.kind]),
    doc.edges.map(e => [e.source, e.target]),
  ]);
}

function removeGraph() {
  // Resolve pending label styles while Cytoscape still knows each node's pool index.
  // A fast tab switch can otherwise leave those lookups queued for the next frame.
  const elements = cy.elements();
  if (elements.nodes(":parent").length) elements.nodes().forEach(node => { node.style("display"); });
  elements.remove();
}

function render() {
  traceIndex = null;
  const previous = pair;
  pair = comparing ? prepareComparison(els.src, after) : null;
  const text = els.src.value;
  const entry = workspace.save();
  const imported = !comparing && text.trim() ? entry?.result : null;
  const failure = imported && !imported.ok ? imported : null;
  const input = pair ? { doc: pair.union, warnings: [] } : imported?.ok ? imported : null;
  const singleFlow = !comparing && input?.doc.meta.diagramKind === "flow";
  cycles.load(singleFlow);
  insights.load(singleFlow);
  impactPanel.load(singleFlow);
  groups.load(comparing ? undefined : input?.doc);
  focus.load(comparing ? undefined : input?.doc, !!input?.warnings.length);
  finder.load(comparing ? undefined : input?.doc);
  jsonExport.disabled = !input || comparing || !input.doc.nodes.length || input.warnings.length > 0;
  jsonExport.title = input?.warnings.length ? "Resolve import warnings before exporting JSON" : "";
  if (!input) {
    els.dirChip.textContent = "—";
    clearTrace();
    els.empty.textContent = failure
      ? (failure.line ? `Line ${failure.line} · ` : "") + failure.message
      : comparing ? "Paste two flowcharts to compare" : workspace.active ? "Paste a diagram to begin" : "Open a workspace file or create a document";
    removeGraph();
    els.empty.classList.remove("hidden");
    els.counts.textContent = "";
    setWarnings(failure?.warnings ?? []);
    lastDoc = null;
    clearSearch();
    return;
  }
  els.empty.classList.add("hidden");

  const { doc, warnings } = input;
  lastDoc = doc;
  setWarnings(warnings);
  els.dirChip.textContent = doc.meta.diagramKind === "sequence" ? "LR" : (doc.layoutHints?.direction ?? "TB");
  els.counts.textContent = `${doc.nodes.length} nodes / ${doc.edges.length} edges`;

  const preserve = previous && pair && layoutKey(previous.union) === layoutKey(pair.union);
  const positions = new Map<string, cytoscape.Position>();
  if (preserve) {
    cy.nodes().forEach(node => { positions.set(node.id(), { ...node.position() }); });
  }
  removeGraph();
  const elements = igmToCy(doc);
  for (const el of elements) {
    if (el.group === "nodes" && el.data.id) el.position = positions.get(el.data.id) ?? el.position;
  }
  cy.add(elements);
  if (pair) {
    for (const [id, status] of pair.statuses) cy.getElementById(id).addClass(status);
  }
  if (!preserve) {
    cy.resize();
    cy.layout(layoutOptions(doc)).run();
    cy.fit(sequenceFitBounds(doc) as unknown as cytoscape.CollectionArgument, 40);
  }

  if (tracedId && cy.getElementById(tracedId).length) applyTrace(tracedId);
  else clearTrace();

  runSearch();
}

function setWarnings(warnings: { line: number; message: string }[]) {
  if (!warnings.length) {
    els.warnChip.classList.add("hidden");
    els.warnPanel.classList.remove("open");
    els.warnPanel.textContent = "";
    els.warnChip.setAttribute("aria-expanded", "false");
    return;
  }
  els.warnChip.classList.remove("hidden");
  els.warnChip.textContent = `${warnings.length} warning${warnings.length > 1 ? "s" : ""}`;
  els.warnPanel.textContent = warnings.map((w) => `line ${w.line}: ${w.message}`).join("\n");
}

function applyTrace(id: string) {
  const node = cy.getElementById(id);
  if (!node.length) return;
  finder.reset();
  cycles.reset();
  tracedId = id;
  if (pair) {
    cy.elements().removeClass("traced dimmed");
    node.addClass("traced");
    showPaths(pair, id, traceMode);
    els.traceStatus.textContent = "paths for " + id;
    return;
  }
  let flow = node;
  if (lastDoc?.meta.diagramKind === "flow") {
    const trace = traceFlow(activeIndex(), id, traceMode);
    if (!trace) return clearTrace();
    flow = cy.elements().filter(el => el.isNode() ? trace.nodeIds.has(el.id()) : trace.edgeIds.has(el.id()));
  } else {
    // Sequence drawings include anchors and lifelines absent from the semantic graph.
    if (traceMode === "up" || traceMode === "both") flow = flow.union(node.predecessors());
    if (traceMode === "down" || traceMode === "both") flow = flow.union(node.successors());
  }
  emphasize(flow);
  const dirWord = { up: "upstream of", down: "downstream of", both: "flows through" }[traceMode];
  els.traceStatus.textContent = `tracing ${dirWord} ${node.data("label")}`;
}

function emphasize(flow: cytoscape.CollectionReturnValue) {
  flow = flow.union(flow.ancestors()); // keep containers of traced nodes visible
  cy.elements().addClass("dimmed").removeClass("traced");
  flow.removeClass("dimmed").addClass("traced");
  syncGroups(cy);
}

function clearTrace() {
  cycles.reset();
  tracedId = null;
  if (pair) showPaths(pair, "", traceMode);
  cy.elements().removeClass("dimmed traced");
  els.traceStatus.textContent = "";
}

/* search-to-focus */
function updateSearchStatus() {
  if (!els.search.value.trim()) { els.searchStatus.textContent = ""; return; }
  if (!searchMatches.length) { els.searchStatus.textContent = "no matches"; return; }
  els.searchStatus.textContent = `${searchIndex + 1} of ${searchMatches.length} matches`;
}

function focusMatch() {
  const match = searchMatches[searchIndex];
  if (!match) return;
  centerNode(match.id);
}

function centerNode(id: string) {
  const ele = cy.getElementById(groups.target(id));
  if (!ele.length) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  cy.stop(true);
  if (reduced) cy.center(ele);
  else cy.animate({ center: { eles: ele }, duration: 200 });
}

function runSearch(move = true) {
  cy.nodes(".found").removeClass("found");
  const matches = lastDoc ? findMatches(lastDoc.nodes, els.search.value).filter(n => !cy.getElementById(n.id).hasClass("outside-focus")) : [];
  const sameSet = matches.length === searchMatches.length
    && matches.every((n, i) => n.id === searchMatches[i].id);
  searchMatches = matches;
  if (!sameSet) searchIndex = 0;
  for (const n of searchMatches) cy.getElementById(n.id).addClass("found");
  if (groups.active) syncGroups(cy);
  updateSearchStatus();
  // Only move the camera when the match set actually changed - re-parsing
  // on an unrelated source edit shouldn't yank the viewport back to match 1.
  if (move && searchMatches.length && !sameSet) focusMatch();
}

function clearSearch() {
  cy.nodes(".found").removeClass("found");
  searchMatches = [];
  searchIndex = 0;
  els.searchStatus.textContent = "";
}

/* interactions */
cy.on("tap", "node", (ev) => {
  if (ev.target.data("kind") === "container" || ev.target.hasClass("projection")) {
    focus.reset();
    groups.change(ev.target.data("groupId") ?? ev.target.id());
    return;
  }
  if (focus.panel.open) focus.pick(ev.target.id());
  else if (impactPanel.panel.open) impactPanel.pick(ev.target.id());
  else applyTrace(ev.target.id());
});
cy.on("tap", (ev) => { if (ev.target === cy) { impactPanel.reset(); focus.reset(); finder.reset(); clearTrace(); } });

cy.on("mouseover", "node, edge", (ev) => {
  const d = ev.target.data();
  const what = ev.target.isNode() ? d.label : `${d.source} -> ${d.target}${d.label ? ` (${d.label})` : ""}`;
  if (ev.target.hasClass("projection")) {
    els.hover.textContent = ev.target.isNode() ? d.label + " · Click to expand" : d.members.join(", ");
    return;
  }
  els.hover.textContent = `${what} - line ${d.line ?? "?"}`;
});
cy.on("mouseout", "node, edge", () => {
  els.hover.textContent = "Click a node to trace its flows. Click the canvas to clear.";
});

document.querySelectorAll<HTMLButtonElement>(".trace-modes button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".trace-modes button").forEach(b => {
      b.classList.toggle("active", b === btn);
      b.setAttribute("aria-pressed", String(b === btn));
    });
    traceMode = btn.dataset.mode as TraceMode;
    if (focus.panel.open) focus.update();
    else if (tracedId) applyTrace(tracedId);
  });
});

for (const panel of document.querySelectorAll<HTMLDetailsElement>(".canvas-pane details")) {
  panel.addEventListener("keydown", event => {
    if (event.key !== "Escape" || !panel.open) return;
    event.preventDefault();
    panel.open = false;
    panel.querySelector("summary")!.focus();
  });
}
els.warnPanel.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    els.warnChip.click();
    els.warnChip.focus();
  }
});
els.warnChip.addEventListener("click", () => {
  const open = els.warnPanel.classList.toggle("open");
  els.warnChip.setAttribute("aria-expanded", String(open));
  if (open) els.warnPanel.focus();
});
els.fit.addEventListener("click", () =>
  cy.fit(focus.panel.open || groups.active ? cy.elements(":visible") : (lastDoc ? sequenceFitBounds(lastDoc) : undefined) as unknown as cytoscape.CollectionArgument, 40)
);
jsonExport.addEventListener("click", () => {
  if (lastDoc && !comparing) exportJson(lastDoc);
});
els.exportPng.addEventListener("click", () => exportPng(cy));

let searchDebounce: ReturnType<typeof setTimeout>;
els.search.addEventListener("input", () => {
  clearTimeout(searchDebounce);
  searchDebounce = setTimeout(runSearch, 300);
});
els.search.addEventListener("keydown", (ev) => {
  if (ev.key === "Enter") {
    ev.preventDefault();
    if (!searchMatches.length) return;
    searchIndex = (searchIndex + 1) % searchMatches.length;
    updateSearchStatus();
    focusMatch();
  } else if (ev.key === "Escape") {
    els.search.value = "";
    clearSearch();
    els.search.blur();
  }
});

const shared = !!location.hash;
initSharing(els.src, sample.trimEnd());
let debounce: ReturnType<typeof setTimeout>;

interface View {
  key: string;
  positions: Map<string, cytoscape.Position>;
  zoom: number;
  pan: cytoscape.Position;
  selected: string[];
  trace: string | null;
  mode: TraceMode;
  search: string;
  cursor: [number, number];
  scroll: number;
}
const views = new Map<string, View>();
const drafts = new Map<string, string>();

function saveView(id: string) {
  focus.reset();
  groups.reset();
  cy.stop(true);
  const positions = new Map<string, cytoscape.Position>();
  cy.nodes().not(":parent").forEach(n => { positions.set(n.id(), { ...n.position() }); });
  views.set(id, {
    key: lastDoc ? layoutKey(lastDoc) : "", positions, zoom: cy.zoom(), pan: { ...cy.pan() },
    selected: cy.elements(":selected").map(el => el.id()), trace: tracedId, mode: traceMode,
    search: els.search.value, cursor: [els.src.selectionStart, els.src.selectionEnd], scroll: els.src.scrollTop,
  });
}

function restoreView(id: string | null) {
  const view = id ? views.get(id) : undefined;
  tracedId = view?.trace ?? null;
  traceMode = view?.mode ?? "both";
  document.querySelectorAll<HTMLButtonElement>(".trace-modes button").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.mode === traceMode);
    btn.setAttribute("aria-pressed", String(btn.dataset.mode === traceMode));
  });
  els.search.value = view?.search ?? "";
  clearSearch();
  render();
  if (!view) { els.src.scrollTop = 0; return; }
  els.src.setSelectionRange(...view.cursor);
  els.src.scrollTop = view.scroll;
  if (!lastDoc || layoutKey(lastDoc) !== view.key) return;
  cy.stop(true);
  cy.nodes().not(":parent").positions(n => view.positions.get(n.id()) ?? n.position());
  for (const selected of view.selected) cy.getElementById(selected).select();
  cy.viewport({ zoom: view.zoom, pan: view.pan });
}

function leave(id: string) {
  clearTimeout(debounce);
  clearTimeout(searchDebounce);
  if (initialized) drafts.set(id, after.value);
  if (!comparing) saveView(id);
  if (comparing) setComparison(false);
  pair = null;
  clearTrace();
  els.warnPanel.classList.remove("open");
  els.warnChip.setAttribute("aria-expanded", "false");
  finderPanel.open = false;
  return views.get(id);
}

let autosave: (() => void) | undefined;
const workspace = initWorkspace(els.src.value, shared, els.src, leave, (id, saved) => {
  if (id && saved) views.set(id, saved);
  initialized = !!id && drafts.has(id);
  after.value = id ? drafts.get(id) ?? "" : "";
  restoreView(id);
}, id => {
  views.delete(id);
  drafts.delete(id);
}, id => {
  applyTrace(id);
  centerNode(id);
}, drafts, () => autosave?.());

function setComparison(enabled: boolean) {
  comparing = enabled;
  document.body.classList.toggle("comparing", comparing);
  compare.setAttribute("aria-pressed", String(comparing));
  compare.textContent = comparing ? "Exit compare" : "Compare";
  const label = comparing ? "Before" : "Mermaid, DOT or IGM JSON";
  document.getElementById("src-label")!.textContent = label;
  els.src.setAttribute("aria-label", label);
  cy.resize();
}

compare.addEventListener("click", () => {
  const id = workspace.active;
  if (!id) return;
  clearTimeout(debounce);
  clearTimeout(searchDebounce);
  workspace.save();
  if (!comparing) {
    saveView(id);
    if (!initialized) {
      after.value = els.src.value;
      initialized = true;
    }
  }
  clearTrace();
  setComparison(!comparing);
  if (comparing) render();
  else restoreView(id);
});
selector.addEventListener("change", () => selector.value ? applyTrace(selector.value) : clearTrace());
for (const editor of [els.src, after]) editor.addEventListener("input", () => {
  autosave?.();
  fileError.hidden = true;
  jsonExport.disabled = true;
  impactPanel.load(false);
  insights.load(false);
  cycles.load(false);
  focus.load();
  finder.load();
  if (!tracedId) clearTrace();
  clearTimeout(debounce);
  debounce = setTimeout(render, 300);
});

// Resolve the initial workspace before drawing anything. Replacing the demo
// during Cytoscape's first paint can invalidate its in-flight element set.
let restoredSession = false;
document.body.inert = true;
startSession(shared, () => {
  if (workspace.active && initialized) drafts.set(workspace.active, after.value);
  return { ...workspace.snapshot(), drafts: [...drafts] };
}, restored => {
  workspace.replace(restored.project, restored.tabs, restored.active, restored.drafts);
  restoredSession = true;
}).then(save => {
  if (!restoredSession) render();
  autosave = save;
}).finally(() => { document.body.inert = false; });
