import { defineConfig } from "vitest/config";

export default defineConfig({
  // TC39 (stage 3) decorators, the authoring surface: esbuild lowers them for Node
  esbuild: { target: "es2022" },
  test: { include: ["test/**/*.test.ts"], setupFiles: ["test/support/drawnAndAccepted.ts"] },
});
