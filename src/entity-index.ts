import type { SourceRef } from "./graph-model";
import type { Workspace, WorkspaceEntry } from "./workspace";

export interface OccurrenceKey {
  readonly workspaceId: string;
  readonly documentId: string;
  readonly elementId: string;
}

export interface EntityOccurrence extends OccurrenceKey {
  readonly documentName: string;
  readonly format: string;
  readonly diagramKind: string;
  readonly kind: string;
  readonly label: string;
  readonly sourceRef?: Readonly<SourceRef>;
}

/** The current workspace entries are the source of truth. Parsing an edit
 * replaces one entry, so only its index expires. Never match on names. */
export class EntityIndex {
  private readonly cache = new WeakMap<WorkspaceEntry, Map<string, EntityOccurrence>>();

  constructor(private readonly workspace: Workspace) {}

  private bucket(entry: WorkspaceEntry) {
    const cached = this.cache.get(entry);
    if (cached) return cached;
    const rows = new Map<string, EntityOccurrence>();
    const { document, result } = entry;
    if (result.ok) {
      const { diagramKind } = result.doc.meta;
      for (const node of result.doc.nodes) {
        if (node.kind === "container") continue;
        if (diagramKind === "state" && (node.kind === "start" || node.kind === "end")) continue;
        rows.set(node.id, Object.freeze({
          workspaceId: this.workspace.id, documentId: document.id, elementId: node.id,
          documentName: document.name, format: result.format, diagramKind,
          kind: node.kind, label: node.label,
          ...(node.sourceRef ? { sourceRef: Object.freeze({ ...node.sourceRef }) } : {}),
        }));
      }
    }
    this.cache.set(entry, rows);
    return rows;
  }

  get(key: OccurrenceKey): EntityOccurrence | undefined {
    if (key.workspaceId !== this.workspace.id) return undefined;
    const entry = this.workspace.get(key.documentId);
    return entry && this.bucket(entry).get(key.elementId);
  }

  forDocument(id: string): readonly EntityOccurrence[] {
    const entry = this.workspace.get(id);
    return entry ? Array.from(this.bucket(entry).values()) : [];
  }

  all(): readonly EntityOccurrence[] {
    return this.workspace.documents.flatMap(entry => Array.from(this.bucket(entry).values()));
  }
}
