import type { ParseResult, ParseWarning } from "./parser-types";
import { validateGraph, type GraphIssue } from "./validate-graph";

export interface ImportOptions {
  format?: string;
  fileName?: string;
}

export interface ImportFailure {
  ok: false;
  code: "unknown-format" | "ambiguous-format" | "unsupported-input" | "invalid-graph" | "invalid-input";
  message: string;
  line?: number;
  warnings: ParseWarning[];
  issues?: GraphIssue[];
}

export type ImportResult = ImportFailure | (ParseResult & { ok: true; format: string });

export interface GraphImporter {
  readonly id: string;
  detect(text: string): boolean;
  parse(text: string, fileName: string): ParseResult | ImportFailure;
}

/** Construct an isolated registry. Detection ties never depend on registration order. */
export function createImporter(formats: readonly GraphImporter[], fallback?: string) {
  const registry = new Map<string, GraphImporter>();
  for (const format of formats) {
    if (!/^[a-z][a-z0-9-]*$/.test(format.id) || registry.has(format.id)) {
      throw new Error(`Invalid or duplicate format ID: ${format.id}`);
    }
    registry.set(format.id, format);
  }
  if (fallback !== undefined && !registry.has(fallback)) throw new Error(`Unknown fallback: ${fallback}`);

  return function importGraph(text: string, options: ImportOptions = {}): ImportResult {
    let id = options.format;
    if (id === undefined) {
      const matches = [...registry.values()].filter(f => f.detect(text));
      if (matches.length > 1) {
        const ids = matches.map(f => f.id).sort().join(", ");
        return { ok: false, code: "ambiguous-format", message: `Specify a format: ${ids}`, warnings: [] };
      }
      id = matches[0]?.id ?? fallback;
    }
    const parser = registry.get(id ?? "");
    if (!parser) {
      return { ok: false, code: "unknown-format", message: id === undefined
        ? "Cannot detect the input format." : `Unknown format: ${id}`, warnings: [] };
    }
    const parsed = parser.parse(text, options.fileName ?? "inline");
    if ("ok" in parsed) return parsed;
    const issues = validateGraph(parsed.doc);
    if (issues.length) {
      const first = issues[0];
      return {
        ok: false, code: "invalid-graph", warnings: parsed.warnings, issues,
        message: `Invalid graph: ${first.code} (${first.id})`,
      };
    }
    return { ...parsed, ok: true, format: parser.id };
  };
}
