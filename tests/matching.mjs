import { strict as assert } from "node:assert";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";

const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage({ offline: true });
  page.setDefaultTimeout(4500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(new URL("../dist/index.html", import.meta.url).href);
  await page.locator("#source-file").setInputFiles(["mmd", "dot"].map(ext =>
    fileURLToPath(new URL("../examples/parity/orders." + ext, import.meta.url))));
  await page.locator('#tabs [data-id="doc-3"]').waitFor();
  const review = async () => {
    await page.click("#show-entities");
    await page.click("#matching summary");
    const source = page.locator("#match-source");
    await source.locator("option").first().waitFor({ state: "attached" });
    const choice = (await source.locator("option").allTextContents()).find(s => s.startsWith("Orders ·") && s.includes("checkout.mmd"));
    await source.selectOption({ label: choice });
  };
  await review();
  const rows = page.locator("#match-results > div");
  const suggested = name => rows.filter({ hasText: name }).filter({ hasText: "Same ID" });
  const click = (row, name) => row.getByRole("button", {name, exact:true}).click();
  await click(suggested("orders.mmd"), "Confirm");
  await click(suggested("orders.dot"), "Reject");
  await rows.filter({ hasText: "Confirmed group · 2" }).waitFor();
  await rows.filter({ hasText: "Rejected" }).waitFor();
  await click(rows.filter({ hasText: "orders.mmd" }).filter({hasText:"Split"}), "Split");
  await page.click("#match-undo");
  await rows.filter({ hasText: "Confirmed group · 2" }).waitFor();
  await page.fill("#matching input", "Billing");
  await page.press("#matching input", "Enter");
  await rows.filter({hasText: /Billing.*orders.dot.*Alias/}).first().waitFor();
  await page.keyboard.press("Escape");
  await page.locator("#local-note").filter({hasText: "Saved locally"}).waitFor();
  await page.reload();
  await page.locator("#local-note").filter({hasText: "Restored"}).waitFor();
  await review();
  await rows.filter({ hasText: "Confirmed group · 2" }).waitFor();
  await rows.filter({ hasText: "Rejected" }).waitFor();
  await rows.filter({ hasText: "Alias “Billing”" }).waitFor();
  assert.equal(await suggested("orders.dot").count(), 0);
  await page.keyboard.press("Escape");
  await page.fill("#src", "flowchart LR\nOrders[Unrelated]");
  await review();
  await rows.filter({ hasText: "Needs review" }).waitFor();
  assert.equal(await rows.filter({hasText: "Confirmed group"}).count(), 0);
  assert.deepEqual(errors, []);
  console.log("Checkout and parity diagrams: match review, rejection, split, undo and alias passed");
} finally { await browser.close(); }
