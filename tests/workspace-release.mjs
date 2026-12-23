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
  page.setDefaultTimeout(15000);
  const load = async project => {
    page.once("dialog", d => d.accept());
    await page.locator("#source-file").setInputFiles({ name: "example.flowlens.json",
      mimeType: "application/json", buffer: Buffer.from(JSON.stringify(project)) });
    await page.locator('#tabs [data-id="' + project.documents.at(-1).id + '"]').waitFor();
  };
  const fixture = async version => JSON.parse(await readFile(new URL(
    "./fixtures/workspace-" + version + ".flowlens.json", import.meta.url), "utf8"));
  const {version} = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.ok((await page.title()).startsWith("FlowLens v" + version + " "));
  assert.equal(await page.textContent(".wordmark small"), "v" + version);
  await load(await fixture("1.0"));
  await page.locator("#local-note").filter({hasText:"Saved locally"}).waitFor();
  await page.reload();
  await page.locator("#local-note").filter({hasText:"Restored local workspace"}).waitFor();
  await page.locator('#tabs [data-id="doc-6"] button').first().click();
  assert.equal(await page.inputValue("#src"), "{");
  await load({schemaVersion:"1.0", id:"large", name:"Services", nextDocumentNumber:101,
    documents:Array.from({length:100}, (_, i) => ({
      id:"doc-" + (i+1), name:"service-" + i + ".mmd",
      source:"flowchart LR\n" + Array.from({length:100}, (_, j) => "Service" + i + "_" + j).join("\n")
    }))});
  await page.setViewportSize({width:360,height:740});
  await page.keyboard.press("Control+k");
  const input = page.locator("#global-search input");
  await input.fill("Service99_");
  await input.press("ArrowUp");
  await page.locator("#global-search [role=status]").filter({hasText:"100 of 100"}).waitFor();
  assert.equal(await page.locator("#global-results [role=option]").count(), 20);
  assert.ok(await page.locator("#global-search").evaluate(el => el.scrollWidth <= el.clientWidth));
  await input.press("Enter");
  assert.match(await page.textContent("#status-trace"), /Service99_99/);
  await page.locator("#nav-back").press("Enter");
  await page.locator("#nav-forward").press("Enter");
  assert.match(await page.textContent("#status-trace"), /Service99_99/);
  assert.deepEqual(errors, []);
  console.log("Legacy draft recovery and narrow keyboard navigation across 10,000 appearances passed");
} finally {
  await browser.close();
}
