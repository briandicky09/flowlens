import { entityLens, type EntityOccurrence as Item, type Workspace } from "./core";

export interface SourceTarget {
  documentId: string;
  elementId?: string;
  line?: number;
}

export function initLens(current: () => Workspace, visit: (target: SourceTarget) => void, changed: () => void) {
  const dialog = document.querySelector<HTMLDialogElement>("#lens")!;
  const body = dialog.querySelector<HTMLElement>("#lens-body")!;
  const title = dialog.querySelector<HTMLElement>("h2")!;

  function heading(label: string) {
    const h = document.createElement("h3");
    h.textContent = label;
    h.tabIndex = -1;
    body.append(h);
  }
  function note(label: string) {
    const p = document.createElement("p");
    p.textContent = label;
    body.append(p);
  }
  function action(label: string, click: () => void) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = click;
    body.append(button);
    return button;
  }
  function jump(label: string, target: SourceTarget) {
    const button = action(label, () => {
      dialog.close();
      visit(target);
    });
    button.className = "jump";
    const meta = document.createElement("small");
    const doc = current().get(target.documentId)!.document;
    const result = current().get(target.documentId)!.result;
    const localLine = result?.ok && result.format !== "igm-json" && target.line;
    meta.textContent = doc.name + " · " + doc.id + (localLine ? " · Line " + localLine : " · Open diagram");
    button.append(meta);
  }
  function render(item: Item) {
    const project = current();
    const lens = entityLens(project, item);
    title.textContent = item.label || item.elementId;
    body.replaceChildren();
    const count = (n: number, noun: string) => n + " " + noun + (n === 1 ? "" : "s");
    note([count(lens.appearances.length, "appearance"), count(lens.documentCount, "document"),
      count(lens.neighbors.length, "distinct neighbor")].join(" · "));
    if (lens.incomplete.length) note("Partial import · Check warnings in " + lens.incomplete.join(", "));
    const shortcuts = document.createElement("nav");
    shortcuts.setAttribute("aria-label", "Lens sections");
    body.append(shortcuts);
    heading("Appearances");
    for (const a of lens.appearances) {
      jump([...new Set([a.elementId, a.kind, a.diagramKind])].join(" · "), { ...a, line: a.sourceRef?.startLine });
    }
    for (const direction of ["incoming", "outgoing", "undirected"] as const) {
      const groups = lens.neighbors.map(rows => rows.filter(r => r.direction === direction)).filter(rows => rows.length);
      heading(direction[0].toUpperCase() + direction.slice(1) + " · " + groups.length);
      for (const rows of groups) {
        note(rows[0].neighbor.label + " · " + count(rows.length, "link"));
        for (const { neighbor, edge } of rows) {
          jump(edge.source + (edge.directed ? " → " : " — ") + edge.target + " · " + (edge.label || edge.kind),
            { ...neighbor, line: edge.sourceRef?.startLine });
        }
      }
    }
    if (lens.classes.length) heading("Class members");
    for (const { appearance, members } of lens.classes) {
      jump(appearance.label, { ...appearance, line: appearance.sourceRef?.startLine });
      for (const member of members) {
        const code = document.createElement("code");
        code.textContent = member;
        body.append(code);
      }
    }
    if (lens.messages.length) heading("Sequence interactions");
    for (const { appearance, edge } of lens.messages) {
      const fragment = edge.ext?.["seq.fragment"];
      jump(edge.source + " → " + edge.target + " · " + (edge.label || edge.kind)
        + (typeof fragment === "string" ? " · " + fragment : ""),
        { ...appearance, line: edge.sourceRef?.startLine });
    }
    heading("Lifecycle");
    const bindings = project.lifecycles;
    function refresh() {
      changed();
      render(item);
    }
    for (const binding of bindings.all) {
      const id = binding.stateDocumentId;
      if (lens.lifecycles.includes(binding)) {
        jump("Open lifecycle", { documentId: id });
      } else continue;
      action("Unbind", () => { bindings.unbind(id); refresh(); });
    }
    if (item.diagramKind !== "state") {
      const used = new Set(bindings.all.map(b => b.stateDocumentId));
      const select = document.createElement("select");
      select.setAttribute("aria-label", "State diagram");
      select.add(new Option("Choose a state diagram…", ""));
      for (const { document: doc, result } of project.documents) {
        if (!used.has(doc.id) && result.ok && result.doc.meta.diagramKind === "state") {
          select.add(new Option(doc.name + " · " + doc.id, doc.id));
        }
      }
      if (select.length > 1) {
        body.append(select);
        const bind = action("Bind lifecycle", () => { bindings.bind(item, select.value); refresh(); });
        bind.disabled = true;
        select.onchange = () => { bind.disabled = !select.value; };
      } else if (!lens.lifecycles.length) note("Add an unbound state diagram to link a lifecycle.");
    } else note("Open the service’s Lens to bind a state diagram.");
    for (const h of body.querySelectorAll("h3")) {
      if (["Class members", "Sequence interactions", "Lifecycle"].includes(h.textContent!)) {
        const shortcut = action(h.textContent!, () => { h.focus(); h.scrollIntoView({ block: "start" }); });
        shortcuts.append(shortcut);
      }
    }
  }
  return (item: Item) => {
    render(item);
    dialog.showModal();
    dialog.scrollTop = 0;
  };
}
