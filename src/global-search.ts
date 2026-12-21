import type { Workspace } from "./workspace";

export interface WorkspaceHit {
  type: "document" | "entity" | "alias";
  title: string;
  documentId: string;
  documentName: string;
  elementId?: string;
  label?: string;
  kind?: string;
  diagram: string;
  line?: number;
}

export interface SearchFilter {
  documentId?: string;
  type?: WorkspaceHit["type"];
  kind?: string;
}

const fold = (s: string) => s.normalize("NFKC").toLowerCase().trim();

/** Snapshot for one palette invocation. Resolve aliases only against live occurrences. */
export function workspaceSearch(project: Workspace) {
  const rows: WorkspaceHit[] = [];
  for (const { document: doc, result } of project.documents) {
    const origin = { documentId: doc.id, documentName: doc.name,
      diagram: result.ok ? result.doc.meta.diagramKind : "Import failed" };
    rows.push({ ...origin, type: "document", title: doc.name });
    for (const item of project.entities.forDocument(doc.id)) {
      rows.push({ ...origin, type: "entity", title: item.label || item.elementId,
        elementId: item.elementId, kind: item.kind,
        line: item.format === "igm-json" ? undefined : item.sourceRef?.startLine });
    }
  }
  for (const decision of project.matching.decisions) {
    if (decision.type !== "alias") continue;
    const item = project.matching.resolve(decision.left);
    if (!item) continue;
    rows.push({ type: "alias", title: decision.alias, label: item.label,
      documentId: item.documentId, documentName: item.documentName, elementId: item.elementId,
      diagram: item.diagramKind, kind: item.kind,
      line: item.format === "igm-json" ? undefined : item.sourceRef?.startLine });
  }
  const entries = rows.map(hit => ({
    hit, title: fold(hit.title), id: fold(hit.type === "entity" ? hit.elementId! : ""),
  }));
  function search(text: string, filter: SearchFilter = {}) {
    const query = fold(text);
    // Stable buckets retain document order within each match quality.
    const buckets: WorkspaceHit[][] = [[], [], [], []];
    for (const { hit, title, id } of entries) {
      if (filter.documentId && filter.documentId !== hit.documentId) continue;
      if (filter.type && filter.type !== hit.type) continue;
      if (filter.kind && filter.kind !== hit.kind) continue;
      if (!query) buckets[0].push(hit);
      else if (title === query || id === query) buckets[hit.type === "alias" ? 0 : 1].push(hit);
      else if (title.startsWith(query) || id.startsWith(query)) buckets[2].push(hit);
      else if (title.includes(query) || id.includes(query)) buckets[3].push(hit);
    }
    return buckets.flat();
  }
  return { search, kinds: [...new Set(rows.flatMap(r => r.kind ? [r.kind] : []))].sort() };
}
