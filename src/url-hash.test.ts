/**
 * URL-hash encode/decode test suite. Run: npx tsx src/url-hash.test.ts
 * Plain assertions, no framework - keeps the repo dependency-free.
 */
import { strict as assert } from "node:assert";
import { encodeSource, decodeSource } from "./url-hash";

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

test("round-trips plain source", () => {
  const source = "flowchart LR\n  A --> B";
  assert.equal(decodeSource(encodeSource(source)), source);
});

test("round-trips unicode and multi-line labels", () => {
  const source = `flowchart TB\n  A[café → 日本] --> B[end]`;
  assert.equal(decodeSource(encodeSource(source)), source);
});

test("empty hash decodes to null", () => {
  assert.equal(decodeSource(""), null);
});

test("garbage hash decodes to null instead of throwing", () => {
  assert.equal(decodeSource("not-a-real-hash-###"), null);
});

test("invalid suffixes and blank payloads are rejected", () => {
  assert.equal(decodeSource(encodeSource("graph LR") + "junk"), null);
  assert.equal(decodeSource(encodeSource("  ")), null);
});

test("encoded hash is URL-safe (no #, %, or whitespace)", () => {
  const encoded = encodeSource("flowchart LR\n  A[weird \"label\"] --> B");
  assert.ok(!/[#%\s]/.test(encoded), `unsafe characters in: ${encoded}`);
});

/* ------------------------------------------------------------------ */

console.log(`\n${passed} tests passed`);
