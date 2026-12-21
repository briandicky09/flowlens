/** Environment-independent entry point for the viewer and headless consumers. */
export type * from "./graph-model";
export type { ParseResult, ParseWarning } from "./parser-types";
export { createImporter, type GraphImporter, type ImportOptions, type ImportResult, type ImportFailure } from "./importer";
export { importGraph, mermaidImporter, parseSource } from "./parse-source";
export { validateGraph, type GraphIssue } from "./validate-graph";
export { compareGraphs, type ComparisonResult, type ComparisonWarnings, type AmbiguousEdges } from "./graph-diff";
export { alternatives, type Route, walk, shortestPath, type WalkOptions, traceFlow, traverse, pathChanges, witness, type Direction, type PathTree } from "./reachability";
export { igmJsonImporter, serializeGraph } from "./igm-json";
export { dotImporter } from "./dot";
export { indexGraph, GraphIndex, type GraphInput, type Arc } from "./graph-index";
export { degreeRanking, longestDagPath, graphInsights, weakComponents, cycleExamples, cyclicGroups, impactAnalysis, impact } from "./graph-analysis";
export { Workspace, type DocumentSource, type WorkspaceDocument, type WorkspaceEntry, type WorkspaceSnapshot } from "./workspace";
export { EntityIndex, type EntityOccurrence, type OccurrenceKey } from "./entity-index";
export { EntityMatching, type MatchRecord } from "./entity-matching";
export { entityLens, type Evidence, type LifecycleBinding } from "./entity-lens";
export { workspaceSearch, type WorkspaceHit, type SearchFilter } from "./global-search";
export { workspaceInsights } from "./workspace-insights";
export { analyzeSource, compareSources, reviewChanges, type GraphSource } from "./source-analysis";
