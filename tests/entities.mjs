import { strict as assert } from "node:assert";
import { chromium } from "playwright";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage({ offline: true, reducedMotion: "reduce" });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("../dist/index.html", import.meta.url).href);
  const src = page.locator("#src");
  const open = () => page.click("#show-entities");
  const list = page.locator("#entity-list");
  const selectedLine = () => src.evaluate(el => el.value.slice(el.selectionStart, el.selectionEnd));
  await src.fill("flowchart LR\nOrders --> Checkout");
  const sequence = "sequenceDiagram\nparticipant Orders as Orders\nOrders->>Payments: charge";
  await page.locator("#source-file").setInputFiles([
    ["checkout.mmd", sequence], ["broken.mmd", "erDiagram"],
    ["groups.dot", "digraph { Orders -> Queue; Skip:p -> Other }"],
  ].map(([name, text]) => ({ name, mimeType: "text/plain", buffer: Buffer.from(text) })));
  await page.locator('#tabs [data-id="doc-2"] button:last-child').click();
  await open();
  await list.getByText(/Unsupported Mermaid diagram/).waitFor();
  await list.getByText(/Partial import/).waitFor();
  await list.locator("details").nth(1).getByText("Orders", { exact: true }).click();
  assert.equal(await src.inputValue(), sequence);
  assert.equal(await selectedLine(), "participant Orders as Orders");
  assert.match(await page.textContent("#status-trace"), /Orders/);
  await src.fill("erDiagram");
  await open();
  assert.equal(await list.locator("details").nth(1).locator("button").count(), 0);
  await page.keyboard.press("Escape");
  await src.fill("classDiagram\nclass Orders");
  await open();
  await list.locator("details").nth(1).getByText("Orders", { exact: true }).click();
  assert.equal(await selectedLine(), "class Orders");
  await page.locator("#local-note").filter({hasText: "Saved locally"}).waitFor();
  await page.reload();
  await page.locator("#local-note").filter({hasText: "Restored"}).waitFor();
  await page.setViewportSize({width: 360, height: 740});
  await open();
  await list.locator("details").first().getByText("Orders", { exact: true }).click();
  assert.equal(await selectedLine(), "Orders --> Checkout");
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log("Entity panel navigation, closed tabs, diagnostics, recovery and session reload passed");
} finally { await browser.close(); }
