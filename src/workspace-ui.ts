import { Workspace, type WorkspaceEntry } from "./core";

export function initWorkspace(initial: string, shared: boolean, editor: HTMLTextAreaElement,
  leave: (id: string) => void, show: (id: string | null) => void, forget: (id: string) => void) {
  const project = new Workspace("session", "Workspace");
  const tabs = document.querySelector<HTMLElement>("#tabs")!;
  const files = document.querySelector<HTMLElement>("#documents")!;
  const drawer = document.querySelector<HTMLDialogElement>("#files")!;
  const picker = document.querySelector<HTMLInputElement>("#source-file")!;
  const error = document.querySelector<HTMLElement>("#file-error")!;
  const copy = document.querySelector<HTMLSelectElement>("#copy-from")!;
  const first = project.add({ name: shared ? "Shared diagram" : "checkout.mmd", source: initial });
  let active: string | null = first.document.id;
  const open = new Set([active]);

  function save() {
    if (!active) return;
    const entry = project.get(active)!;
    if (entry.document.source === editor.value) return entry;
    const next = project.update(active, { source: editor.value, format: null });
    if (entry.result.ok !== next.result.ok) draw();
    return next;
  }

  function switchTo(id: string | null) {
    drawer.close();
    if (active) {
      save();
      leave(active);
    }
    active = id;
    if (id) open.add(id);
    editor.value = id ? project.get(id)!.document.source : "";
    editor.disabled = !id;
    error.hidden = true;
    document.querySelector<HTMLElement>("#link-error")!.hidden = true;
    document.querySelector<HTMLButtonElement>("#share")!.disabled = !editor.value.trim();
    draw();
    show(id);
    if (!id) drawer.showModal();
  }

  function close(id: string) {
    const ids = [...open];
    const i = ids.indexOf(id);
    open.delete(id);
    if (active === id) switchTo(ids[i + 1] ?? ids[i - 1] ?? null);
    else draw();
  }

  function button(text: string, click: () => void) {
    const b = document.createElement("button");
    b.textContent = text;
    b.onclick = click;
    return b;
  }

  function label(entry: WorkspaceEntry, duplicates: Set<string>) {
    const { name, id } = entry.document;
    return name + (duplicates.has(name) ? " · " + id : "");
  }

  function draw() {
    const entries = project.documents;
    const names = new Set<string>(), duplicates = new Set<string>();
    for (const { document: { name } } of entries) {
      if (names.has(name)) duplicates.add(name);
      names.add(name);
    }
    files.replaceChildren();
    tabs.replaceChildren();
    copy.replaceChildren(new Option("Copy from…", ""));
    for (const entry of entries) {
      const { id, name } = entry.document;
      const title = label(entry, duplicates);
      const row = document.createElement("div");
      const item = button(title, () => { switchTo(id); editor.focus(); });
      item.setAttribute("aria-current", String(id === active));
      const rename = button("Rename", () => {
        const next = prompt("Document name", name)?.trim();
        if (!next || next === name) return;
        save();
        project.update(id, { name: next });
        if (active === id) switchTo(id);
        else draw();
      });
      const remove = button("Delete", () => {
        if (!confirm("Delete “" + title + "” and its drafts from this workspace?")) return;
        close(id);
        project.remove(id);
        forget(id);
        draw();
      });
      row.append(item, rename, remove);
      files.append(row);
      copy.add(new Option(title, id));
    }
    for (const id of open) {
      const entry = project.get(id)!;
      const title = label(entry, duplicates);
      const tab = document.createElement("span");
      tab.dataset.id = id;
      const pick = button((entry.result.ok ? "" : "⚠ ") + title, () => {
        if (id !== active) switchTo(id);
        tabs.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus();
      });
      pick.title = title;
      pick.setAttribute("aria-current", String(id === active));
      const dismiss = button("×", () => {
        close(id);
        tabs.querySelector<HTMLButtonElement>('[aria-current="true"]')?.focus();
      });
      dismiss.setAttribute("aria-label", "Close " + title);
      tab.append(pick, dismiss);
      tabs.append(tab);
    }
    tabs.querySelector('[aria-current="true"]')?.parentElement?.scrollIntoView({ block: "nearest", inline: "nearest" });
    document.querySelector<HTMLButtonElement>("#compare")!.disabled = !active;
    document.querySelector<HTMLButtonElement>("#export-png")!.disabled = !active;
    document.querySelector("#file-count")!.textContent = String(entries.length);
  }

  function create() {
    const name = prompt("New document name", "Untitled.mmd")?.trim();
    if (!name) return;
    switchTo(project.add({ name, source: "" }).document.id);
    editor.focus();
  }
  document.querySelector("#show-files")!.addEventListener("click", () => { save(); drawer.showModal(); });
  document.querySelectorAll(".new-document").forEach(b => b.addEventListener("click", create));
  document.querySelectorAll(".open-files").forEach(b => b.addEventListener("click", () => picker.click()));
  copy.onchange = () => {
    const id = copy.value;
    copy.value = "";
    if (!id) return;
    save();
    const after = document.querySelector<HTMLTextAreaElement>("#after")!;
    const source = project.get(id)!.document.source;
    if (after.value !== editor.value && after.value !== source && !confirm("Replace the After draft?")) return;
    after.value = source;
    after.dispatchEvent(new Event("input"));
  };

  async function addFiles(batch: File[]) {
    if (!batch.length) return;
    const previous = active;
    const failed: string[] = [];
    const added: WorkspaceEntry[] = [];
    for (const file of batch) {
      if (!/\.(mmd|mermaid|txt|dot|gv|json)$/i.test(file.name)) {
        failed.push(file.name);
        continue;
      }
      try {
        const source = await file.text();
        const format = /\.(dot|gv)$/i.test(file.name) ? "dot" : /\.json$/i.test(file.name) ? "igm-json" : undefined;
        const entry = project.add({ name: file.name, source, format });
        added.push(entry);
      } catch { failed.push(file.name); }
    }
    const next = added.find(e => e.result.ok) ?? added[0];
    if (next) {
      for (const e of added) open.add(e.document.id);
      if (previous === active) switchTo(next.document.id);
      else draw();
    } else drawer.close();
    if (failed.length) {
      error.textContent = "Could not open " + failed.join(", ");
      error.hidden = false;
    }
  }
  picker.onchange = () => {
    const batch = Array.from(picker.files ?? []);
    picker.value = "";
    void addFiles(batch);
  };
  document.addEventListener("dragover", event => {
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    document.body.classList.add("dropping");
  });
  document.addEventListener("dragleave", event => {
    if (!event.relatedTarget) document.body.classList.remove("dropping");
  });
  document.addEventListener("drop", event => {
    document.body.classList.remove("dropping");
    if (!event.dataTransfer?.types.includes("Files")) return;
    event.preventDefault();
    void addFiles(Array.from(event.dataTransfer.files));
  });
  draw();
  return { save, get active() { return active; } };
}
