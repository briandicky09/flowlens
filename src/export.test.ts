/**
 * PNG export test suite. Run: npx tsx src/export.test.ts
 * Plain assertions, no framework - keeps the repo dependency-free.
 * Only timestampedFilename is unit-tested here; exportPng/downloadDataUrl
 * touch the DOM and Cytoscape's canvas export and are verified manually
 * (see docs/superpowers/specs/2026-07-11-png-export-design.md, Testing).
 */
import { strict as assert } from "node:assert";
import { timestampedFilename } from "./export";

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

/* ------------------------------------------------------------------ */

test("formats as flowlens-YYYY-MM-DD-HHMMSS.<ext>", () => {
  const fixed = new Date(2026, 6, 11, 14, 30, 22); // 2026-07-11 14:30:22 (month is 0-indexed)
  const result = timestampedFilename("png", fixed);
  assert.equal(result, "flowlens-2026-07-11-143022.png");
});

test("zero-pads single-digit month, day, and time components", () => {
  const fixed = new Date(2026, 0, 5, 3, 4, 5); // 2026-01-05 03:04:05
  const result = timestampedFilename("png", fixed);
  assert.equal(result, "flowlens-2026-01-05-030405.png");
});

test("defaults to the current date when none is passed", () => {
  const now = new Date();
  const expected = `flowlens-${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(now.getMinutes()).padStart(2, "0")}${String(now.getSeconds()).padStart(2, "0")}.svg`;
  const result = timestampedFilename("svg");
  assert.equal(result, expected);
});

/* ------------------------------------------------------------------ */

console.log(`\n${passed} passed`);
