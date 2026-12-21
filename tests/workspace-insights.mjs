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
  await page.setViewportSize({ width: 360, height: 740 });
  const panel = page.locator("#workspace-insights");
  async function open() {
    await page.click("#show-entities");
    await panel.locator(":scope > summary").click();
  }
  await open();
  await panel.getByText("Confirmed entities · 2").click();
  await panel.locator("button").first().waitFor();
  assert.equal(await panel.locator("button").count(), 6);
  await panel.getByText("Unresolved candidates · 1").click();
  await panel.getByRole("button", { name: /legacy.mmd/ }).click();
  const src = page.locator("#src");
  assert.equal(await src.inputValue(), project.documents[2].source);
  assert.match(await src.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd)), /participant Orders/);
  await src.fill("erDiagram");
  await open();
  await panel.getByText(/Incomplete coverage/).waitFor();
  await panel.getByText("Unresolved candidates · 0").waitFor();
  await panel.getByText("Import failures · 1").click();
  await panel.getByRole("button", {name: /legacy.mmd/}).click();
  assert.equal(await src.inputValue(), "erDiagram");
  assert.deepEqual(errors, []);
  console.log("Workspace Insights evidence and incomplete coverage passed");
} finally {
  await browser.close();
}
