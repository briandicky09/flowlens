import type { EntityOccurrence as Item } from "./entity-index";
import type { Workspace } from "./workspace";

// Workspace-local snapshots. Changes to labels or semantic types require review,
// while renames of files and changes in source line numbers preserve identity.
export type Ref = readonly [doc: string, element: string, kind: string, label: string, diagram: string];
export type MatchRecord =
  | { readonly type: "alias"; readonly left: Ref; readonly alias: string }
  | { readonly type: "confirm" | "reject"; readonly left: Ref; readonly right: Ref };

export function ref(item: Item): Ref {
  return [item.documentId, item.elementId, item.kind, item.label, item.diagramKind];
}
const key = (r: Ref) => JSON.stringify(r);
const normalize = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[\s_.-]+/gu, "");

function touches(record: MatchRecord, id: string) {
  return key(record.left) === id || (record.type !== "alias" && key(record.right) === id);
}

function representatives(records: readonly MatchRecord[]) {
  const parent = new Map<string, string>();
  function find(id: string) {
    let root = id;
    while (parent.has(root)) root = parent.get(root)!;
    if (root !== id) parent.set(id, root);
    return root;
  }
  for (const record of records) {
    if (record.type !== "confirm") continue;
    const a = find(key(record.left)), b = find(key(record.right));
    if (a !== b) parent.set(b, a);
  }
  return (r: Ref) => find(key(r));
}

function check(records: readonly MatchRecord[]) {
  const group = representatives(records);
  for (const r of records) {
    if (r.type === "reject" && group(r.left) === group(r.right)) {
      throw new Error("A rejected pair would be linked. Remove the rejection or split the group first.");
    }
  }
}

export class EntityMatching {
  private records: readonly MatchRecord[] = [];
  private history: (readonly MatchRecord[])[] = [];
  constructor(private readonly workspace: Workspace) {}

  get decisions() { return this.records; }
  get canUndo() { return this.history.length > 0; }

  /** Validate portable decisions even when a draft currently fails to parse. */
  restore(value: unknown) {
    if (!Array.isArray(value)) throw new Error("Invalid matching records");
    const seen = new Set<string>();
    const read = (data: unknown): Ref => {
      if (!Array.isArray(data) || data.length !== 5 || data.some(s => typeof s !== "string")
          || !this.workspace.get(data[0]) || !data[1]) throw new Error("Invalid matching reference");
      return [data[0], data[1], data[2], data[3], data[4]];
    };
    const next = value.map((row): MatchRecord => {
      if (!row || typeof row !== "object") throw new Error("Invalid matching decision");
      const left = read(row.left);
      const { type } = row;
      if (type === "alias") {
        if (typeof row.alias !== "string" || !normalize(row.alias)) throw new Error("Invalid alias");
        const id = JSON.stringify([left, normalize(row.alias)]);
        if (seen.has(id)) throw new Error("Duplicate alias");
        seen.add(id);
        return { type, left, alias: row.alias };
      }
      if (type !== "confirm" && type !== "reject") throw new Error("Unknown matching decision");
      const right = read(row.right);
      const id = JSON.stringify([key(left), key(right)].sort());
      if (left[0] === right[0] || seen.has(id)) throw new Error("Invalid or duplicate matching pair");
      seen.add(id);
      return { type, left, right };
    });
    check(next);
    this.records = next;
    this.history = [];
  }

  forgetDocument(id: string) {
    this.records = this.records.filter(r => r.left[0] !== id && (r.type === "alias" || r.right[0] !== id));
    this.history = [];
  }

  resolve(r: Ref) {
    const item = this.workspace.entities.get({ workspaceId: this.workspace.id, documentId: r[0], elementId: r[1] });
    return item && key(ref(item)) === key(r) ? item : undefined;
  }

  unresolved(r: MatchRecord) {
    return !this.resolve(r.left) || (r.type !== "alias" && !this.resolve(r.right));
  }

  private require(item: Item) {
    if (this.workspace.entities.get(item) !== item) throw new Error("This occurrence changed. Reopen the index.");
    return ref(item);
  }

  private commit(next: readonly MatchRecord[]) {
    check(next);
    this.history.push(this.records);
    if (this.history.length > 50) this.history.shift();
    this.records = next;
  }

  undo() { this.records = this.history.pop() ?? this.records; }

  remove(record: MatchRecord) {
    if (this.records.includes(record)) this.commit(this.records.filter(r => r !== record));
  }

  split(item: Item) {
    const id = key(this.require(item));
    const remaining = this.records.filter(r => r.type !== "confirm" || !touches(r, id));
    if (remaining.length !== this.records.length) this.commit(remaining);
  }

  addAlias(item: Item, name: string) {
    const left = this.require(item);
    const alias = name.trim();
    if (!normalize(alias)) throw new Error("Enter a non-empty alias.");
    if (this.records.some(r => r.type === "alias" && touches(r, key(left)) &&
        normalize(r.alias) === normalize(alias))) return;
    this.commit([...this.records, { type: "alias", left, alias }]);
  }

  decide(a: Item, b: Item, type: "confirm" | "reject") {
    const left = this.require(a), right = this.require(b);
    if (left[0] === right[0]) throw new Error("Choose occurrences in different documents.");
    if (this.records.some(r => r.type !== "alias" && touches(r, key(left)) && touches(r, key(right)))) {
      throw new Error("Remove the existing decision first.");
    }
    this.commit([...this.records, { type, left, right }]);
  }

  /** Query-local grouping only. Representatives are never persisted as IDs. */
  groupKeys() {
    const group = representatives(this.records.filter(r => !this.unresolved(r)));
    return (item: Item) => group(ref(item));
  }

  members(item: Item) {
    const left = this.require(item);
    const group = representatives(this.records.filter(r => !this.unresolved(r)));
    return this.workspace.entities.all().filter(other => group(left) === group(ref(other)));
  }

  /** Compare only occurrences sharing a term, once per unordered pair. */
  *candidatePairs() {
    const aliases = new Map<Item, string[]>();
    for (const r of this.records) {
      if (r.type !== "alias") continue;
      const item = this.resolve(r.left);
      if (item) aliases.set(item, [...(aliases.get(item) ?? []), r.alias]);
    }
    const buckets = new Map<string, Item[]>();
    for (const item of this.workspace.entities.all()) {
      const terms = [item.elementId, item.label, ...(aliases.get(item) ?? [])];
      const keys = new Set(terms.map(normalize).filter(Boolean));
      if (!normalize(item.elementId)) keys.add(item.elementId);
      const previous = new Set<Item>();
      for (const term of keys) {
        const bucket = buckets.get(term) ?? [];
        for (const other of bucket) previous.add(other);
        bucket.push(item);
        buckets.set(term, bucket);
      }
      if (previous.size) {
        for (const match of this.findCandidates(item, previous)) yield { left: item, ...match };
      }
    }
  }

  candidates(item: Item) {
    return this.findCandidates(item, this.workspace.entities.all());
  }

  private findCandidates(item: Item, pool: Iterable<Item>) {
    const left = this.require(item);
    const group = representatives(this.records.filter(r => !this.unresolved(r)));
    const aliases = new Map<string, string[]>();
    const rejected = new Set<string>();
    for (const r of this.records) {
      if (r.type === "alias") {
        const id = key(r.left);
        const list = aliases.get(id) ?? [];
        list.push(r.alias);
        aliases.set(id, list);
      } else if (r.type === "reject" && touches(r, key(left))) {
        rejected.add(key(r.left));
        rejected.add(key(r.right));
      }
    }
    const terms = (r: Ref) => [r[1], r[3], ...(aliases.get(key(r)) ?? [])].map(normalize);
    const a = terms(left);
    const matches: { item: Item; evidence: string[] }[] = [];
    for (const other of pool) {
      const right = ref(other);
      if (left[0] === right[0] || group(left) === group(right) || rejected.has(key(right))) continue;
      const b = terms(right);
      const evidence = [];
      if (left[1] === right[1]) evidence.push("Same ID");
      else if (a[0] && a[0] === b[0]) evidence.push("Normalized ID");
      if (a[1] && a[1] === b[1]) evidence.push("Normalized label");
      if (a.some((v, i) => v && b.some((w, j) => v === w && (i > 1 || j > 1)))) evidence.push("Alias");
      if (!evidence.length && a.some(v => v && b.includes(v))) evidence.push("ID matches label");
      if (evidence.length) matches.push({ item: other, evidence });
    }
    return matches;
  }
}
