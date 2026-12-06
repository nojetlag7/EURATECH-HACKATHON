import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import regexp from "eslint-plugin-regexp";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Regular expressions must not backtrack badly (ReDoS).
  {
    plugins: { regexp },
    rules: {
      "regexp/no-super-linear-backtracking": "error",
      "regexp/no-super-linear-move": "error",
      "regexp/no-misleading-capturing-group": "error",
      "regexp/no-useless-quantifier": "error",
      "regexp/optimal-quantifier-concatenation": "error",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    "src/generated/**",
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "pitch/**",
    "Claude outputs/**", "public/ocr/**",
  ]),
]);

export default eslintConfig;
