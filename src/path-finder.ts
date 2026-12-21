import { alternatives, shortestPath, type GraphDocument, type GraphIndex, type Route } from "./core";

export function initFinder(index: () => GraphIndex, highlight: (route?: Route) => void) {
  const panel = document.querySelector<HTMLDetailsElement>("#finder")!;
  const from = panel.querySelector<HTMLInputElement>("#route-from")!;
  const to = panel.querySelector<HTMLInputElement>("#route-to")!;
  const list = panel.querySelector("datalist")!;
  const status = panel.querySelector<HTMLElement>("#route-status")!;
  const results = panel.querySelector<HTMLElement>("#route-results")!;
  const choice = panel.querySelector("select")!;
  const text = panel.querySelector<HTMLElement>("#route-text")!;
  const feedback = panel.querySelector<HTMLElement>("#copy-status")!;
  const labels = new Map<string, string>();
  const aliases = new Map<string, string | null>();
  let routes: Route[] = [];

  function reset() {
    from.value = to.value = "";
    routes = [];
    results.hidden = true;
    feedback.textContent = text.textContent = "";
    status.textContent = "Choose both endpoints.";
  }

  function display() {
    const route = routes[choice.selectedIndex];
    feedback.textContent = "";
    text.textContent = route.nodeIds.map(id => {
      const label = labels.get(id);
      return label && label !== id ? label + " [" + id + "]" : id;
    }).join(" → ");
    highlight(route);
  }

  function resolve(value: string) {
    return labels.has(value) ? value : aliases.get(value.toLowerCase());
  }

  function update() {
    highlight();
    results.hidden = true;
    if (!from.value || !to.value) {
      status.textContent = "Choose both endpoints.";
      return;
    }
    const a = resolve(from.value), b = resolve(to.value);
    if (!a || !b) {
      status.textContent = "Select a matching node ID for each endpoint.";
      return;
    }
    const graph = index();
    const first = shortestPath(graph, a, b);
    if (first.status !== "found") {
      status.textContent = "No path in this direction.";
      return;
    }
    const extra = alternatives(graph, first);
    routes = [first, ...extra.routes];
    choice.replaceChildren(...routes.map(({ hops }, i) =>
      new Option((i ? "Alternative " + i : "Shortest") + " · " + hops + (hops === 1 ? " hop" : " hops"), String(i))));
    status.textContent = extra.truncated ? "Alternative search limited. More paths may exist." : "";
    results.hidden = false;
    display();
  }

  from.oninput = to.oninput = update;
  choice.onchange = display;
  panel.querySelector("summary")!.addEventListener("keydown", e => {
    if (e.key === "Escape") panel.open = false;
  });
  panel.ontoggle = () => { if (!panel.open && !results.hidden) { reset(); highlight(); } };
  panel.querySelector<HTMLButtonElement>("#swap-route")!.onclick = () => {
    [from.value, to.value] = [to.value, from.value];
    update();
  };
  panel.querySelector<HTMLButtonElement>("#reset-route")!.onclick = () => {
    reset();
    highlight();
    from.focus();
  };
  panel.querySelector<HTMLButtonElement>("#copy-route")!.onclick = async () => {
    const value = text.textContent!;
    try {
      await navigator.clipboard.writeText(value);
      if (value === text.textContent) feedback.textContent = "Copied.";
    } catch {
      if (value !== text.textContent) return;
      text.focus();
      window.getSelection()?.selectAllChildren(text);
      feedback.textContent = "Press Ctrl+C or ⌘C to copy the selected path.";
    }
  };

  function load(doc?: GraphDocument) {
    reset();
    labels.clear();
    aliases.clear();
    panel.hidden = doc?.meta.diagramKind !== "flow";
    const options = document.createDocumentFragment();
    if (!panel.hidden && doc) {
      for (const { id, label, kind } of doc.nodes) {
        if (kind === "container") continue;
        labels.set(id, label);
        const key = label.toLowerCase();
        aliases.set(key, aliases.has(key) ? null : id);
        options.append(new Option(label, id));
      }
    }
    list.replaceChildren(options);
  }
  return { load, reset };
}
