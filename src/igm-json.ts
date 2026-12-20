import Ajv from "ajv";
import addFormats from "ajv-formats";
import schema from "../schemas/igm-1.1.schema.json";
import type { GraphDocument } from "./graph-model";
import type { GraphImporter, ImportFailure } from "./importer";
import { validateGraph } from "./validate-graph";

// Compile only the bundled schema. Input schema URLs are never dereferenced.
const ajv = new Ajv({ strict: true, ownProperties: true });
addFormats(ajv, ["date-time"]);
const valid = ajv.compile<GraphDocument>(schema);

function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function failure(message: string): ImportFailure {
  return { ok: false, code: "invalid-input", warnings: [], message };
}

function schemaError(): string {
  const error = valid.errors?.[0];
  return `Invalid IGM at ${error?.instancePath || "/"}: ${error?.message ?? "invalid value"}`;
}

export const igmJsonImporter: GraphImporter = {
  id: "igm-json",
  detect: text => /^\s*[{\[]/.test(text),
  parse(text) {
    let value: unknown;
    try {
      value = JSON.parse(text.trim());
    } catch {
      return failure("Invalid JSON. Check quotes, commas and closing brackets.");
    }
    if (object(value)) {
      const version = value.schemaVersion;
      if (typeof version === "string" && !version.startsWith("1.")) {
        return failure("Unsupported IGM schemaVersion. Export a version 1.x document.");
      }
      if (version === "1.0" && object(value.meta) && !("diagramKind" in value.meta)) {
        value.meta.diagramKind = "flow";
      }
    }
    if (!valid(value)) return failure(schemaError());
    return { doc: value, warnings: [] };
  },
};

/** Serialize the original graph, without viewer-only elements or comparison state. */
export function serializeGraph(doc: GraphDocument): string {
  if (!valid(doc)) throw new Error(schemaError());
  const [issue] = validateGraph(doc);
  if (issue) throw new Error(`Invalid graph: ${issue.code} (${issue.id})`);
  return JSON.stringify(doc, null, 2) + "\n";
}
