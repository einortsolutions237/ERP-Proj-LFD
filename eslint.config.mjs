import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// Shared role-literal restrictions (H-2 guard). Kept in one place so the
// button-ban config below can re-declare them without dropping coverage:
// ESLint flat config replaces (does not merge) a rule's options when two
// config objects both target the same file, so any object that sets
// no-restricted-syntax for src/components or src/app MUST also carry these.
const roleLiteralRestrictions = [
  {
    selector: "BinaryExpression[operator=/^(===|!==)$/] Literal[value='branch_manager']",
    message: "Do not compare role against 'branch_manager' by string literal outside permissions.ts — use isBranchLocked(role) so cashier/inventory_manager are covered too.",
  },
  {
    selector: "BinaryExpression[operator=/^(===|!==)$/] Literal[value='inventory_manager']",
    message: "Do not compare role against 'inventory_manager' by string literal outside permissions.ts — use isBranchLocked(role).",
  },
];

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/auth/permissions.ts"],
    rules: {
      "no-restricted-syntax": ["error", ...roleLiteralRestrictions],
    },
  },
  {
    // Ban raw <button> in app/component trees — everything must go through the
    // Button primitive. Excludes src/components/ui/** where Button.tsx itself
    // legitimately renders a <button>. This object also re-declares the role
    // restrictions above so they stay enforced for these files (see note).
    files: ["src/components/**/*.{ts,tsx}", "src/app/**/*.{ts,tsx}"],
    ignores: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...roleLiteralRestrictions,
        {
          selector: "JSXOpeningElement[name.name='button']",
          message: "Use the Button primitive from @/components/ui/Button instead of a raw <button>.",
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Standalone Node (CommonJS) utility scripts — not part of the app source,
    // legitimately use require(); linting them with the app's TS/Next rules is noise.
    "scripts/**",
  ]),
]);

export default eslintConfig;
