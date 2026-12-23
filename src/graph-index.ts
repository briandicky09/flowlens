import type { GraphDocument } from "./graph-model";

export type Direction = "up" | "down";

export interface Arc {
  readonly to: string;
  readonly id: string;
  readonly kind: string;
  readonly directed: boolean;
}

function compare(a: string, b: string) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Snapshot of a validated document. Rebuild after an edit, reuse between queries. */
export class GraphIndex {
  readonly ids: readonly string[];
  readonly edgeCount: number;
  private readonly up = new Map<string, Arc[]>();
  private readonly down = new Map<string, Arc[]>();

  constructor(doc: GraphDocument) {
    this.ids = doc.nodes.filter(n => n.kind !== "container").map(n => n.id).sort();
    for (const id of this.ids) {
      this.up.set(id, []);
      this.down.set(id, []);
    }
    let count = 0;
    for (const { id, source, target, kind, directed } of doc.edges) {
      if (!this.has(source) || !this.has(target)) continue;
      count++;
      const forward = { id, to: target, kind, directed };
      const reverse = { id, to: source, kind, directed };
      this.down.get(source)!.push(forward);
      this.up.get(target)!.push(reverse);
      if (!directed && source !== target) {
        this.down.get(target)!.push(reverse);
        this.up.get(source)!.push(forward);
      }
    }
    this.edgeCount = count;
    for (const map of [this.down, this.up]) {
      for (const arcs of map.values()) arcs.sort((a, b) => compare(a.to, b.to) || compare(a.id, b.id));
    }
  }

  has(id: string): boolean { return this.down.has(id); }

  neighbors(id: string, direction: Direction): readonly Arc[] {
    return this[direction].get(id) ?? [];
  }
}

export type GraphInput = GraphDocument | GraphIndex;

export function indexGraph(input: GraphInput): GraphIndex {
  return input instanceof GraphIndex ? input : new GraphIndex(input);
}
