import { renderInsights } from "./insights-panel";
import { initLens, type SourceTarget } from "./lens-panel";
import { initMatchingPanel } from "./matching-panel";
import type { EntityOccurrence, Workspace } from "./core";

export function initEntityPanel(current: () => Workspace, visit: (item: SourceTarget) => void, changed: () => void) {
  const panel = document.querySelector<HTMLDialogElement>("#entities")!;
  const list = panel.querySelector<HTMLElement>("#entity-list")!;
  const summary = panel.querySelector<HTMLElement>("#entity-summary")!;

  const insights = panel.querySelector<HTMLDetailsElement>("#workspace-insights")!;
  const body = insights.querySelector("div")!;
  function refresh() {
    if (!insights.open) return body.replaceChildren();
    renderInsights(body, current(), target => {
      panel.close();
      visit(target);
    });
  }
  insights.ontoggle = refresh;
  const resetMatching = initMatchingPanel(current, () => { changed(); refresh(); });

  const openLens = initLens(current, target => {
    panel.close();
    visit(target);
  }, changed);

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
      visit({ ...item, line: item.sourceRef?.startLine });
    };
    const lens = document.createElement("button");
    lens.textContent = "Lens";
    lens.className = "open-lens";
    lens.setAttribute("aria-label", "Lens for " + item.elementId + " in " + item.documentName);
    lens.onclick = () => current().entities.get(item) === item ? openLens(item) : populate();
    const row = document.createElement("div");
    row.className = "occurrence";
    row.append(button, lens);
    return row;
  }

  function populate() {
    const project = current();
    const entries = project.documents;
    list.replaceChildren();
    for (const binding of project.lifecycles.all) {
      if (project.lifecycles.activeOwner(binding)) continue;
      const warning = document.createElement("p");
      warning.textContent = "Inactive lifecycle · " + binding.owner[1] + " ↔ " +
        project.get(binding.stateDocumentId)!.document.name;
      const remove = document.createElement("button");
      remove.textContent = "Unbind";
      remove.onclick = () => {
        project.lifecycles.unbind(binding.stateDocumentId);
        changed();
        populate();
      };
      warning.append(remove);
      list.append(warning);
    }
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
  panel.onclose = () => { insights.open = false; resetMatching(); list.replaceChildren(); };
}
