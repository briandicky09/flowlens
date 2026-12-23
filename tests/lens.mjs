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
  delete project.lifecycles;
  project.schemaVersion = "1.1";
  page.once("dialog", d => d.accept());
  await page.locator("#source-file").setInputFiles({ name: "lens.flowlens.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project)) });
  await page.locator('#tabs [data-id="doc-6"]').waitFor();
  const lens = page.locator("#lens");
  const src = page.locator("#src");
  const selected = () => src.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
  async function open() {
    await page.click("#show-entities");
    const section = page.locator("#entity-list details").first();
    await section.locator("summary").click();
    await section.getByRole("button", { name: "Lens for OrderService in architecture.mmd" }).click();
    await lens.waitFor();
  }
  await open();
  assert.match(await lens.innerText(), /4 appearances · 4 documents · 2 distinct neighbors/);
  assert.doesNotMatch(await lens.innerText(), /legacy.mmd|Billing/);
  assert.ok(await lens.getByText("+submit() void").isVisible());
  assert.equal(await lens.getByText("Open lifecycle").count(), 0);
  await lens.locator("select").selectOption("doc-6");
  await lens.getByRole("button", { name: "Bind lifecycle" }).click();
  await lens.getByText("Open lifecycle").click();
  assert.equal(await src.inputValue(), project.documents[5].source);
  await page.locator("#local-note").filter({hasText:"Saved locally"}).waitFor();
  await page.reload();
  await page.locator("#local-note").filter({hasText:"Restored"}).waitFor();
  await open();
  assert.ok(await lens.getByText("Open lifecycle").isVisible());
  await lens.locator(".jump").filter({hasText:"validate"}).last().click();
  assert.equal(await selected(), "Checkout->>Orders: validate");
  await page.setViewportSize({width:360,height:740});
  await open();
  assert.ok(await lens.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await lens.locator(".jump").filter({hasText:"model.mmd"}).last().click();
  assert.equal(await selected(), "class OrderService {");
  await open();
  await lens.getByText("Unbind", {exact:true}).click();
  assert.equal(await lens.getByText("Open lifecycle").count(), 0);
  await lens.getByText("Back to index").click();
  await page.keyboard.press("Escape");
  await page.locator("#source-file").setInputFiles({
    name: "source-free.igm.json", mimeType: "application/json",
    buffer: await readFile(new URL("../examples/parity/orders.igm.json", import.meta.url)),
  });
  await page.locator('#tabs [data-id="doc-7"]').waitFor();
  await page.click("#show-entities");
  await page.locator("#entity-list details").last().locator("summary").click();
  await page.getByRole("button", { name: "Lens for Orders in source-free.igm.json" }).click();
  await lens.locator(".jump").first().filter({ hasText: "Open diagram" }).click();
  assert.equal(JSON.parse(await src.inputValue()).meta.sourceFormat, "example");
  assert.equal(await selected(), "");
  assert.deepEqual(errors, []);
  console.log("Lens source lines, lifecycle binding, offline reload and mobile navigation passed");
} finally { await browser.close(); }
