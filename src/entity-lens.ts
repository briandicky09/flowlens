import type { EntityOccurrence as Item } from "./entity-index";
import { ref, type Ref } from "./entity-matching";
import type { GraphEdge } from "./graph-model";
import type { Workspace } from "./workspace";

export interface LifecycleBinding {
  readonly owner: Ref;
  readonly stateDocumentId: string;
}

export class Lifecycles {
  private bindings = new Map<string, LifecycleBinding>();
  constructor(private readonly project: Workspace) {}

  get all() { return Array.from(this.bindings.values()); }

  bind(owner: Item, stateDocumentId: string) {
    const result = this.project.get(stateDocumentId)?.result;
    if (this.project.entities.get(owner) !== owner || owner.diagramKind === "state" ||
        !result?.ok || result.doc.meta.diagramKind !== "state") throw new Error("Invalid lifecycle binding");
    if (this.bindings.has(stateDocumentId)) throw new Error("Unbind this lifecycle before assigning it again");
    this.bindings.set(stateDocumentId, { owner: ref(owner), stateDocumentId });
  }

  unbind(id: string) { return this.bindings.delete(id); }

  forgetDocument(id: string) {
    for (const b of this.all) {
      if (b.owner[0] === id || b.stateDocumentId === id) this.unbind(b.stateDocumentId);
    }
  }

  restore(value: unknown) {
    if (!Array.isArray(value) || !value.length) throw new Error("Missing lifecycle bindings");
    const next = new Map<string, LifecycleBinding>();
    for (const row of value) {
      const owner = row?.owner, id = row?.stateDocumentId;
      // Broken or retyped documents are allowed to round-trip as inactive bindings.
      if (!Array.isArray(owner) || owner.length !== 5 || owner.some(v => typeof v !== "string") ||
          !owner[1] || owner[4] === "state" || owner[0] === id || !this.project.get(owner[0]) ||
          typeof id !== "string" || !this.project.get(id) || next.has(id)) throw new Error("Invalid lifecycle binding");
      next.set(id, { owner: [owner[0], owner[1], owner[2], owner[3], owner[4]], stateDocumentId: id });
    }
    this.bindings = next;
  }

  activeOwner(binding: LifecycleBinding) {
    const result = this.project.get(binding.stateDocumentId)?.result;
    if (result?.ok && result.doc.meta.diagramKind === "state") return this.project.matching.resolve(binding.owner);
  }
}

export interface Evidence {
  readonly appearance: Item;
  readonly neighbor: Item;
  readonly edge: GraphEdge;
  readonly direction: "incoming" | "outgoing" | "undirected" | "internal";
}

/** Only edges incident to the confirmed appearances contribute evidence. */
export function entityLens(project: Workspace, selected: Item) {
  const appearances = project.matching.members(selected);
  const own = new Set(appearances);
  const group = project.matching.groupKeys();
  const neighbors = new Map<string, Evidence[]>();
  const messages: Evidence[] = [];
  const classes: { appearance: Item; members: string[] }[] = [];
  const documents = new Set(appearances.map(item => item.documentId));
  const incomplete: string[] = [];
  for (const id of documents) {
    const result = project.get(id)!.result;
    if (!result.ok) continue;
    if (result.warnings.length) incomplete.push(id);
    const nodes = new Map(project.entities.forDocument(id).map(item => [item.elementId, item]));
    if (result.doc.meta.diagramKind === "class") {
      for (const node of result.doc.nodes) {
        const appearance = nodes.get(node.id);
        const members = node.ext?.["class.members"];
        if (appearance && own.has(appearance)) classes.push({ appearance,
          members: Array.isArray(members) ? members.filter((v): v is string => typeof v === "string") : [] });
      }
    }
    for (const edge of result.doc.edges) {
      const a = nodes.get(edge.source), b = nodes.get(edge.target);
      if (!a || !b || (!own.has(a) && !own.has(b))) continue;
      const [appearance, neighbor] = own.has(a) ? [a, b] : [b, a];
      const direction = own.has(neighbor) ? "internal" : !edge.directed ? "undirected" :
        own.has(a) ? "outgoing" : "incoming";
      const evidence: Evidence = { appearance, neighbor, edge, direction };
      if (appearance.diagramKind === "sequence") messages.push(evidence);
      if (direction === "internal") continue;
      const key = group(neighbor);
      const rows = neighbors.get(key) ?? [];
      rows.push(evidence);
      neighbors.set(key, rows);
    }
  }
  const lifecycles = project.lifecycles.all.filter(binding => {
    const owner = project.lifecycles.activeOwner(binding);
    return owner && own.has(owner);
  });
  return { appearances, documentCount: documents.size, neighbors: Array.from(neighbors.values()),
    messages, classes, lifecycles, incomplete };
}
