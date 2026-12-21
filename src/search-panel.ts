import { workspaceSearch, type Workspace, type WorkspaceHit } from "./core";

export function initSearchPanel(current: () => Workspace, visit: (hit: WorkspaceHit) => void) {
  const dialog = document.querySelector<HTMLDialogElement>("#global-search")!;
  const query = dialog.querySelector("input")!;
  const file = dialog.querySelector<HTMLSelectElement>("#search-file")!;
  const type = dialog.querySelector<HTMLSelectElement>("#search-type")!;
  const list = dialog.querySelector<HTMLElement>("#global-results")!;
  const status = dialog.querySelector<HTMLElement>("[role=status]")!;
  const trigger = document.querySelector<HTMLButtonElement>("#open-search")!;
  const pageSize = 40;

  function open() {
    if (dialog.open || document.body.inert) return;
    const previous = document.activeElement;
    const cursor = previous instanceof HTMLTextAreaElement ? [previous.selectionStart, previous.selectionEnd] as const : null;
    function restoreCursor() {
      if (previous instanceof HTMLTextAreaElement && cursor) previous.setSelectionRange(...cursor);
    }
    const project = current();
    const index = workspaceSearch(project);
    let results: WorkspaceHit[] = [];
    let selected = 0;
    query.value = "";
    file.replaceChildren(new Option("All files", ""));
    for (const { document: doc } of project.documents) file.add(new Option(doc.name + " · " + doc.id, doc.id));
    type.replaceChildren(new Option("All types", ""), new Option("Documents", "document"),
      new Option("Entities", "entity"), new Option("Aliases", "alias"));
    for (const kind of index.kinds) type.add(new Option("Entity · " + kind, "kind:" + kind));

    function choose(i: number) {
      if (!results[i]) return;
      dialog.onclose = null;
      dialog.close();
      restoreCursor();
      visit(results[i]);
      cleanup();
    }

    function mark(i: number) {
      const offset = Math.floor(i / pageSize) * pageSize;
      if (!list.children.length || Math.floor(selected / pageSize) !== Math.floor(i / pageSize)) {
        list.replaceChildren();
        results.slice(offset, offset + pageSize).forEach((hit, j) => {
          const pos = offset + j;
          const row = document.createElement("div");
          row.id = "hit-" + pos;
          row.setAttribute("role", "option");
          row.setAttribute("aria-setsize", String(results.length));
          row.setAttribute("aria-posinset", String(pos + 1));
          const title = document.createElement("b");
          title.textContent = hit.title + (hit.label ? " → " + hit.label : "");
          const detail = document.createElement("small");
          detail.textContent = [hit.type, hit.kind, hit.elementId !== hit.title ? hit.elementId : "",
            hit.diagram, hit.documentName, hit.documentId, hit.line ? "Line " + hit.line : ""]
            .filter(Boolean).join(" · ");
          row.append(title, detail);
          row.onclick = () => choose(pos);
          list.append(row);
        });
      }
      selected = i;
      const active = list.children[i - offset];
      for (const el of list.children) el.setAttribute("aria-selected", String(el === active));
      if (active) {
        query.setAttribute("aria-activedescendant", active.id);
        active.scrollIntoView({ block: "nearest" });
      } else query.removeAttribute("aria-activedescendant");
      status.textContent = results.length ? (i + 1) + " of " + results.length : "No matches in this workspace";
      prev.disabled = !offset;
      next.disabled = offset + pageSize >= results.length;
      prev.hidden = next.hidden = results.length <= pageSize;
    }
    const prev = dialog.querySelector<HTMLButtonElement>("#search-prev")!;
    const next = dialog.querySelector<HTMLButtonElement>("#search-next")!;
    prev.onclick = () => mark(Math.max(0, selected - pageSize));
    next.onclick = () => mark(Math.min(results.length - 1, selected + pageSize));
    function refresh() {
      const kind = type.value.startsWith("kind:") ? type.value.slice(5) : undefined;
      results = index.search(query.value, { documentId: file.value, kind,
        type: kind ? "entity" : (type.value || undefined) as WorkspaceHit["type"] | undefined });
      list.replaceChildren();
      mark(0);
    }
    query.oninput = file.onchange = type.onchange = refresh;
    query.onkeydown = event => {
      if (event.isComposing || !results.length) return;
      if (event.key === "Enter") choose(selected);
      else if (event.key === "ArrowDown") mark((selected + 1) % results.length);
      else if (event.key === "ArrowUp") mark((selected + results.length - 1) % results.length);
      else return;
      event.preventDefault();
    };
    function cleanup() {
      query.oninput = query.onkeydown = file.onchange = type.onchange = null;
      prev.onclick = next.onclick = null;
      dialog.onclose = null;
      list.replaceChildren();
      file.replaceChildren();
      query.value = "";
    }
    dialog.onclose = () => {
      if (dialog.open) return;
      cleanup();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
      else trigger.focus();
      restoreCursor();
    };
    dialog.showModal();
    query.focus();
    refresh();
  }
  trigger.onclick = open;
  document.addEventListener("keydown", event => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== "k") return;
    if (document.querySelector("dialog[open]:not(#files):not(#global-search)")) return;
    event.preventDefault();
    if (dialog.open) query.focus();
    else open();
  });
  dialog.addEventListener("keydown", event => {
    if (event.key === "Escape" && !event.isComposing) {
      event.preventDefault();
      dialog.close();
    }
  });
}
