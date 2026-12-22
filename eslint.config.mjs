import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  prettier,
  {
    // Only src/server touches the database; screens go through its services and actions.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [{ name: "mongodb", message: "Only src/server touches the database." }],
          patterns: [
            {
              group: ["mongodb/*", "@/server/db/*", "**/server/db/*"],
              message: "Only src/server touches the database.",
            },
          ],
        },
      ],
    },
  },
  {
    // Services write through the gateway, so no hook can be skipped.
    files: ["src/server/**/*.ts"],
    ignores: [
      "src/server/db/{write,locks,schema}.ts",
      "src/server/test/**",
      "src/server/**/*.test.ts",
    ],
    rules: {
      "no-restricted-syntax": [
        "error",
        {
          selector:
            "CallExpression[callee.property.name=/^(insertOne|insertMany|updateOne|updateMany|replaceOne|deleteOne|deleteMany|findOneAndUpdate|findOneAndReplace|findOneAndDelete|bulkWrite)$/]",
          message: "Write through insert / update in @/server/db/write.",
        },
      ],
    },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
