/**
 * Golden-test harness for the corpus (roadmap task 1.5). Every
 * `src/corpus/<type>/**\/*.mmd` file (flat, or nested one level under
 * `unit/`/`complex/`) is a self-authored fixture - see corpus/README.md
 * for provenance - parsed and compared byte-for-byte (modulo the
 * volatile `createdAt` timestamp) against a committed `.golden.json`.
 * A parser change that alters real-world output shows up as a diff
 * here, not as a surprise later.
 *
 * To regenerate golden files after an intentional parser change:
 *   npx tsx src/corpus.test.ts --update
 *
 * Run: npx tsx src/corpus.test.ts
 */
import { version } from "../package.json";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseMermaid } from "./mermaid-parser";
import { parseSequence } from "./sequence-parser";
import { parseState } from "./state-parser";
import { parseClass } from "./class-parser";
import { importGraph, serializeGraph, type ParseResult } from "./core";

const UPDATE = process.argv.includes("--update");
const CORPUS_ROOT = join(dirname(fileURLToPath(import.meta.url)), "corpus");

const PARSERS: Record<string, (source: string) => ParseResult> = {
  flow: parseMermaid,
  sequence: parseSequence,
  state: parseState,
  class: parseClass,
};

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ok - ${name}`);
  } catch (e) {
    console.error(`  FAIL - ${name}`);
    throw e;
  }
}

/**
 * Golden JSON pins output modulo the one genuinely volatile field.
 * Round-trips through JSON so `undefined`-valued keys (e.g. an unset
 * `parent`) drop out exactly as they do when the golden file was
 * written - assert.strict distinguishes "key absent" from "key present
 * with value undefined" and JSON.stringify already erases that
 * distinction on the golden side.
 */
function normalize(result: ParseResult): ParseResult {
  const withFixedTimestamp = {
    ...result,
    doc: { ...result.doc, meta: { ...result.doc.meta, createdAt: "1970-01-01T00:00:00.000Z" } },
  };
  return JSON.parse(JSON.stringify(withFixedTimestamp));
}

let totalLines = 0;
let totalWarnedLines = 0;

/**
 * `.mmd` files may sit flat in `corpus/<type>/` (kinds not yet migrated
 * to the two-tier layout) or one level down in `corpus/<type>/unit/`
 * and `corpus/<type>/complex/`. Returns paths relative to `dir`.
 */
function findMmdFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      for (const f of readdirSync(join(dir, entry.name))) {
        if (f.endsWith(".mmd")) files.push(join(entry.name, f));
      }
    } else if (entry.name.endsWith(".mmd")) {
      files.push(entry.name);
    }
  }
  return files.sort();
}

for (const [type, parser] of Object.entries(PARSERS)) {
  const dir = join(CORPUS_ROOT, type);
  const files = findMmdFiles(dir);
  assert.ok(files.length >= 15, `corpus/${type} has only ${files.length} diagrams, expected >= 15`);

  for (const file of files) {
    const source = readFileSync(join(dir, file), "utf8");
    const goldenPath = join(dir, file.replace(/\.mmd$/, ".golden.json"));

    test(`${type}/${file}`, () => {
      let result: ParseResult;
      try {
        result = parser(source);
      } catch (e) {
        throw new Error(`parser crashed on ${type}/${file}: ${(e as Error).message}`);
      }
      assert.ok(result.doc.meta.generator.endsWith("@" + version), file);
      const actual = normalize(result);
      const imported = importGraph(source);
      assert.ok(imported.ok, file);
      assert.deepEqual(normalize({ doc: imported.doc, warnings: imported.warnings }), actual, file);

      const roundTrip = importGraph(serializeGraph(imported.doc));
      assert.ok(roundTrip.ok, file);
      assert.deepEqual(roundTrip.doc, JSON.parse(JSON.stringify(imported.doc)), file);

      if (UPDATE) {
        writeFileSync(goldenPath, JSON.stringify(actual, null, 2) + "\n");
      } else {
        const golden = JSON.parse(readFileSync(goldenPath, "utf8"));
        // Compare the producer name while checking the release number above.
        // Old fixtures retain the version with which they were recorded.
        golden.doc.meta.generator = golden.doc.meta.generator.replace(/@\d+\.\d+\.\d+$/, "@" + version);
        assert.deepEqual(actual, golden, `${type}/${file} no longer matches its golden output`);
      }

      const lineCount = source.split("\n").filter((l) => l.trim()).length;
      totalLines += lineCount;
      totalWarnedLines += result.warnings.length;
    });
  }
}

test("corpus-wide warned-line ratio stays under 5% (roadmap phase 1 exit criterion)", () => {
  const ratio = totalWarnedLines / totalLines;
  assert.ok(
    ratio < 0.05,
    `warned ${totalWarnedLines}/${totalLines} lines (${(ratio * 100).toFixed(1)}%), exceeds the 5% budget`
  );
});

console.log(`\n${passed} tests passed (${totalLines} corpus lines, ${totalWarnedLines} warned, ${((totalWarnedLines / totalLines) * 100).toFixed(1)}%)`);
if (UPDATE) console.log("Golden files updated.");
