import { resolve } from "node:path";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  root: resolve(import.meta.dirname, "web"),
  plugins: [viteSingleFile()],
  build: {
    cssMinify: true,
    emptyOutDir: false,
    minify: true,
    outDir: resolve(import.meta.dirname, "server"),
    rollupOptions: {
      input: resolve(import.meta.dirname, "web/prompt-library.html"),
    },
  },
});
