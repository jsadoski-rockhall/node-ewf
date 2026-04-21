import { defineConfig } from "rolldown";

export default defineConfig({
  external: [/^node:/],
  input: "src/index.ts",
  output: {
    file: "dist/index.js",
    format: "esm",
    sourcemap: true,
  },
});
