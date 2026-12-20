import { readFileSync } from "node:fs";
import { version } from "./package.json";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  plugins: [
    viteSingleFile(),
    {
      name: "standalone-license-notices",
      transformIndexHtml(html) {
        const notices = ["LICENSE", "THIRD_PARTY_NOTICES.txt"]
          .map(file => readFileSync(new URL(file, import.meta.url), "utf8"))
          .join("\n");
        if (notices.includes("-->")) throw new Error("Invalid HTML comment in notices");
        return html.replaceAll("%FLOWLENS_VERSION%", version).replace("</body>", () => `<!-- FlowLens — Apache-2.0\n${notices}-->\n</body>`);
      },
    },
  ],
  build: {
    outDir: "dist",
    assetsInlineLimit: Infinity,
    cssCodeSplit: false,
  },
});
