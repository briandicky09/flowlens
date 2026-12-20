// Package only the offline build that passed the browser suite. No network or Git writes.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import assert from "node:assert/strict";

const { version } = JSON.parse(await readFile("package.json", "utf8"));
const lock = JSON.parse(await readFile("package-lock.json", "utf8"));
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.equal(lock.version, version);
assert.equal(lock.packages[""].version, version);
const html = await readFile("dist/index.html", "utf8");
assert.ok(html.includes(`<title>FlowLens v${version} `), "Rebuild after changing version");
for (const file of ["LICENSE", "THIRD_PARTY_NOTICES.txt"]) {
  assert.ok(html.includes(await readFile(file, "utf8")), file);
}
const file = `FlowLens-v${version}.html`;
const dir = join("dist", "release");
await mkdir(dir, { recursive: true });
await writeFile(join(dir, file), html);
const digest = createHash("sha256").update(html).digest("hex");
await writeFile(join(dir, "SHA256SUMS.txt"), `${digest}  ${file}\n`);
console.log(`Verified release files in ${dir}: ${file}, SHA256SUMS.txt`);
