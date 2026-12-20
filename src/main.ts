import sample from "../examples/checkout.mmd?raw";
import cytoscape from "cytoscape";
import "./style.css";
import { parseSource } from "./parse-source";
import { igmToCy, layoutOptions, sequenceFitBounds, buildStyle } from "./cytoscape-setup";
import { initSharing } from "./sharing";
import { findMatches } from "./search";
import { exportPng } from "./export";
import type { GraphDocument, GraphNode } from "./graph-model";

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

let lastDoc: GraphDocument | null = null;
let searchMatches: GraphNode[] = [];
let searchIndex = 0;

function render() {
  const text = els.src.value;
  if (!text.trim()) {
    cy.elements().remove();
    els.empty.classList.remove("hidden");
    els.counts.textContent = "";
    setWarnings([]);
    lastDoc = null;
    clearSearch();
    return;
  }
  els.empty.classList.add("hidden");

  const { doc, warnings } = parseSource(text);
  lastDoc = doc;
  setWarnings(warnings);
  els.dirChip.textContent = doc.meta.diagramKind === "sequence" ? "LR" : (doc.layoutHints?.direction ?? "TB");
  els.counts.textContent = `${doc.nodes.length} nodes / ${doc.edges.length} edges`;

  cy.elements().remove();
  cy.add(igmToCy(doc));
  cy.layout(layoutOptions(doc)).run();
  cy.fit(sequenceFitBounds(doc) as unknown as cytoscape.CollectionArgument, 40);

  if (tracedId && cy.getElementById(tracedId).length) applyTrace(tracedId);
  else clearTrace();

  runSearch();
}

function setWarnings(warnings: { line: number; message: string }[]) {
  if (!warnings.length) {
    els.warnChip.classList.add("hidden");
    els.warnPanel.classList.remove("open");
    return;
  }
  els.warnChip.classList.remove("hidden");
  els.warnChip.textContent = `${warnings.length} warning${warnings.length > 1 ? "s" : ""}`;
  els.warnPanel.textContent = warnings.map((w) => `line ${w.line}: ${w.message}`).join("\n");
}

function applyTrace(id: string) {
  const node = cy.getElementById(id);
  if (!node.length) return;
  tracedId = id;
  let flow = node;
  if (traceMode === "up" || traceMode === "both") flow = flow.union(node.predecessors());
  if (traceMode === "down" || traceMode === "both") flow = flow.union(node.successors());
  flow = flow.union(flow.ancestors()); // keep containers of traced nodes visible
  cy.elements().addClass("dimmed").removeClass("traced");
  flow.removeClass("dimmed").addClass("traced");
  const dirWord = { up: "upstream of", down: "downstream of", both: "flows through" }[traceMode];
  els.traceStatus.textContent = `tracing ${dirWord} ${node.data("label")}`;
}

function clearTrace() {
  tracedId = null;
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
  const ele = cy.getElementById(match.id);
  if (!ele.length) return;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  cy.animate({ center: { eles: ele }, duration: reduced ? 0 : 200 });
}

function runSearch() {
  cy.nodes(".found").removeClass("found");
  const matches = lastDoc ? findMatches(lastDoc.nodes, els.search.value) : [];
  const sameSet = matches.length === searchMatches.length
    && matches.every((n, i) => n.id === searchMatches[i].id);
  searchMatches = matches;
  if (!sameSet) searchIndex = 0;
  for (const n of searchMatches) cy.getElementById(n.id).addClass("found");
  updateSearchStatus();
  // Only move the camera when the match set actually changed - re-parsing
  // on an unrelated source edit shouldn't yank the viewport back to match 1.
  if (searchMatches.length && !sameSet) focusMatch();
}

function clearSearch() {
  cy.nodes(".found").removeClass("found");
  searchMatches = [];
  searchIndex = 0;
  els.searchStatus.textContent = "";
}

/* interactions */
cy.on("tap", "node", (ev) => {
  if (ev.target.data("kind") === "container") return;
  applyTrace(ev.target.id());
});
cy.on("tap", (ev) => { if (ev.target === cy) clearTrace(); });

cy.on("mouseover", "node, edge", (ev) => {
  const d = ev.target.data();
  const what = ev.target.isNode() ? d.label : `${d.source} -> ${d.target}${d.label ? ` (${d.label})` : ""}`;
  els.hover.textContent = `${what} - line ${d.line ?? "?"}`;
});
cy.on("mouseout", "node, edge", () => {
  els.hover.textContent = "Click a node to trace its flows. Click the canvas to clear.";
});

document.querySelectorAll<HTMLButtonElement>(".trace-modes button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".trace-modes button").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    traceMode = btn.dataset.mode as TraceMode;
    if (tracedId) applyTrace(tracedId);
  });
});

els.warnChip.addEventListener("click", () => {
  const open = els.warnPanel.classList.toggle("open");
  els.warnChip.setAttribute("aria-expanded", String(open));
});
els.fit.addEventListener("click", () =>
  cy.fit((lastDoc ? sequenceFitBounds(lastDoc) : undefined) as unknown as cytoscape.CollectionArgument, 40)
);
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

initSharing(els.src, sample.trimEnd());
let debounce: ReturnType<typeof setTimeout>;
els.src.addEventListener("input", () => {
  clearTimeout(debounce);
  debounce = setTimeout(render, 300);
});

render();
