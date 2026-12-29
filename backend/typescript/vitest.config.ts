import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // TC39 (stage 3) decorators, the authoring surface: esbuild lowers them for Node
  esbuild: { target: "es2022" },
  // the Explorer's examples (test/explorerPorts.test.ts) import the package by its published name
  resolve: {
    alias: {
      "@mateu-io/server/testing": fileURLToPath(new URL("./src/testing/index.ts", import.meta.url)),
      "@mateu-io/server": fileURLToPath(new URL("./src/index.ts", import.meta.url)),
    },
  },
  test: { include: ["test/**/*.test.ts"], setupFiles: ["test/support/drawnAndAccepted.ts"] },
});
