import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { readFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { iconSvg } from "./packages/core/src/icon.ts";

export default defineConfig({
  plugins: [
    vue(),
    {
      name: "coursewatch-deduplicate-icon",
      apply: "build",
      async writeBundle({ dir }) {
        if (!dir) return;
        // Only omit an exact duplicate. A future standalone SVG must ship as-is.
        const svg = join(dir, "coursewatch.svg");
        const png = await readFile(join(dir, "coursewatch.png"));
        if (await readFile(svg, "utf8") === iconSvg(png)) await unlink(svg);
      },
    },
  ],
  root: "apps/extension",
  base: "/",
  build: {
    outDir: "../../dist/web",
    emptyOutDir: true,
    rollupOptions: { input: "apps/extension/index.html" },
  },
});
