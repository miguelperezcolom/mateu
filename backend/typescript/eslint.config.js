// Lint: typescript-eslint's recommended rules (not type-aware, to stay fast).
import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "dist-samples/**", "node_modules/**", "src/dtos/wire.ts"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    linterOptions: { reportUnusedDisableDirectives: "off" },
    rules: {
      "prefer-const": ["error", { destructuring: "all" }],
      // the engine reflects over arbitrary classes: Function is the type of "a class"
      "@typescript-eslint/no-unsafe-function-type": "off",
      "@typescript-eslint/no-explicit-any": "off",
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrors: "none" }],
    },
  },
);
