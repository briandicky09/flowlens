import { initSearchPanel } from "./search-panel";
import type { SourceTarget } from "./lens-panel";
import { initEntityPanel } from "./entity-panel";
import { downloadDataUrl } from "./export";
import type { Session } from "./session";
import { Workspace, type WorkspaceEntry } from "./core";

export function initWorkspace<View>(initial: string, shared: boolean, editor: HTMLTextAreaElement,
  leave: (id: string) => View | undefined, show: (id: string | null, saved?: View) => void, forget: (id: string) => void, locate: (id: string) => void, drafts: Map<string, string>, changed: () => void) {
  let project = new Workspace("session", "Workspace");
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

  type Stop = { id: string; source: string; view?: View };
  const past: Stop[] = [], future: Stop[] = [];
  const back = document.querySelector<HTMLButtonElement>("#nav-back")!;
  const forward = document.querySelector<HTMLButtonElement>("#nav-forward")!;

  function updateNavigation() {
    for (const [button, stack, label] of [[back, past, "Back"], [forward, future, "Forward"]] as const) {
      const target = stack[stack.length - 1];
      button.disabled = !target;
      button.title = target ? label + " · " + project.get(target.id)!.document.name : label;
    }
  }

  function travel(from: Stop[]) {
    const stop = from.pop();
    if (stop) switchTo(stop.id, stop, from === past ? future : past);
  }
  back.onclick = () => travel(past);
  forward.onclick = () => travel(future);

  function switchTo(id: string | null, restore?: Stop, destination = past, jump = false) {
    drawer.close();
    if (active) {
      save();
      const view = leave(active);
      if (id && (restore || jump || id !== active)) {
        if (!restore) future.length = 0;
        destination.push({ id: active, source: project.get(active)!.document.source, view });
        if (destination.length > 50) destination.shift();
      }
    }
    active = id;
    if (id) open.add(id);
    editor.value = id ? project.get(id)!.document.source : "";
    editor.disabled = !id;
    error.hidden = true;
    document.querySelector<HTMLElement>("#link-error")!.hidden = true;
    document.querySelector<HTMLButtonElement>("#share")!.disabled = !editor.value.trim();
    draw();
    // A changed source may reuse an old element ID or line for a different node.
    show(id, restore && restore.source === editor.value ? restore.view : undefined);
    if (!id) drawer.showModal();
  }

  function current() {
    save();
    return project;
  }

  function visit(item: SourceTarget) {
    switchTo(item.documentId, undefined, past, true);
    if (item.elementId) locate(item.elementId);
    const result = project.get(item.documentId)?.result;
    if (item.line && result?.ok && result.format !== "igm-json") {
      const lines = editor.value.split("\n");
      const n = item.line - 1;
      if (!Number.isInteger(n) || n < 0 || n >= lines.length) return;
      const start = lines.slice(0, n).reduce((pos, line) => pos + line.length + 1, 0);
      editor.focus();
      editor.setSelectionRange(start, start + lines[n].length);
      editor.scrollTop = Math.max(0, n * parseFloat(getComputedStyle(editor).lineHeight) - editor.clientHeight / 2);
    }
  }

  initEntityPanel(current, visit, changed);
  initSearchPanel(current, hit => {
    visit(hit);
    editor.focus();
  });

  function replace(next: Workspace, tabs: string[], selected: string | null, after: Session["drafts"]) {
    if (active) leave(active);
    for (const entry of project.documents) forget(entry.document.id);
    active = null;
    past.length = future.length = 0;
    project = next;
    open.clear();
    for (const id of tabs) open.add(id);
    for (const [id, text] of after) drafts.set(id, text);
    switchTo(selected);
  }

  async function importProject(file: File) {
    drawer.close();
    const previous = project;
    try {
      const text = await file.text();
      const next = Workspace.restore(JSON.parse(text));
      if (project !== previous || !confirm("Replace all open and closed documents and Compare drafts with “" +
        next.name + "”? Export first to keep a backup.")) return;
      const tabs = next.documents.map(entry => entry.document.id);
      replace(next, tabs, tabs[0] ?? null, []);
    } catch (e) {
      error.hidden = false;
      error.textContent = "Workspace import failed. " + (e instanceof Error ? e.message : "Check the file.");
    }
  }

  const projectFile = document.querySelector<HTMLInputElement>("#project-file")!;
  document.querySelector("#import-workspace")!.addEventListener("click", () => projectFile.click());
  projectFile.onchange = () => {
    const file = projectFile.files?.[0];
    projectFile.value = "";
    if (file) void importProject(file);
  };
  document.querySelector("#export-workspace")!.addEventListener("click", () => {
    save();
    const blob = new Blob([JSON.stringify(project.snapshot(), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, "Workspace.flowlens.json");
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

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
    updateNavigation();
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
        for (const stack of [past, future]) {
          for (let i = stack.length - 1; i >= 0; i--) {
            if (stack[i].id === id) stack.splice(i, 1);
          }
        }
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
    changed();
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
    if (batch.some(file => /\.flowlens\.json$/i.test(file.name))) {
      if (batch.length === 1) return importProject(batch[0]);
      drawer.close();
      error.hidden = false;
      error.textContent = "Open one workspace at a time, separately from diagrams.";
      return;
    }
    const target = project;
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
        if (target !== project) return;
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
  function snapshot(): Omit<Session, "drafts"> {
    const state = project.snapshot();
    // Capture pending text without waiting for the debounced parser.
    const documents = state.documents.map(doc => doc.id === active && doc.source !== editor.value
      ? { id: doc.id, name: doc.name, source: editor.value } : doc);
    return { project: { ...state, documents }, tabs: [...open], active };
  }
  return { save, snapshot, replace, get active() { return active; } };
}
