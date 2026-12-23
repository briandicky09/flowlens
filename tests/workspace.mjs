import { strict as assert } from "node:assert";
import { chromium } from "playwright";
import LZString from "lz-string";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce" });
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.stack ?? e.message));
  await page.goto(new URL("../dist/index.html", import.meta.url).href);
  const src = page.locator("#src");
  const tab = id => page.locator('#tabs [data-id="doc-' + id + '"] button:first-child');
  const close = id => page.locator('#tabs [data-id="doc-' + id + '"] button:last-child').click();
  const first = "flowchart LR\nA --> B";
  const second = "digraph { A -> C }";
  await page.evaluate(([a, b]) => {
    const dataTransfer = new DataTransfer();
    for (const text of [a, b, "erDiagram"]) dataTransfer.items.add(new File([text], "orders.txt"));
    document.dispatchEvent(new DragEvent("drop", { dataTransfer }));
  }, [first, second]);
  await tab(4).waitFor();
  assert.equal(await src.inputValue(), first);
  assert.notEqual(await tab(2).textContent(), await tab(3).textContent());
  const changed = first + "\nB --> C";
  await src.fill(changed);
  await tab(3).click();
  assert.equal(await src.inputValue(), second);
  await tab(4).click();
  await page.locator("#empty-state").filter({ hasText: "Unsupported Mermaid" }).waitFor();
  await tab(2).click();
  assert.equal(await src.inputValue(), changed);
  assert.equal(await page.textContent("#status-counts"), "3 nodes / 2 edges");
  await page.fill("#search", "B");
  await page.getByText("1 of 1 matches", { exact: true }).waitFor();
  await page.locator("#cy").click();
  await page.locator("#status-trace").filter({ hasText: "B" }).waitFor();
  await page.mouse.move(4, 4);
  const canvas = page.locator("#cy");
  const box = await canvas.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 20, y + 35, { steps: 6 });
  await page.mouse.up();
  await page.mouse.move(box.x + 12, box.y + 10);
  await page.mouse.down();
  await page.mouse.move(box.x + 50, box.y + 24, { steps: 6 });
  await page.mouse.up();
  await page.mouse.move(4, 4);
  const before = await canvas.screenshot();
  await tab(3).click();
  assert.equal(await page.inputValue("#search"), "");
  assert.equal(await page.textContent("#status-trace"), "");
  await tab(2).click();
  assert.equal(await page.inputValue("#search"), "B");
  assert.match(await page.textContent("#status-trace"), /B/);
  assert.ok(before.equals(await canvas.screenshot()), "Camera and dragged positions must round-trip");
  await page.click("#compare");
  await page.selectOption("#copy-from", "doc-3");
  assert.equal(await page.inputValue("#after"), second);
  await tab(3).click();
  assert.equal(await page.getAttribute("#compare", "aria-pressed"), "false");
  await page.click("#compare");
  await page.fill("#after", "digraph { private -> draft }");
  await tab(2).click();
  await page.click("#compare");
  assert.equal(await page.inputValue("#after"), second);
  await page.click("#compare");
  await page.click("#share");
  assert.equal(LZString.decompressFromEncodedURIComponent((await page.inputValue("#share-link")).slice(1)), changed);
  await page.keyboard.press("Escape");
  // Replace graphs before Cytoscape gets a frame to resolve pending styles.
  await page.evaluate(() => {
    for (const id of [1, 3, 1, 4, 2]) {
      document.querySelector('#tabs [data-id="doc-' + id + '"] button').click();
      if (id === 1) {
        document.querySelector("#compare").click();
        const select = document.querySelector("#path-node");
        select.value = "Checkout";
        select.dispatchEvent(new Event("change"));
      }
    }
  });
  assert.equal(await src.inputValue(), changed);
  await close(2);
  await page.click("#show-files");
  const row = page.locator("#documents > div").filter({ hasText: "doc-2" });
  await row.locator("button").first().click();
  assert.equal(await src.inputValue(), changed);
  await page.click("#show-files");
  page.once("dialog", d => d.accept("renamed.mmd"));
  await row.getByText("Rename").click();
  assert.equal(await tab(2).textContent(), "renamed.mmd");
  await page.click("#show-files");
  const remove = page.locator("#documents > div").filter({ hasText: "renamed.mmd" }).getByText("Delete");
  page.once("dialog", d => d.dismiss());
  await remove.click();
  assert.equal(await tab(2).count(), 1);
  page.once("dialog", d => d.accept());
  await remove.click();
  assert.equal(await tab(2).count(), 0);
  await close(4);
  await close(3);
  await close(1);
  assert.ok(await src.isDisabled());
  page.once("dialog", d => d.accept("new.mmd"));
  await page.click("#files .new-document");
  assert.equal(await src.inputValue(), "");
  await page.setViewportSize({ width: 360, height: 740 });
  await page.locator("#source-file").setInputFiles(["alpha", "beta"].map(name =>
    ({ name: name + ".mmd", mimeType: "text/plain", buffer: Buffer.from(first) })));
  await tab(7).waitFor();
  assert.equal(await page.textContent("#file-count"), "6");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log("Workspace tabs, drop, recovery, viewport, selection, compare and sharing passed");
} finally { await browser.close(); }
