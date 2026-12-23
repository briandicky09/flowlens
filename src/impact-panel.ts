import { impactAnalysis, type GraphIndex } from "./core";

export function initImpact(index: () => GraphIndex, enter: () => string | null,
  highlight: (ids: Set<string>) => void, clear: () => void) {
  const panel = document.querySelector<HTMLDetailsElement>("#impact")!;
  const root = panel.querySelector("select")!;
  const results = panel.querySelector<HTMLElement>("#impact-results")!;
  const route = panel.querySelector<HTMLElement>("#impact-route")!;
  let active: HTMLButtonElement | undefined;

  function reset() {
    active = undefined;
    root.value = "";
    route.textContent = "";
    results.replaceChildren();
  }

  function pick(id: string) {
    reset();
    clear();
    root.value = id;
    if (!root.value) return;
    const graph = index();
    highlight(new Set([id]));
    for (const direction of ["up", "down"] as const) {
      const analysis = impactAnalysis(graph, id, direction)!;
      const { direct, indirect, reachable, possible, fraction } = analysis.summary;
      const section = document.createElement("section");
      section.id = "impact-" + direction;
      const heading = document.createElement("b");
      const name = direction === "up" ? "Upstream" : "Downstream";
      heading.textContent = name + " · " + reachable + " of " + possible + " (" +
        Number((100 * fraction).toFixed(1)) + "%)";
      section.append(heading);
      for (const [label, ids] of [["Direct", direct], ["Indirect", indirect]] as const) {
        const list = document.createElement("div");
        list.append(label + " (" + ids.length + ") ");
        const more = document.createElement("button");
        more.textContent = "Show more";
        let offset = 0;
        function appendPage() {
          more.remove();
          for (const target of ids.slice(offset, offset + 25)) {
            const button = document.createElement("button");
            button.textContent = target;
            button.setAttribute("aria-pressed", "false");
            button.onclick = () => {
              const path = analysis.routeTo(target)!;
              active?.setAttribute("aria-pressed", "false");
              active = button;
              button.setAttribute("aria-pressed", "true");
              route.textContent = name + " · " + path.nodeIds.join(" → ");
              highlight(new Set([...path.nodeIds, ...path.edgeIds]));
            };
            list.append(button);
          }
          offset += 25;
          if (offset < ids.length) list.append(more);
        }
        more.onclick = appendPage;
        appendPage();
        section.append(list);
      }
      results.append(section);
    }
  }

  root.onchange = () => pick(root.value);
  panel.ontoggle = () => {
    if (!panel.open || panel.hidden) {
      if (root.value) clear();
      reset();
      return;
    }
    const selected = enter();
    root.replaceChildren(new Option("Choose node", ""));
    const options = document.createDocumentFragment();
    for (const id of index().ids) options.append(new Option(id, id));
    root.append(options);
    if (selected) pick(selected);
  };
  function load(enabled: boolean) {
    panel.open = false;
    panel.hidden = !enabled;
    reset();
    root.replaceChildren();
  }
  return { panel, pick, load, reset };
}
