import { cycleExamples, type GraphIndex } from "./core";

export function initCycles(index: () => GraphIndex, enter: () => void,
  highlight: (ids: Set<string>) => void, clear: () => void) {
  const panel = document.querySelector<HTMLDetailsElement>("#cycles")!;
  const status = panel.querySelector<HTMLElement>("[role=status]")!;
  const list = panel.querySelector<HTMLElement>("#cycle-list")!;
  let active: HTMLButtonElement | undefined;

  function reset() {
    active?.setAttribute("aria-pressed", "false");
    active = undefined;
  }
  function load(enabled: boolean) {
    reset();
    panel.open = false;
    panel.hidden = !enabled;
    list.replaceChildren();
    status.textContent = "";
  }
  panel.ontoggle = () => {
    if (!panel.open || panel.hidden) {
      if (active) clear();
      return;
    }
    enter();
    const examples = cycleExamples(index());
    status.textContent = examples.length
      ? examples.length + " cyclic group" + (examples.length === 1 ? "" : "s") + " · One example per group. Select to highlight."
      : "No directed cycles found.";
    list.replaceChildren();
    for (const { members, nodeIds, edgeIds } of examples) {
      const button = document.createElement("button");
      button.setAttribute("aria-pressed", "false");
      const route = document.createElement("span");
      route.textContent = nodeIds.join(" → ");
      button.append("Members · " + members.join(", "), route);
      button.onclick = () => {
        const deselect = active === button;
        clear();
        if (deselect) return;
        active = button;
        button.setAttribute("aria-pressed", "true");
        highlight(new Set([...nodeIds, ...edgeIds]));
      };
      list.append(button);
    }
  };
  return { load, reset, panel };
}
