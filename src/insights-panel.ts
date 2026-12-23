import { workspaceInsights, type EntityOccurrence, type Workspace, type WorkspaceEntry } from "./core";
import type { SourceTarget } from "./lens-panel";

export function renderInsights(body: HTMLElement, project: Workspace, visit: (item: SourceTarget) => void) {
  const stats = workspaceInsights(project);
  const note = document.createElement("p");
  note.textContent = (stats.failed.length || stats.partial.length
    ? "Incomplete coverage. Failed imports contribute no appearances. Files with warnings may omit elements. "
    : "") + "Only confirmed links merge appearances. Each candidate pair counts once. A single-document appearance may still have candidates.";
  body.replaceChildren(note);

  function section<T>(label: string, rows: readonly T[], render: (value: T, row: HTMLElement) => void) {
    const group = document.createElement("details");
    const title = document.createElement("summary");
    title.textContent = label + " · " + rows.length;
    group.append(title);
    body.append(group);
    let offset = 0;
    function more() {
      const end = Math.min(offset + 40, rows.length);
      while (offset < end) {
        const row = document.createElement("div");
        render(rows[offset++], row);
        group.append(row);
      }
      if (offset < rows.length) {
        const next = document.createElement("button");
        next.textContent = "Show more";
        next.onclick = () => { next.remove(); more(); };
        group.append(next);
      }
    }
    group.ontoggle = () => { if (group.open && !offset) more(); };
  }

  function link(row: HTMLElement, label: string, target: SourceTarget) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => visit(target);
    row.append(button);
  }
  function file({ document: doc }: WorkspaceEntry, row: HTMLElement) {
    link(row, doc.name + " · " + doc.id, { documentId: doc.id });
  }
  function appearance(item: EntityOccurrence, row: HTMLElement) {
    const line = item.format === "igm-json" ? undefined : item.sourceRef?.startLine;
    link(row, [item.label, item.elementId !== item.label && item.elementId, item.documentName,
      item.documentId, line && "Line " + line].filter(Boolean).join(" · "), { ...item, line });
  }
  for (const [format, files] of stats.formats) section("Documents · " + format, files, file);
  section("Import failures", stats.failed, (entry, row) => {
    file(entry, row);
    if (!entry.result.ok) row.append(entry.result.message);
  });
  if (stats.partial.length) section("Files with warnings", stats.partial, (entry, row) => {
    file(entry, row);
    row.append(entry.result.warnings.map(w => w.message).join(" / "));
  });
  section("Confirmed entities", stats.confirmed, (members, row) => {
    for (const item of members) appearance(item, row);
  });
  section("Single-document appearances", stats.singles, appearance);
  section("Unresolved candidates", stats.candidates, ({ left, item, evidence }, row) => {
    row.append(evidence.join(" · "));
    appearance(left, row);
    appearance(item, row);
  });
}
