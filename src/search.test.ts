/**
 * Search-to-focus matching test suite. Run: npx tsx src/search.test.ts
 * Plain assertions, no framework - keeps the repo dependency-free.
 */
import { strict as assert } from "node:assert";
import { findMatches } from "./search";
import type { GraphNode } from "./graph-model";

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

const node = (id: string, label: string, kind = "process"): GraphNode => ({
  id, label, kind,
});

/* ------------------------------------------------------------------ */

test("case-insensitive substring match", () => {
  const nodes = [node("A", "CreateContractor"), node("B", "Validate")];
  const result = findMatches(nodes, "validate");
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "B");
});

test("matches multiple nodes, preserving input order", () => {
  const nodes = [
    node("A", "Message Bus"),
    node("B", "Billing Service"),
    node("C", "Notification Service"),
  ];
  const result = findMatches(nodes, "service");
  assert.deepEqual(result.map((n) => n.id), ["B", "C"]);
});

test("empty query returns no matches", () => {
  const nodes = [node("A", "CreateContractor")];
  assert.deepEqual(findMatches(nodes, ""), []);
});

test("whitespace-only query returns no matches", () => {
  const nodes = [node("A", "CreateContractor")];
  assert.deepEqual(findMatches(nodes, "   "), []);
});

test("no matches returns empty array", () => {
  const nodes = [node("A", "CreateContractor")];
  assert.deepEqual(findMatches(nodes, "zzz"), []);
});

test("containers are included", () => {
  const nodes = [node("fleet", "Fleet", "container"), node("A", "AssignVehicle")];
  const result = findMatches(nodes, "fleet");
  assert.equal(result.length, 1);
  assert.equal(result[0].id, "fleet");
});

console.log(`\n${passed} tests passed`);
