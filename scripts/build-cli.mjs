import { appendFile, chmod, readFile } from "node:fs/promises";
import { build } from "vite";

const notices = await Promise.all(["LICENSE", "THIRD_PARTY_NOTICES.txt"].map(file => readFile(file, "utf8")));
const footer = notices.join("\n").split("\n").map(line => "// " + line).join("\n");

await build({
  configFile: false,
  publicDir: false,
  build: {
    ssr: "cli/flowlens.mjs",
    target: "node24",
    outDir: "dist/cli",
    rollupOptions: {
      output: { entryFileNames: "flowlens.mjs", banner: "#!/usr/bin/env node" },
    },
  },
  ssr: { noExternal: true },
});
await appendFile("dist/cli/flowlens.mjs", "\n" + footer + "\n");
await chmod("dist/cli/flowlens.mjs", 0o755);
