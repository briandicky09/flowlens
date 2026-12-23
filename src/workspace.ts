import { Lifecycles, type LifecycleBinding } from "./entity-lens";
import { EntityMatching, type MatchRecord } from "./entity-matching";
import { EntityIndex } from "./entity-index";
import type { ImportResult } from "./importer";
import { importGraph } from "./parse-source";

/** Format is an optional importer override. Omission keeps automatic detection. */
export interface DocumentSource {
  readonly name: string;
  readonly source: string;
  readonly format?: string;
}

export interface WorkspaceDocument extends DocumentSource {
  readonly id: string;
}

export interface WorkspaceSnapshot {
  readonly schemaVersion: "1.0" | "1.1" | "1.2";
  readonly lifecycles?: readonly LifecycleBinding[];
  readonly matching?: readonly MatchRecord[];
  readonly id: string;
  readonly name: string;
  readonly nextDocumentNumber: number;
  readonly documents: readonly WorkspaceDocument[];
}

export interface WorkspaceEntry {
  readonly document: WorkspaceDocument;
  readonly result: ImportResult;
}

function required(value: string, field: string) {
  if (!value.trim()) throw new Error(field + " cannot be blank");
  return value;
}

/** One in-memory project. The host supplies the workspace ID. Document IDs
 * are local to the workspace and never depend on a file name or graph node. */
export class Workspace {
  readonly entities = new EntityIndex(this);
  readonly lifecycles = new Lifecycles(this);
  readonly matching = new EntityMatching(this);
  private readonly entries = new Map<string, WorkspaceEntry>();
  private nextDocumentNumber = 1;

  constructor(readonly id: string, readonly name: string) {
    required(id, "Workspace ID");
    required(name, "Workspace name");
  }

  /** Validate the entire envelope before invoking any document importer. */
  static restore(value: unknown): Workspace {
    function record(item: unknown): item is Record<string, unknown> {
      return typeof item === "object" && item !== null && !Array.isArray(item);
    }
    if (!record(value) || (value.schemaVersion !== "1.0" && value.schemaVersion !== "1.1" && value.schemaVersion !== "1.2")) throw new Error("Unsupported workspace version");
    const { id, name, documents, nextDocumentNumber: next } = value;
    if (typeof id !== "string" || typeof name !== "string" || !Array.isArray(documents)) {
      throw new Error("Invalid workspace metadata");
    }
    if (typeof next !== "number" || !Number.isSafeInteger(next) || next < 1 || next >= Number.MAX_SAFE_INTEGER) {
      throw new Error("Invalid document counter");
    }
    const project = new Workspace(id, name);
    const seen = new Set<string>();
    const checked = documents.map((doc, i): WorkspaceDocument => {
      if (!record(doc) || typeof doc.id !== "string" || !/^doc-[1-9][0-9]*$/.test(doc.id)
          || Number(doc.id.slice(4)) >= next || typeof doc.name !== "string" || !doc.name.trim()
          || typeof doc.source !== "string" || (doc.format !== undefined &&
          (typeof doc.format !== "string" || !/^[a-z][a-z0-9-]*$/.test(doc.format)))) {
        throw new Error("Invalid workspace document " + (i + 1));
      }
      if (seen.has(doc.id)) throw new Error("Duplicate document ID " + doc.id);
      seen.add(doc.id);
      return { id: doc.id, name: doc.name, source: doc.source, format: doc.format };
    });
    for (const doc of checked) project.parse(doc.id, doc);
    if (value.schemaVersion !== "1.0") project.matching.restore(value.matching);
    else if ("matching" in value) throw new Error("Matching requires workspace version 1.1");
    if (value.schemaVersion === "1.2") project.lifecycles.restore(value.lifecycles);
    else if ("lifecycles" in value) throw new Error("Lifecycle bindings require workspace version 1.2");
    project.nextDocumentNumber = next;
    return project;
  }

  get documents(): readonly WorkspaceEntry[] {
    return Array.from(this.entries.values());
  }

  get(id: string) {
    return this.entries.get(id);
  }

  add(input: DocumentSource) {
    if (this.nextDocumentNumber >= Number.MAX_SAFE_INTEGER - 1) throw new Error("Document IDs exhausted");
    const entry = this.parse("doc-" + this.nextDocumentNumber, input);
    this.nextDocumentNumber++;
    return entry;
  }

  /** A null override returns to automatic format detection. */
  update(id: string, patch: { name?: string; source?: string; format?: string | null }) {
    const entry = this.get(id);
    if (!entry) throw new Error("Unknown workspace document: " + id);
    const old = entry.document;
    const name = patch.name ?? old.name;
    const source = patch.source ?? old.source;
    const format = patch.format === undefined ? old.format : patch.format ?? undefined;
    if (old.name === name && old.source === source && old.format === format) return entry;
    return this.parse(id, { name, source, format });
  }

  remove(id: string) {
    if (!this.entries.delete(id)) return false;
    this.matching.forgetDocument(id);
    this.lifecycles.forgetDocument(id);
    return true;
  }

  /** Only authoritative inputs belong in the versioned project model. */
  snapshot(): WorkspaceSnapshot {
    const decisions = this.matching.decisions;
    const lifecycles = this.lifecycles.all;
    return {
      schemaVersion: lifecycles.length ? "1.2" : decisions.length ? "1.1" : "1.0", id: this.id, name: this.name,
      ...(decisions.length || lifecycles.length ? { matching: decisions } : {}),
      ...(lifecycles.length ? { lifecycles } : {}),
      nextDocumentNumber: this.nextDocumentNumber,
      documents: this.documents.map(entry => entry.document),
    };
  }

  private parse(id: string, input: DocumentSource): WorkspaceEntry {
    const name = required(input.name, "Document name");
    const document = Object.freeze({ id, name, source: input.source,
      ...(input.format === undefined ? {} : { format: input.format }) });
    let result: ImportResult;
    try {
      result = importGraph(document.source, { fileName: name, format: document.format });
    } catch (error) {
      // A parser exception belongs to this draft, never to the entire project.
      result = { ok: false, code: "invalid-input", warnings: [],
        message: error instanceof Error ? error.message : "Document import failed" };
    }
    const entry = Object.freeze({ document, result });
    this.entries.set(id, entry);
    return entry;
  }
}
