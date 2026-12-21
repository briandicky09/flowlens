import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce" });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("../dist/index.html", import.meta.url).href);
  const project = JSON.parse(await readFile(new URL("./fixtures/workspace-1.2.flowlens.json", import.meta.url), "utf8"));
  page.once("dialog", d => d.accept());
  await page.locator("#source-file").setInputFiles({ name: "search.flowlens.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)) });
  await page.locator('#tabs [data-id="doc-6"]').waitFor();
  const src = page.locator("#src");
  const input = page.locator("#global-search input");
  const rows = page.locator("#global-results [role=option]");
  const tab = id => page.locator('#tabs [data-id="doc-' + id + '"] button');
  await tab(1).last().click();
  await tab(6).first().click();
  const draft = "erDiagram\nunfinished";
  await src.fill(draft);
  await src.press("Control+k");
  await input.fill("nothing matches this");
  assert.equal(await rows.count(), 0);
  await input.press("Escape");
  await page.waitForFunction(() => document.activeElement.id === "src");
  await src.press("Meta+k");
  await input.fill("orders api");
  assert.equal(await rows.count(), 2);
  assert.match(await rows.first().innerText(), /architecture.mmd/);
  assert.match(await rows.last().innerText(), /legacy.mmd/);
  await input.press("Enter");
  assert.equal(await src.inputValue(), project.documents[0].source);
  assert.match(await src.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), /OrderService/);
  await page.setViewportSize({ width: 360, height: 740 });
  await src.press("Control+k");
  await input.fill("OrderService");
  await page.selectOption("#search-type", "entity");
  await page.selectOption("#search-file", "doc-5");
  assert.equal(await rows.count(), 1);
  await page.selectOption("#search-file", "");
  await input.press("ArrowDown");
  await input.press("Enter");
  assert.equal(await src.inputValue(), project.documents[4].source);
  await src.press("Control+k");
  await input.fill("lifecycle.mmd");
  await input.press("Enter");
  assert.equal(await src.inputValue(), draft);
  assert.deepEqual(errors, []);
  console.log("Global search browser checks passed");
} finally {
  await browser.close();
}
