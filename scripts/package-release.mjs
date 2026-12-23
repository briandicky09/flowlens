// Verify the offline viewer and the packaged CLI against a temporary Git fixture.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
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
const executable = `flowlens-v${version}.mjs`;
const cli = await readFile("dist/cli/flowlens.mjs", "utf8");
assert.ok(cli.startsWith("#!/usr/bin/env node"));
assert.ok(cli.includes("FlowLens third-party notices"));
assert.ok(cli.includes("Apache License"));
const binary = resolve(dir, executable);
await writeFile(binary, cli, { mode: 0o755 });
assert.equal(execFileSync(process.execPath, [binary, "--version"], { encoding: "utf8" }).trim(), version);
execFileSync(process.execPath, ["scripts/demo-review.mjs", binary], { stdio: "inherit" });
const checksums = [];
for (const name of [file, executable]) {
  const digest = createHash("sha256").update(await readFile(join(dir, name))).digest("hex");
  checksums.push(digest + "  " + name);
}
await writeFile(join(dir, "SHA256SUMS.txt"), checksums.join("\n") + "\n");
console.log(`Verified release files in ${dir}: ${file}, ${executable}, SHA256SUMS.txt`);
