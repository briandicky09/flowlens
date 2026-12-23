import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import {
  alternatives, degreeRanking, longestDagPath, cycleExamples, cyclicGroups, graphInsights, impactAnalysis, impact, importGraph, indexGraph, parseSource,
  shortestPath, traceFlow, walk, type GraphDocument,
} from "./core";

for (const ext of ["mmd", "dot", "igm.json"]) {
  const result = importGraph(readFileSync(new URL("../examples/parity/orders." + ext, import.meta.url), "utf8"));
  assert.ok(result.ok);
  const snapshot = structuredClone(result.doc);
  const index = indexGraph(result.doc);
  assert.equal(indexGraph(index), index);
  assert.equal(longestDagPath(index).status, "cyclic");
  assert.deepEqual(degreeRanking(index).map(n => [n.id, n.degree]),
    [["Orders", 4], ["Queue", 3], ["Audit", 2], ["Billing", 2], ["Checkout", 1], ["Archive", 0]]);
  assert.deepEqual(graphInsights(index), {
    nodeCount: 6, edgeCount: 6, isolated: ["Archive"],
    components: [["Archive"], ["Audit", "Billing", "Checkout", "Orders", "Queue"]],
    cyclicGroups: [["Billing", "Orders", "Queue"]],
  });
  assert.deepEqual(shortestPath(index, "Checkout", "Audit"), {
    status: "found", nodeIds: ["Checkout", "Orders", "Audit"],
    edgeIds: ["Checkout->Orders#0", "Orders->Audit#0"], hops: 2,
  });
  assert.deepEqual(cycleExamples(index), [{
    members: ["Billing", "Orders", "Queue"],
    nodeIds: ["Billing", "Orders", "Queue", "Billing"],
    edgeIds: ["Billing->Orders#0", "Orders->Queue#0", "Queue->Billing#0"],
  }]);
  assert.deepEqual(impact(index, "Queue", "down"), {
    direct: ["Audit", "Billing"], indirect: ["Orders"], reachable: 3, possible: 5, fraction: 0.6,
  });
  const down = impactAnalysis(index, "Queue", "down")!;
  assert.deepEqual(down.routeTo("Orders"), {
    nodeIds: ["Queue", "Billing", "Orders"], edgeIds: ["Queue->Billing#0", "Billing->Orders#0"],
  });
  assert.equal(down.routeTo("Queue"), null);
  assert.equal(down.routeTo("Archive"), null);
  assert.deepEqual(impactAnalysis(index, "Queue", "up")?.routeTo("Checkout"), {
    nodeIds: ["Checkout", "Orders", "Queue"], edgeIds: ["Checkout->Orders#0", "Orders->Queue#0"],
  });
  assert.deepEqual(impact(index, "Queue", "up")?.direct, ["Orders"]);
  assert.deepEqual(traceFlow(index, "Checkout", "down", { maxDepth: 1 })?.nodeIds, new Set(["Checkout", "Orders"]));
  assert.deepEqual(traceFlow(index, "Checkout", "down", { maxDepth: 2 })?.nodeIds,
    new Set(["Checkout", "Orders", "Queue", "Audit"]));
  assert.equal(shortestPath(index, "Checkout", "Audit", { maxDepth: 1 }).status, "unreachable");
  assert.equal(shortestPath(index, "Checkout", "Archive").status, "unreachable");
  assert.equal(shortestPath(index, "missing", "Archive").status, "unknown-node");
  assert.deepEqual(shortestPath(index, "Archive", "Archive"),
    { status: "found", nodeIds: ["Archive"], edgeIds: [], hops: 0 });
  assert.deepEqual(result.doc, snapshot);
}

const flow = (text: string) => parseSource("flowchart LR\n" + text).doc;
assert.equal(longestDagPath(flow("")).status, "empty");
assert.equal(longestDagPath(flow("A --- B")).status, "undirected");
assert.equal(longestDagPath(flow("A --> A")).status, "cyclic");
assert.deepEqual(longestDagPath(flow("A")), { status: "found", hops: 0, nodeIds: ["A"], edgeIds: [] });
assert.deepEqual(degreeRanking(flow("A --> B\nA --> B\nA --- B\nB --> B")), [
  { id: "B", incoming: 3, outgoing: 1, undirected: 1, degree: 5 },
  { id: "A", incoming: 0, outgoing: 2, undirected: 1, degree: 3 },
]);
const dag = flow("X --> Y\nA --> D\nA --> B\nA --> B\nB --> C\nC --> D");
assert.deepEqual(longestDagPath(dag), { status: "found", nodeIds: ["A", "B", "C", "D"],
  edgeIds: ["A->B#0", "B->C#0", "C->D#0"], hops: 3 });
const mixed = flow("subgraph Group\nA --- B\nB --> C\nC --> C\nend\nD --> E --> D");
assert.deepEqual(graphInsights(mixed), {
  nodeCount: 5, edgeCount: 5, isolated: [],
  components: [["A", "B", "C"], ["D", "E"]], cyclicGroups: [["C"], ["D", "E"]],
});
assert.equal(shortestPath(mixed, "B", "A").status, "found");
assert.equal(impact(mixed, "Group", "down"), null);
assert.equal(impact(flow("A"), "A", "up")?.fraction, 0);
assert.deepEqual(graphInsights(flow("")), { nodeCount: 0, edgeCount: 0, isolated: [], components: [], cyclicGroups: [] });
for (const maxDepth of [-1, NaN, 1.5, Infinity]) {
  assert.throws(() => walk(mixed, "A", "down", { maxDepth }), RangeError);
}
const parallel = flow("A --> B\nA -.-> B\nB --> C");
const cached = indexGraph(parallel);
assert.deepEqual(traceFlow(cached, "A", "both", { maxDepth: 0 })?.nodeIds, new Set(["A"]));
assert.deepEqual(traceFlow(cached, "A", "down", { kinds: new Set(["async"]) })?.edgeIds, new Set(["A->B#1"]));
assert.equal(shortestPath(cached, "A", "B", { kinds: new Set() }).status, "unreachable");
assert.deepEqual(impactAnalysis(cached, "C", "up")?.routeTo("A")?.edgeIds, ["A->B#0", "B->C#0"]);
assert.equal(impact(cached, "A", "down")?.direct.length, 1);
const path = shortestPath(cached, "A", "C");
parallel.edges.reverse();
assert.deepEqual(shortestPath(parallel, "A", "C"), path);
parallel.edges.length = 0;
assert.equal(shortestPath(parallel, "A", "C").status, "unreachable");
assert.equal(shortestPath(cached, "A", "C").status, "found");

// Exhaust all directed graphs on three vertices. Independent transitive closure
// checks SCC membership, including self-loops and one-way links between groups.
const ids = ["A", "B", "C"];
for (let mask = 0; mask < 512; mask++) {
  const doc = flow("A\nB\nC");
  const reach = ids.map((source, i) => ids.map((target, j) => {
    if (!(mask & (1 << (3 * i + j)))) return false;
    doc.edges.push({ id: source + target, source, target, directed: true, kind: "flow" });
    return true;
  }));
  for (let k = 0; k < 3; k++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
    reach[i][j] ||= reach[i][k] && reach[k][j];
  }
  const groups = ids.map((_, i) => ids.filter((_, j) => reach[i][j] && reach[j][i]));
  const longest = longestDagPath(doc);
  if (reach.some((row, i) => row[i])) assert.equal(longest.status, "cyclic");
  else {
    assert.ok(longest.status === "found");
    const two = doc.edges.some(a => doc.edges.some(b => a.target === b.source));
    assert.equal(longest.hops, two ? 2 : doc.edges.length ? 1 : 0);
  }
  const examples = cycleExamples(doc);
  assert.deepEqual(examples.map(e => e.members), cyclicGroups(doc));
  for (const { members, nodeIds, edgeIds } of examples) {
    assert.equal(nodeIds[0], nodeIds.at(-1));
    assert.ok(edgeIds.length > 0 && edgeIds.length === nodeIds.length - 1);
    assert.equal(new Set(nodeIds).size, edgeIds.length);
    assert.ok(nodeIds.every(id => members.includes(id)));
    edgeIds.forEach((id, i) => assert.ok(doc.edges.some(edge => edge.id === id && edge.directed
      && edge.source === nodeIds[i] && edge.target === nodeIds[i + 1])));
  }
  assert.deepEqual(cyclicGroups(doc), groups.filter((group, i) => group[0] === ids[i]), String(mask));
}
assert.deepEqual(cycleExamples(flow("A --- B")), []);
assert.deepEqual(cycleExamples(flow("A --> B\nB --> C")), []);
assert.deepEqual(cycleExamples(flow("A --- B\nA --> B\nB --> C\nC --> A\nC --> D\nD --> C")), [{
  members: ["A", "B", "C", "D"], nodeIds: ["A", "B", "C", "A"],
  edgeIds: ["A->B#1", "B->C#0", "C->A#0"],
}]);
const size = 12000;
const long: GraphDocument = {
  ...flow("A"),
  nodes: Array.from({ length: size }, (_, i) => ({ id: String(i), label: String(i), kind: "node" })),
  edges: Array.from({ length: size - 1 }, (_, i) => ({
    id: "e" + i, source: String(i), target: String(i + 1), directed: true, kind: "flow",
  })),
};
assert.deepEqual(cyclicGroups(long), []);
const chain = longestDagPath(long);
assert.ok(chain.status === "found" && chain.hops === size - 1);
assert.equal(walk(long, "0", "down")?.distances.get(String(size - 1)), size - 1);
console.log("  ok - graph analysis, 512 tiny graphs, 12k chain and three input formats");

const branching = indexGraph(flow("A --> B\nB --> A\nB --> Z\nA --> C\nC --> Z\nA --> Z\nA --> D\nD --> Z\nA --> E\nE --> Z"));
const direct = shortestPath(branching, "A", "Z");
assert.ok(direct.status === "found");
const extra = alternatives(branching, direct);
assert.deepEqual(extra.routes.map(r => r.nodeIds.join("")), ["ABZ", "ACZ", "ADZ"]);
assert.ok(extra.truncated);
assert.deepEqual(alternatives(branching, direct, 1), { routes: [], truncated: true });

import cytoscape from "cytoscape";
import { projectGroups, syncGroups } from "./groups";
const nested = flow("subgraph Outer\nsubgraph Inner\nA --> B\nend\nB --> C\nend\nX --> A\nX --> B\nC --> X\nB --> Y");
const beforeCollapse = structuredClone(nested);
const canvas = cytoscape({ headless: true, elements: [
  ...nested.nodes.map(n => ({ data: { ...n } })),
  ...nested.edges.map(e => ({ data: { ...e } })),
] });
const selectedNode = canvas.getElementById("B").select();
const oldPosition = { ...selectedNode.position() };
const outer = projectGroups(canvas, nested, new Set(["Inner", "Outer"]));
assert.equal(canvas.nodes(".projection").length, 1);
assert.equal(outer.get("A"), outer.get("C"));
const incoming = canvas.edges(".projection").filter(e => e.source().id() === "X");
assert.equal(incoming.length, 1);
assert.equal(incoming.data("count"), 2);
assert.equal(canvas.edges(".projection").filter(e => e.target().id() === "X").length, 1);
const routeThrough = shortestPath(nested, "X", "Y");
assert.ok(routeThrough.status === "found");
for (const id of [...routeThrough.nodeIds, ...routeThrough.edgeIds]) canvas.getElementById(id).addClass("traced");
syncGroups(canvas);
assert.equal(canvas.edges(".projection.traced").length, 2);
assert.equal(canvas.nodes(".projection.traced").length, 1);
const inner = projectGroups(canvas, nested, new Set(["Inner"]));
assert.equal(inner.has("C"), false);
assert.equal(canvas.getElementById(inner.get("A")!).parent()[0].id(), "Outer");
projectGroups(canvas, nested, new Set());
assert.equal(canvas.elements(".projection, .folded").length, 0);
assert.ok(selectedNode.selected() && selectedNode.hasClass("traced"));
assert.deepEqual(selectedNode.position(), oldPosition);
assert.deepEqual(nested, beforeCollapse);
canvas.destroy();
