/**
 * Frontmatter helper test suite. Run: npx tsx src/frontmatter.test.ts
 */
import { strict as assert } from "node:assert";
import { parseFrontmatter } from "./frontmatter";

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

test("no frontmatter returns null", () => {
  const fm = parseFrontmatter(["flowchart LR", "  A --> B"]);
  assert.equal(fm, null);
});

test("simple title frontmatter is extracted", () => {
  const fm = parseFrontmatter(["---", "title: Node", "---", "flowchart LR"]);
  assert.equal(fm?.title, "Node");
  assert.equal(fm?.endLine, 3);
});

test("multi-line config frontmatter without a title still skips cleanly", () => {
  const fm = parseFrontmatter(["---", "config:", "  htmlLabels: false", "---", "flowchart LR"]);
  assert.equal(fm?.title, undefined);
  assert.equal(fm?.endLine, 4);
});

test("unterminated frontmatter returns null so callers fall back to normal parsing", () => {
  const fm = parseFrontmatter(["---", "title: Node", "flowchart LR"]);
  assert.equal(fm, null);
});

test("a document that doesn't start with --- is never treated as frontmatter", () => {
  const fm = parseFrontmatter(["flowchart LR", "---", "A --> B"]);
  assert.equal(fm, null);
});

/* ------------------------------------------------------------------ */

console.log(`\n${passed} tests passed`);
