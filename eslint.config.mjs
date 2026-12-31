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
    ".next-*/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    // A caught error is handed to `toastError`, whole. Its `message` is the
    // framework's wording as often as ours: a page from before the last
    // update says `Server Action "40…" was not found on the server`, and a
    // production build turns anything thrown on the server into
    // "Minified React error #441". See src/lib/action-errors.ts.
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.name='toast'] MemberExpression[property.name='message'][object.type='TSAsExpression']",
          message:
            "Pass the caught error to toastError(e) instead of toasting its message — see src/lib/action-errors.ts.",
        },
      ],
    },
  },
]);

export default eslintConfig;
