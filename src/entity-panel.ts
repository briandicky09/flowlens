import { initMatchingPanel } from "./matching-panel";
import type { EntityOccurrence, Workspace } from "./core";

export function initEntityPanel(current: () => Workspace, visit: (item: EntityOccurrence) => void, changed: () => void) {
  const panel = document.querySelector<HTMLDialogElement>("#entities")!;
  const list = panel.querySelector<HTMLElement>("#entity-list")!;
  const summary = panel.querySelector<HTMLElement>("#entity-summary")!;

  const resetMatching = initMatchingPanel(current, changed);

  function row(item: EntityOccurrence) {
    const button = document.createElement("button");
    const name = document.createElement("b");
    name.textContent = item.label || item.elementId;
    const meta = document.createElement("span");
    const ref = item.sourceRef;
    const location = ref ? (item.format === "igm-json" ? ref.file + ":" : "Line ") + ref.startLine : "";
    meta.textContent = [item.elementId !== item.label ? item.elementId : "", item.kind, location]
      .filter(Boolean).join(" · ");
    button.append(name, meta);
    button.onclick = () => {
      const live = current().entities.get(item);
      if (live !== item) return populate();
      panel.close();
      visit(item);
    };
    return button;
  }

  function populate() {
    const project = current();
    const entries = project.documents;
    list.replaceChildren();
    let total = 0;
    for (const { document: doc, result } of entries) {
      const items = project.entities.forDocument(doc.id);
      total += items.length;
      const section = document.createElement("details");
      const title = document.createElement("summary");
      const kind = result.ok ? result.doc.meta.diagramKind : "Import failed";
      title.textContent = [doc.name, doc.id, kind, items.length].join(" · ");
      section.append(title);
      if (!result.ok || result.warnings.length) {
        title.append(" ⚠");
        const issue = document.createElement("p");
        issue.textContent = result.ok ? "Partial import · " + result.warnings.map(w =>
          "Line " + w.line + " · " + w.message).join(" / ") : result.message;
        section.append(issue);
      }
      const more = document.createElement("button");
      more.textContent = "Show more";
      let offset = 0;
      function appendRows() {
        more.remove();
        for (const item of items.slice(offset, offset + 40)) section.append(row(item));
        offset += 40;
        if (offset < items.length) section.append(more);
      }
      more.onclick = appendRows;
      section.ontoggle = () => { if (section.open && !offset) appendRows(); };
      section.open = entries.length <= 5 || !result.ok || !!result.warnings.length;
      list.append(section);
    }
    summary.textContent = total + (total === 1 ? " occurrence" : " occurrences")
      + " · " + entries.length + (entries.length === 1 ? " document" : " documents");
  }

  document.querySelector("#show-entities")!.addEventListener("click", () => {
    populate();
    panel.showModal();
    panel.scrollTop = 0;
  });
  panel.onclose = () => { resetMatching(); list.replaceChildren(); };
}
