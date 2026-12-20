/**
 * Intermediate Graph Model (IGM) v1.1
 *
 * The contract between all producers (Mermaid/DOT parsers, future
 * Roslyn analyzer CLI) and all consumers (web viewer, diff engine,
 * future macOS app). Producers know nothing about rendering;
 * consumers know nothing about source syntax.
 *
 * Rules:
 * - Additive changes bump minor version; breaking changes bump major.
 * - Consumers must ignore unknown fields (forward compatibility).
 * - All custom/experimental data goes into `ext` bags, never root fields.
 *
 * Migration from 1.0: 1.0 documents have no `meta.diagramKind`. There is
 * no runtime schema validation in this codebase (GraphDocument is a type,
 * not a parsed/validated shape), so a persisted 1.0 JSON blob loaded back
 * in still works at runtime - it simply lacks a field the 1.1 type says
 * is required. Any code path that deserializes untrusted/stored JSON
 * (workspace import in Phase 2) must treat a missing diagramKind as
 * "flow" rather than assuming the type guarantee holds.
 */

export interface GraphDocument {
  /** Semver of this schema, e.g. "1.1" */
  schemaVersion: string;

  /** Provenance - critical for diffing and the future analyzer */
  meta: {
    /** e.g. "mermaid-flowchart", "dot", "roslyn-analyzer" */
    sourceFormat: string;
    /** Tool + version that produced this doc, e.g. "flowlens-web@0.3.1" */
    generator: string;
    /** ISO 8601 */
    createdAt: string;
    /** Optional user-facing title */
    title?: string;
    /**
     * Identity strategy used for node IDs (see NodeIdentity notes).
     * Diff engine refuses to compare docs with mismatched strategies.
     */
    identityStrategy: "source-id" | "content-hash";
    /**
     * Which diagram grammar produced this document. Open string enum,
     * same tolerance rule as NodeKind/EdgeKind - consumers that don't
     * recognize a value should fall back to "flow" rendering/layout.
     */
    diagramKind: DiagramKind | (string & {});
    /**
     * Set when this document is a state diagram describing the
     * lifecycle of one workspace entity. Unset means unbound - Phase 2
     * entity resolution or a manual binding UI (Phase 3) may fill it
     * in later. Never guess this value in a parser.
     */
    entityBinding?: { entityId: string };
    ext?: ExtBag;
  };

  nodes: GraphNode[];
  edges: GraphEdge[];

  /** Optional hints only - the viewer may override freely */
  layoutHints?: LayoutHints;

  ext?: ExtBag;
}

export interface GraphNode {
  /**
   * Stable identity. THE most important field in the model.
   * - "source-id" strategy: the explicit id from source text
   *   (Mermaid node id, DOT node name, .NET type FQN from analyzer).
   * - "content-hash" strategy: fnv1a(label + parentId), used only
   *   when the source has no explicit ids.
   * Diffing correctness depends entirely on ID stability across
   * document versions.
   */
  id: string;

  /** Display text. May contain newlines; renderer decides wrapping. */
  label: string;

  /**
   * Semantic kind, NOT visual shape. Producers map source shapes
   * to semantics; the viewer maps semantics to visuals via theme.
   * Open string enum - consumers must tolerate unknown kinds and
   * fall back to "node".
   */
  kind: NodeKind | (string & {});

  /**
   * Compound structure: id of the containing node (subgraph/cluster/
   * namespace). Undefined = top level. Maps 1:1 to Cytoscape's
   * compound-node `parent`. Containers are themselves nodes with
   * kind "container".
   */
  parent?: string;

  /** Where this node came from - powers "hover -> show source line" */
  sourceRef?: SourceRef;

  /** Optional producer-supplied tags for filtering (e.g. "external", "db") */
  tags?: string[];

  ext?: ExtBag;
}

export interface GraphEdge {
  /**
   * Stable identity: `${sourceId}->${targetId}#${ordinal}` where
   * ordinal disambiguates parallel edges (0-based, in source order).
   * Never hash the label into the id - edge label changes should
   * diff as "modified", not "removed + added".
   */
  id: string;

  source: string; // GraphNode.id
  target: string; // GraphNode.id

  label?: string;

  /** Open string enum, same tolerance rule as NodeKind */
  kind: EdgeKind | (string & {});

  /** false only for genuinely undirected edges (rare in flowcharts) */
  directed: boolean;

  sourceRef?: SourceRef;
  tags?: string[];
  ext?: ExtBag;
}

/** Which diagram grammar produced a GraphDocument. Open enum - see meta.diagramKind. */
export type DiagramKind = "flow" | "sequence" | "state" | "class";

/** Semantic node kinds - v1 set. Extend additively. */
export type NodeKind =
  | "node"          // default/unknown
  | "container"     // subgraph, cluster, namespace
  | "decision"      // mermaid rhombus
  | "start"
  | "end"
  | "process"
  | "datastore"     // mermaid cylinder, analyzer: DbContext
  | "external"      // out-of-boundary system
  | "actor"         // sequence: human/external actor
  | "participant"   // sequence: system/service participant
  | "state"         // state diagram: a state
  | "class"         // class diagram: a class
  | "interface";    // class diagram: an interface

/** Semantic edge kinds - v1 set. */
export type EdgeKind =
  | "flow"          // default
  | "dependency"    // analyzer: project/type reference
  | "dataflow"
  | "async"         // dotted in mermaid, message bus in analyzer
  | "message"       // sequence: a call/message between participants
  | "return"        // sequence: dashed return message
  | "transition"    // state: transition between states
  | "inheritance"   // class: child -> parent. Direction is fixed: this
                    // edge's `source` is always the subtype, `target`
                    // the supertype, regardless of source-syntax arrow
                    // direction. Document this wherever it gets asked.
  | "composition"   // class: whole/part, part cannot outlive whole
  | "aggregation"   // class: whole/part, part can outlive whole
  | "association";  // class: generic relationship

export interface SourceRef {
  /** For web paste: "inline". For CLI: relative file path. */
  file: string;
  /** 1-based, inclusive */
  startLine: number;
  endLine?: number;
}

export interface LayoutHints {
  /** From mermaid `flowchart TB` etc. */
  direction?: "TB" | "BT" | "LR" | "RL";
  /** Producer's preferred algorithm; viewer may ignore */
  preferredLayout?: "layered" | "organic" | "orthogonal";
}

/**
 * Extension bag. Keys must be namespaced: "mermaid.style",
 * "roslyn.assembly", "viewer.pinnedPosition". Values must be
 * JSON-serializable. The diff engine ignores ext by default.
 *
 * Reserved keys (shared vocabulary - do not let a parser invent its
 * own variant of these):
 * - "seq.order" (number, on GraphEdge): message ordering within a
 *   sequence diagram. Not a root field because ordering is only
 *   meaningful for sequence docs. The diff engine must ignore this key
 *   by default (see DiffEntry) or every reorder diffs as "modified".
 * - "seq.fragment" (string, on GraphEdge): the enclosing alt/opt/loop/
 *   par block context, e.g. "loop: retry". Fragments are control flow,
 *   not structure - never represent them as compound nodes/containers.
 * - "class.members" (string[], on GraphNode): class/interface member
 *   list. Never put members in `label` - labels stay short for
 *   rendering; the Entity Lens (Phase 3) surfaces members instead.
 */
export type ExtBag = Record<string, unknown>;

/* ------------------------------------------------------------------ */
/* Diff model - output of comparing two GraphDocuments                  */
/* ------------------------------------------------------------------ */

export interface GraphDiff {
  schemaVersion: string;
  /** Both inputs echoed for traceability */
  leftMeta: GraphDocument["meta"];
  rightMeta: GraphDocument["meta"];

  nodes: DiffEntry<GraphNode>[];
  edges: DiffEntry<GraphEdge>[];
}

export interface DiffEntry<T> {
  /** Unique within the result collection. Use left.id and right.id for original IDs. */
  id: string;
  status: "added" | "removed" | "modified" | "unchanged";
  /** Present unless status is "added" */
  left?: T;
  /** Present unless status is "removed" */
  right?: T;
  /** For "modified": which fields differ, e.g. ["label", "parent"] */
  changedFields?: (keyof T & string)[];
}

/**
 * Diff engine contract: comparisons
 * must ignore ext["seq.order"] by default when deciding "modified"
 * status, and must not compare ext keys at all unless a rule
 * explicitly opts in. Otherwise every sequence diagram reorder - which
 * is extremely common and not meaningful structurally - diffs every
 * edge as "modified".
 */
