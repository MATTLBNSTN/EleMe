import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Vendored skill bundles (not app code; they ship their own toolchains
    // and fail lint with pre-existing errors we don't control).
    "ui-ux-pro-max-skill/**",
    ".agents/skills/**",
  ]),
]);

export default eslintConfig;
