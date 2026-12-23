import type { EntityOccurrence as Item, Workspace } from "./core";

function describe(item: Item) {
  const { label, elementId, documentName, documentId, kind, sourceRef } = item;
  return [label, label !== elementId ? elementId : "", kind, documentName, documentId,
    sourceRef ? (sourceRef.file === documentName ? "Line " : sourceRef.file + ":") + sourceRef.startLine : ""].filter(Boolean).join(" · ");
}

export function initMatchingPanel(current: () => Workspace, changed: () => void) {
  const panel = document.querySelector<HTMLDetailsElement>("#matching")!;
  const source = panel.querySelector<HTMLSelectElement>("#match-source")!;
  const results = panel.querySelector<HTMLElement>("#match-results")!;
  const message = panel.querySelector<HTMLElement>("[role=status]")!;
  const alias = panel.querySelector<HTMLInputElement>("input")!;
  const undo = panel.querySelector<HTMLButtonElement>("#match-undo")!;
  let items: readonly Item[] = [];

  function act(action: () => void) {
    try {
      action();
      changed();
      render();
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : "Could not apply decision.";
    }
  }

  function button(label: string, action: () => void) {
    const b = document.createElement("button");
    b.textContent = label;
    b.onclick = () => act(action);
    return b;
  }

  function line(text: string, ...controls: HTMLElement[]) {
    const row = document.createElement("div");
    const description = document.createElement("span");
    description.textContent = text;
    row.append(description, ...controls);
    results.append(row);
  }

  function render() {
    const book = current().matching;
    const item = items[source.selectedIndex];
    results.replaceChildren();
    message.textContent = "";
    undo.disabled = !book.canUndo;
    alias.disabled = !item;
    panel.querySelector<HTMLButtonElement>("form button")!.disabled = !item;
    if (item) {
      const members = book.members(item);
      if (members.length > 1) {
        line("Confirmed group · " + members.length);
        for (const member of members) line(describe(member), button("Split", () => book.split(member)));
      }
      const candidates = book.candidates(item);
      line("Suggestions · " + candidates.length);
      for (const candidate of candidates) {
        const other = candidate.item;
        line(describe(other) + " — " + candidate.evidence.join(", "),
          button("Confirm", () => book.decide(item, other, "confirm")),
          button("Reject", () => book.decide(item, other, "reject")));
      }
      const excluded = new Set(members);
      for (const record of book.decisions) {
        if (record.type !== "reject") continue;
        const left = book.resolve(record.left), right = book.resolve(record.right);
        if (left === item && right) excluded.add(right);
        if (right === item && left) excluded.add(left);
      }
      const manual = items.filter(other => item.documentId !== other.documentId && !excluded.has(other));
      if (manual.length) {
        const select = document.createElement("select");
        select.setAttribute("aria-label", "Other occurrence");
        select.add(new Option("Choose another appearance…", ""));
        manual.forEach((other, i) => select.add(new Option(describe(other), String(i))));
        function decide(type: "confirm" | "reject") {
          if (!select.value) throw new Error("Choose another appearance first.");
          book.decide(item, manual[Number(select.value)], type);
        }
        line("Manual review", select, button("Confirm pair", () => decide("confirm")),
          button("Reject pair", () => decide("reject")));
      }
    } else line("No indexed occurrences.");
    if (book.decisions.length) line("Decisions and aliases · " + book.decisions.length);
    for (const entry of book.decisions) {
      const name = (r: typeof entry.left) => {
        const live = book.resolve(r);
        return live ? describe(live) : [r[3], r[1], r[0]].join(" · ");
      };
      const prefix = book.unresolved(entry) ? "Needs review · " : "";
      const description = entry.type === "alias" ? "Alias “" + entry.alias + "” · " + name(entry.left)
        : (entry.type === "confirm" ? "Confirmed" : "Rejected") + " · " + name(entry.left) + " ↔ " + name(entry.right);
      line(prefix + description, button("Remove", () => book.remove(entry)));
    }
  }

  source.onchange = () => { alias.value = ""; render(); };
  undo.onclick = () => act(() => current().matching.undo());
  panel.querySelector("form")!.onsubmit = event => {
    event.preventDefault();
    act(() => {
      current().matching.addAlias(items[source.selectedIndex], alias.value);
      alias.value = "";
    });
  };
  panel.ontoggle = () => {
    if (!panel.open) return;
    items = current().entities.all();
    source.replaceChildren();
    for (const item of items) source.add(new Option(describe(item)));
    render();
  };
  return () => {
    panel.open = false;
    alias.value = "";
    items = [];
    results.replaceChildren();
    source.replaceChildren();
  };
}
