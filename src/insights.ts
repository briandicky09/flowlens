import { degreeRanking, graphInsights, longestDagPath, type GraphIndex } from "./core";

export function initInsights(index: () => GraphIndex, enter: () => void,
  visit: (id: string) => void, showPath: (ids: Set<string>) => void) {
  const panel = document.querySelector<HTMLDetailsElement>("#insights")!;
  const counts = panel.querySelector<HTMLElement>("#insight-counts")!;
  const path = panel.querySelector<HTMLElement>("#insight-path")!;
  const filter = panel.querySelector("select")!;
  const rows = panel.querySelector("tbody")!;
  const more = panel.querySelector<HTMLButtonElement>("#more-nodes")!;

  function load(enabled: boolean) {
    panel.open = false;
    panel.hidden = !enabled;
    filter.onchange = more.onclick = null;
    filter.replaceChildren();
    rows.replaceChildren();
    path.replaceChildren();
    counts.replaceChildren();
  }

  panel.ontoggle = () => {
    if (!panel.open || panel.hidden) return;
    enter();
    const graph = index();
    const info = graphInsights(graph);
    const ranking = degreeRanking(graph);
    const longest = longestDagPath(graph);
    counts.replaceChildren();
    for (const [name, count] of Object.entries({
      Nodes: info.nodeCount, Edges: info.edgeCount, "Weak components": info.components.length,
      Isolates: info.isolated.length, "Cyclic groups": info.cyclicGroups.length,
    })) {
      const cell = document.createElement("span");
      const value = document.createElement("b");
      value.textContent = String(count);
      cell.append(value, name);
      counts.append(cell);
    }

    path.replaceChildren("Longest path · ");
    if (longest.status === "found") {
      const button = document.createElement("button");
      button.textContent = longest.hops + (longest.hops === 1 ? " hop · " : " hops · ") + longest.nodeIds.join(" → ");
      button.onclick = () => showPath(new Set([...longest.nodeIds, ...longest.edgeIds]));
      path.append(button);
    } else {
      path.append({ cyclic: "Unavailable with directed cycles", undirected: "Requires directed edges only",
        empty: "No nodes" }[longest.status]);
    }

    const subsets: string[][] = [];
    filter.replaceChildren(new Option("All nodes"));
    function subset(name: string, ids: string[]) {
      subsets.push(ids);
      filter.add(new Option(name + " (" + ids.length + ")"));
    }
    if (info.isolated.length) subset("Isolates", info.isolated);
    info.components.forEach((ids, i) => subset("Component " + (i + 1), ids));
    info.cyclicGroups.forEach((ids, i) => subset("Cyclic group " + (i + 1), ids));
    let visible = ranking;
    function appendRows() {
      const offset = rows.rows.length;
      for (const node of visible.slice(offset, offset + 25)) {
        const row = rows.insertRow();
        const link = document.createElement("button");
        link.textContent = node.id;
        link.onclick = () => visit(node.id);
        row.insertCell().append(link);
        for (const n of [node.incoming, node.outgoing, node.undirected, node.degree]) {
          row.insertCell().textContent = String(n);
        }
      }
      more.hidden = rows.rows.length >= visible.length;
    }
    function refresh() {
      const ids = new Set(subsets[filter.selectedIndex - 1]);
      visible = filter.selectedIndex ? ranking.filter(n => ids.has(n.id)) : ranking;
      rows.replaceChildren();
      appendRows();
    }
    filter.onchange = refresh;
    more.onclick = appendRows;
    refresh();
  };
  return { load, panel };
}
