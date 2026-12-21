// Run npm run build first. Install Chromium with npx playwright install chromium
// or set PLAYWRIGHT_CHANNEL=chrome to use an installed Google Chrome.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { readFile } from "node:fs/promises";
import LZString from "lz-string";

const { version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const artifact = new URL("../dist/index.html", import.meta.url);
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const context = await browser.newContext({ offline: true, reducedMotion: "reduce" });
  const page = await context.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  const requests = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("request", r => {
    if (!r.url().startsWith("file:") && !r.url().startsWith("data:")) requests.push(r.url());
  });
  const source = "flowchart LR\n  A[Checkout] --> B[Orders]\n  B --> C[Queue]";
  const input = page.locator("#src");
  await page.goto(artifact.href);
  assert.ok((await page.title()).startsWith("FlowLens v" + version + " "));
  assert.equal(await page.textContent(".wordmark small"), "v" + version);
  const demo = await readFile(new URL("../examples/checkout.mmd", import.meta.url), "utf8");
  assert.equal(await input.inputValue(), demo.trimEnd());
  await page.getByText("5 nodes / 4 edges", { exact: true }).waitFor();
  await page.click("#finder summary");
  await page.fill("#route-from", "Checkout");
  await page.fill("#route-to", "Order store");
  assert.equal(await page.textContent("#route-text"), "Checkout → Orders → Order store [DB]");
  assert.equal(await page.textContent("#route-choice"), "Shortest · 2 hops");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    configurable: true, value: { writeText: async () => { throw Error("denied"); } }
  }));
  await page.click("#copy-route");
  await page.locator("#copy-status").getByText(/selected path/).waitFor();
  await page.evaluate(() => Reflect.deleteProperty(navigator, "clipboard"));
  await page.click("#swap-route");
  assert.match(await page.textContent("#route-status"), /No path/);
  await page.fill("#route-to", "DB");
  assert.match(await page.textContent("#route-choice"), /0 hops/);
  await page.click("#reset-route");
  assert.equal(await page.inputValue("#route-from"), "");
  await input.fill("flowchart LR\nA --> B\nB --> C\nA --> C");
  await page.locator("#finder").waitFor();
  await page.fill("#route-from", "A");
  await page.fill("#route-to", "C");
  await page.selectOption("#route-choice", "1");
  assert.equal(await page.textContent("#route-text"), "A → B → C");
  await input.fill(demo.trimEnd());
  await page.locator("#finder").waitFor();
  assert.equal(await page.inputValue("#route-to"), "");
  assert.ok(await page.isHidden("#route-results"));
  await page.click("#finder summary");
  const parity = await readFile(new URL("../examples/parity/orders.mmd", import.meta.url), "utf8");
  await input.fill(parity);
  await page.click("#focus summary");
  await page.click('[data-mode="down"]');
  await page.selectOption("#focus-node", "Checkout");
  const focusStatus = page.locator("#focus [role=status]");
  assert.equal(await focusStatus.textContent(), "2 of 6 nodes · 1 edge");
  await page.fill("#depth", "2");
  await page.press("#depth", "Tab");
  assert.equal(await focusStatus.textContent(), "4 of 6 nodes · 4 edges");
  await page.fill("#search", "Archive");
  await page.locator("#status-search").getByText("no matches").waitFor();
  await page.uncheck("#edge-kinds input");
  assert.match(await focusStatus.textContent(), /1 of 6 nodes · 0 edges/);
  await page.check("#edge-kinds input");
  await page.click('[data-mode="up"]');
  assert.match(await focusStatus.textContent(), /1 of 6 nodes/);
  await page.click('[data-mode="both"]');
  await page.fill("#depth", "0");
  await page.press("#depth", "Tab");
  assert.match(await focusStatus.textContent(), /1 of 6 nodes/);
  await page.click("#reset-focus");
  assert.match(await page.textContent("#status-search"), /1 of 1/);
  assert.equal(await input.inputValue(), parity);
  await page.press("#search", "Escape");
  await input.fill(demo.trimEnd());
  await page.locator("#finder").waitFor();
  const html = await readFile(artifact, "utf8");
  for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.txt"]) {
    assert.ok(html.includes(await readFile(new URL("../" + file, import.meta.url), "utf8")), file);
  }
  const jsonDownload = page.waitForEvent("download");
  await page.click("#export-json");
  const jsonFile = await jsonDownload;
  assert.match(jsonFile.suggestedFilename(), /[.]json$/);
  const json = await readFile(await jsonFile.path(), "utf8");
  const graph = JSON.parse(json);
  assert.equal(graph.meta.generator, "flowlens-mermaid-parser@" + version);
  assert.equal(graph.nodes.length, 5);
  assert.equal(graph.edges.length, 4);
  assert.equal(graph.meta.diagramKind, "flow");
  const picker = page.locator("#source-file");
  await picker.setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await page.locator("#file-error").waitFor();
  assert.equal(await input.inputValue(), demo.trimEnd());
  await picker.setInputFiles(fileURLToPath(new URL("../examples/orders.dot", import.meta.url)));
  await page.getByText("4 nodes / 3 edges", { exact: true }).waitFor();
  const dotDownload = page.waitForEvent("download");
  await page.click("#export-json");
  const dotGraph = JSON.parse(await readFile(await (await dotDownload).path(), "utf8"));
  assert.equal(dotGraph.meta.sourceFormat, "dot");
  assert.equal(dotGraph.meta.generator, "flowlens-dot@" + version);
  assert.equal(dotGraph.edges[0].sourceRef.file, "orders.dot");
  assert.equal(dotGraph.edges[2].label, "notify");
  await input.fill("digraph { A:p -> B; C -> D }");
  await page.click("#warn-chip");
  await page.locator("#warnings-panel").filter({ hasText: /port/ }).waitFor();
  assert.ok(await page.isDisabled("#export-json"));
  await picker.setInputFiles({ name: "graph.json", mimeType: "application/json", buffer: Buffer.from(json) });
  await page.waitForFunction(() => document.querySelector("#src").value.startsWith("{"));
  await page.locator("#export-json:enabled").waitFor();
  assert.equal(await input.inputValue(), json);
  await page.click("#compare");
  assert.equal(await page.isVisible("#export-json"), false);
  await page.fill("#after", demo.replace("flowchart LR", "flowchart TB"));
  await page.waitForFunction(() => document.querySelector("#dir-chip").textContent === "TB");
  await page.locator("#changes").getByText(/No structural changes/).waitFor();
  await page.click("#compare");
  await input.fill(JSON.stringify({ ...graph, schemaVersion: "2.0" }));
  await page.locator("#empty-state").filter({ hasText: /Unsupported IGM/ }).waitFor();
  assert.ok(await page.isDisabled("#export-json"));
  await input.fill(demo.trimEnd());
  await page.locator("#export-json:enabled").waitFor();
  await page.click("#compare");
  assert.equal(await page.isVisible("#share"), false);
  const after = page.locator("#after");
  await after.fill(demo + "Queue --> Billing");
  await page.locator("#changes").getByText(/Queue → Billing/).waitFor();
  await page.selectOption("#path-node", "Checkout");
  const paths = page.locator("#paths");
  await paths.getByText(/Checkout → Orders → Queue → Billing/).waitFor();
  await after.fill(demo + "Queue --> Billing[Payment service]");
  await page.locator("#changes").getByText(/Payment service/).waitFor();
  assert.equal(await page.inputValue("#path-node"), "Checkout");
  assert.match(await paths.innerText(), /Queue → Billing/);
  await page.click('[data-mode="up"]');
  assert.doesNotMatch(await paths.innerText(), /Billing/);
  await page.click('[data-mode="both"]');
  await after.fill(demo + "???");
  await page.locator("#issues button").first().click();
  assert.equal(await after.evaluate(el => el.value.substring(el.selectionStart, el.selectionEnd)), "???");
  await after.fill("digraph { Checkout -> Orders -> Queue -> Billing }");
  await paths.getByText(/Checkout → Orders → Queue → Billing/).waitFor();
  await after.fill("%% comment\nerDiagram");
  await page.getByText(/Comparison stopped/).waitFor();
  await page.locator("#issues button").getByText(/After · line 2/).click();
  assert.equal(await after.evaluate(el => el.value.substring(el.selectionStart, el.selectionEnd)), "erDiagram");
  assert.equal(await paths.innerText(), "");
  await after.fill("sequenceDiagram\nA->>B: hello");
  await page.getByText(/requires two compatible flowcharts/).waitFor();
  await input.fill("flowchart LR\nA --> B");
  await after.fill("flowchart LR\nA\nB --> C");
  await page.locator("#changes").getByText(/B → C/).waitFor();
  await page.selectOption("#path-node", "A");
  assert.match(await paths.innerText(), /Lost.*A → B/);
  assert.doesNotMatch(await paths.innerText(), /→ C/);
  await page.click("#compare");
  assert.equal(page.url(), artifact.href);
  await input.fill("gantt");
  await page.locator("#empty-state").filter({ hasText: /Unsupported Mermaid diagram/ }).waitFor();
  assert.equal(await page.textContent("#status-counts"), "");
  // Exercise the three non-flow renderers before returning to the flow trace.
  for (const [text, name, count] of [
    ["sequenceDiagram\nClient->>Server: request\nServer->>Server: check", "Server", "2 nodes / 2 edges"],
    ["stateDiagram-v2\nIdle --> Ready\nReady --> Done", "Ready", "3 nodes / 2 edges"],
    ["classDiagram\nParent <|-- Child", "Child", "2 nodes / 1 edges"],
  ]) {
    await input.fill(text);
    await page.getByText(count, { exact: true }).waitFor();
    await page.fill("#search", name);
    await page.getByText("1 of 1 matches", { exact: true }).waitFor();
    await page.locator("#cy").click();
    await page.locator("#status-trace").filter({ hasText: name }).waitFor();
    await page.press("#search", "Escape");
  }
  await input.fill(source);
  await page.getByText("3 nodes / 2 edges", { exact: true }).waitFor();
  assert.equal(page.url(), artifact.href);
  await page.fill("#search", "Orders");
  await page.getByText("1 of 1 matches", { exact: true }).waitFor();
  await page.locator("#cy").click();
  await page.locator("#status-trace").filter({ hasText: "Orders" }).waitFor();
  await page.locator("#cy").click({ position: { x: 5, y: 5 } });
  assert.equal(await page.textContent("#status-trace"), "");
  await page.press("#search", "Escape");
  const download = page.waitForEvent("download");
  await page.click("#export-png");
  const png = await readFile(await (await download).path());
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");

  await page.click("#share");
  const fragment = "#" + LZString.compressToEncodedURIComponent(source);
  assert.equal(await page.inputValue("#share-link"), fragment);
  assert.equal(page.url(), artifact.href);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await page.click("#copy-link");
  await page.getByText(/Clipboard unavailable/).waitFor();
  await page.keyboard.press("Escape");
  await page.goto("about:blank");
  await page.goto(artifact.href + fragment);
  assert.equal(await input.inputValue(), source);
  assert.equal(page.url(), artifact.href);
  await page.goto("about:blank");
  await page.goto(artifact.href + "#invalid!");
  await page.locator("#link-error").waitFor();
  assert.equal(await input.inputValue(), "");
  assert.equal(page.url(), artifact.href);
  assert.deepEqual(requests, []);

  // Serve the exact same build from memory, with no external network access.
  const url = "https://flowlens.test/view/";
  await page.route(url + "**", route => route.fulfill({ path: fileURLToPath(artifact) }));
  await page.goto(url + "?private=1");
  await input.fill(source);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", {
    value: { writeText: async text => { window.copied = text; } },
  }));
  await page.click("#share");
  assert.equal(await page.evaluate(() => window.copied), undefined);
  await page.click("#copy-link");
  assert.equal(await page.evaluate(() => window.copied), url + fragment);
  await page.goto("about:blank");
  await page.goto(url + fragment);
  assert.equal(await input.inputValue(), source);
  assert.equal(page.url(), url);
  assert.deepEqual(errors, []);
  console.log("Offline exploration, DOT, IGM JSON, mixed comparison, PNG and sharing passed");
} finally {
  await browser.close();
}
