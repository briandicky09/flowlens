import { strict as assert } from "node:assert";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import LZString from "lz-string";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const context = await browser.newContext({ offline: true });
  context.setDefaultTimeout(4500);
  const url = new URL("../dist/index.html", import.meta.url).href;
  const errors = [];
  context.on("page", p => p.on("pageerror", e => errors.push(e.message)));
  const page = await context.newPage();
  const note = page.locator("#local-note");
  const saved = () => note.filter({ hasText: "Saved locally" }).waitFor();
  const reload = async () => {
    await page.reload();
    await note.filter({ hasText: "Restored local workspace" }).waitFor();
  };
  const src = page.locator("#src");
  const files = () => page.click("#show-files");
  async function backup() {
    await files();
    const download = page.waitForEvent("download");
    await page.click("#export-workspace");
    const file = await download;
    assert.match(file.suggestedFilename(), /\.flowlens\.json$/);
    await page.keyboard.press("Escape");
    return JSON.parse(await readFile(await file.path(), "utf8"));
  }
  const data = JSON.parse(await readFile(new URL("./fixtures/workspace-1.0.flowlens.json", import.meta.url), "utf8"));
  const upload = async value => {
    await files();
    await page.locator("#project-file").setInputFiles({
      name: "orders.flowlens.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(value)),
    });
  };
  await page.goto(url);
  await page.locator("#local-note").filter({ hasText: "Autosave on" }).waitFor();
  await src.fill("flowchart LR\nPrivate --> Draft");
  await saved();
  await upload({ ...data, nextDocumentNumber: 4 });
  await page.locator("#file-error").filter({ hasText: "import failed" }).waitFor();
  assert.match(await src.inputValue(), /Private/);
  const cancelled = page.waitForEvent("dialog").then(d => d.dismiss());
  await upload(data);
  await cancelled;
  await page.locator("#files").waitFor({ state: "hidden" });
  assert.match(await src.inputValue(), /Private/);
  page.once("dialog", d => d.accept());
  await upload(data);
  await page.locator('#tabs [data-id="doc-4"]').waitFor();
  await saved();
  assert.deepEqual(await backup(), data);
  await page.click('#tabs [data-id="doc-6"] button:first-child');
  await page.locator("#empty-state").waitFor();
  await page.click('#tabs [data-id="doc-1"] button:last-child');
  await saved();
  await reload();
  assert.equal(await src.inputValue(), "{");
  assert.equal(await page.locator("#tabs span").count(), 2);
  assert.equal(await page.textContent("#file-count"), "3");
  page.once("dialog", d => d.accept("draft.mmd"));
  await page.click("#workspace .new-document");
  await page.locator('#tabs [data-id="doc-8"]').waitFor();
  await src.fill("A --> B");
  await page.click("#compare");
  await page.fill("#after", "A --> SecretAfter");
  await saved();
  await reload();
  assert.equal(await src.inputValue(), "A --> B");
  await page.click("#compare");
  assert.equal(await page.inputValue("#after"), "A --> SecretAfter");
  await page.click("#compare");
  assert.ok(!JSON.stringify(await backup()).includes("SecretAfter"));

  const shared = await context.newPage();
  await shared.goto(url + "#" + LZString.compressToEncodedURIComponent("X --> Y"));
  assert.equal(await shared.inputValue("#src"), "X --> Y");
  assert.equal(await shared.textContent("#file-count"), "1");
  await shared.fill("#src", "Other --> Source");
  await shared.close();
  await reload();
  assert.equal(await src.inputValue(), "A --> B");

  const stale = await context.newPage();
  await stale.goto(url);
  await stale.locator("#local-note").filter({ hasText: "Restored" }).waitFor();
  await src.fill("A --> Newer");
  await saved();
  await stale.fill("#src", "A --> Older");
  await stale.locator("#local-note").filter({ hasText: "Another tab" }).waitFor();
  await stale.close();
  await reload();
  assert.equal(await src.inputValue(), "A --> Newer");

  await files();
  page.once("dialog", d => d.accept());
  await page.click("#clear-session");
  await page.getByText(/Autosave paused/).first().waitFor();
  await page.keyboard.press("Escape");
  assert.equal(await src.inputValue(), "A --> Newer");
  await page.reload();
  await note.filter({ hasText: "Autosave on" }).waitFor();
  assert.equal(await page.textContent("#file-count"), "1");
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException("Full", "QuotaExceededError"); };
  });
  await src.fill("Keep --> Me");
  await note.filter({ hasText: "Local save failed" }).waitFor();
  assert.equal((await backup()).documents[0].source, "Keep --> Me");
  const blocked = await context.newPage();
  await blocked.addInitScript(() => {
    Object.defineProperty(window, "indexedDB", { get() { throw new DOMException("Disabled", "SecurityError"); } });
  });
  await blocked.goto(url);
  await blocked.locator("#local-note").filter({ hasText: "unavailable" }).waitFor();
  await blocked.fill("#src", "A --> B");
  await blocked.click("#show-files");
  assert.ok(await blocked.isEnabled("#export-workspace"));
  await blocked.close();
  assert.deepEqual(errors, []);
  console.log("Offline restore, validated import, backup, sharing isolation, conflicts, clear and storage failure passed");
} finally { await browser.close(); }
