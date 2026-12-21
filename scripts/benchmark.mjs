// Build a separate instrumented copy in memory. No benchmark hooks in dist.
import { build } from "vite";
import { chromium } from "playwright";
import { cpus, platform, arch, release } from "node:os";
import assert from "node:assert/strict";

const bundle = await build({
  logLevel: "error", build: { write: false },
  plugins: [{
    name: "measure-viewer", enforce: "pre",
    transform(code, id) {
      if (id.endsWith("/src/graph-index.ts")) {
        return code.replace("constructor(doc: GraphDocument) {",
          "constructor(doc: GraphDocument) { window.indexCount = (window.indexCount || 0) + 1;");
      }
      if (id.endsWith("/src/main.ts")) return code + `
        import { runSample } from "../scripts/benchmark-page.js";
        window.sample = runSample;
      `;
    },
  }],
});
const html = bundle.output.find(asset => asset.fileName === "index.html").source;
const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL });
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 900 } });
  page.on("pageerror", e => console.error(e));
  await page.setContent(html);
  await page.click("#impact summary");
  for (const id of ["Orders", "Queue", "Checkout"]) await page.selectOption("#impact select", id);
  assert.equal(await page.evaluate(() => window.indexCount), 1);
  await page.click("#insights summary");
  await page.waitForSelector("#insights tbody button");
  assert.equal(await page.evaluate(() => window.indexCount), 1);
  await page.fill("#src", "flowchart LR\nA --> B");
  await page.click("#impact summary");
  await page.selectOption("#impact select", "A");
  assert.equal(await page.evaluate(() => window.indexCount), 2);
  console.log("Index reused across selections and panels, rebuilt after edit.");
  console.log(platform(), release(), arch(), cpus()[0].model, browser.version());
  for (const shape of ["sparse", "dense", "cyclic"]) {
    const runs = [];
    for (let i = 0; i < 6; i++) runs.push(await page.evaluate(s => window.sample(s), shape));
    runs.shift();
    const median = key => runs.map(r => r[key]).sort((a,b) => a-b)[2].toFixed(2);
    console.log(shape, Object.fromEntries(Object.keys(runs[0]).map(k => [k, median(k)])));
  }
} finally { await browser.close(); }
