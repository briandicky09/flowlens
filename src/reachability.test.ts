import { strict as assert } from "node:assert";
import { parseSource } from "./parse-source";
import { pathChanges, traverse, witness } from "./reachability";

function flow(body: string) {
  const { doc, warnings } = parseSource("flowchart LR\n" + body);
  assert.deepEqual(warnings, []);
  return doc;
}
const checkout = flow("Checkout --> Orders --> Queue");
const billing = flow("Checkout --> Orders --> Queue --> Billing");
const added = pathChanges(checkout, billing, "Checkout", "down");
assert.deepEqual(added.changes.map(c => c.status), ["new"]);
assert.deepEqual(witness(added.right!, "Billing", "down"), ["Checkout", "Orders", "Queue", "Billing"]);
assert.equal(pathChanges(billing, checkout, "Checkout", "down").changes[0].status, "lost");
const upstream = pathChanges(checkout, billing, "Billing", "up");
assert.equal(upstream.left, null);
assert.deepEqual(upstream.changes.map(c => c.status), ["after", "after", "after"]);
assert.deepEqual(witness(upstream.right!, "Checkout", "up"), ["Checkout", "Orders", "Queue", "Billing"]);
assert.equal(pathChanges(billing, checkout, "Billing", "up").changes[0].status, "before");

const diamond = flow("A --> C --> D\nA --> B --> D");
const alternative = flow("A --> C --> D\nA --> B");
assert.deepEqual(pathChanges(diamond, alternative, "A", "down").changes, []);
assert.deepEqual(witness(traverse(diamond, "A", "down")!, "D", "down"), ["A", "B", "D"]);
assert.deepEqual(witness(traverse(flow("A --> B --> D\nA --> D"), "A", "down")!, "D", "down"), ["A", "D"]);
const split = pathChanges(flow("A --> B"), flow("A\nB --> C"), "A", "down");
assert.deepEqual(split.changes.map(c => c.destination), ["B"]);
assert.deepEqual([...traverse(flow("A --> A\nA --> B --> A"), "A", "down")!.keys()], ["B"]);
assert.deepEqual([...traverse(flow("A --- B"), "B", "down")!.keys()], ["A"]);
assert.equal(traverse(flow("subgraph S\nA --> B\nend"), "S", "up"), null);
assert.deepEqual(pathChanges(flow("A -->|x| B\nA -->|y| B"), flow("A -->|y| B\nA -->|x| B"), "A", "down").changes, []);
console.log("  ok - independent traversal, cycles, alternative routes and shortest witnesses");
