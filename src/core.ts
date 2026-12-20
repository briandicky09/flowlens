/** Environment-independent entry point for the viewer and headless consumers. */
export type * from "./graph-model";
export type { ParseResult, ParseWarning } from "./parser-types";
export { parseSource } from "./parse-source";
export { validateGraph, type GraphIssue } from "./validate-graph";
export { compareGraphs, type ComparisonResult, type ComparisonWarnings, type AmbiguousEdges } from "./graph-diff";
export { traceFlow, traverse, pathChanges, witness, type Direction, type PathTree } from "./reachability";
