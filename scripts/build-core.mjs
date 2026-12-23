import { build } from "vite";

// Keep the viewer's HTML transforms and single-file plugin out of the library.
await build({
  configFile: false,
  publicDir: false,
  build: {
    target: "es2022",
    outDir: "dist/core",
    lib: { entry: "src/core.ts", formats: ["es"], fileName: () => "flowlens.mjs" },
    rollupOptions: {
      onwarn(warning, warn) {
        if (warning.code === "UNRESOLVED_IMPORT") throw new Error(warning.message);
        warn(warning);
      },
      plugins: [{
        name: "standalone-core",
        generateBundle(_, bundle) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== "chunk" || chunk.imports.length || chunk.dynamicImports.length) {
              this.error("Core must be a self-contained ES module");
            }
          }
        },
      }],
    },
  },
});
