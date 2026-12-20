/**
 * Shared return shape for every diagram-source parser (mermaid
 * flowchart, sequence, state, class, ...). One definition so parsers
 * don't each invent their own warning/result shape.
 */

import type { GraphDocument } from "./graph-model";

export interface ParseResult {
  doc: GraphDocument;
  /** Non-fatal issues: skipped lines, unknown syntax. Surface these in the UI. */
  warnings: ParseWarning[];
}

export interface ParseWarning {
  line: number;
  message: string;
}
