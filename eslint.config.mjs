import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";
import prettier from "eslint-config-prettier";

const gateway = {
  selector:
    "CallExpression[callee.property.name=/^(insertOne|insertMany|updateOne|updateMany|replaceOne|deleteOne|deleteMany|findOneAndUpdate|findOneAndReplace|findOneAndDelete|bulkWrite)$/]",
  message: "Write through insert / update in @/server/db/write.",
};

const confidential = [
  "Literal[value='confidential_profits']",
  "TemplateElement[value.raw='confidential_profits']",
  "Identifier[name='confidential_profits']",
  "ImportDeclaration[source.value=/(server|[.][.])\\u002Fconfidential\\u002F/]",
].map((selector) => ({
  selector,
  message: "Only the confidential module and the capital total use confidential profit.",
}));

const tests = ["src/server/test/**", "src/**/*.test.{ts,tsx}"];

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
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/server/**", "src/app/(protected)/confidential/**", ...tests],
    rules: { "no-restricted-syntax": ["error", ...confidential] },
  },
  {
    // The confidential screen calls its module, but never names the collection.
    files: ["src/app/(protected)/confidential/**/*.{ts,tsx}"],
    // All but the last selector, the import ban.
    rules: { "no-restricted-syntax": ["error", ...confidential.slice(0, -1)] },
  },
  {
    // Services write through the gateway, so no hook can be skipped.
    files: ["src/server/**/*.ts"],
    ignores: ["src/server/db/{write,schema}.ts", ...tests],
    rules: { "no-restricted-syntax": ["error", gateway, ...confidential] },
  },
  {
    // The gateway's lock helper and the one-off price tools write directly, but have no
    // business with confidential profit.
    files: ["src/server/db/{locks,convert-prices,erase-info-prices}.ts"],
    rules: { "no-restricted-syntax": ["error", ...confidential] },
  },
  {
    // The only readers of confidential profit: its own module and the company capital total.
    files: ["src/server/confidential/**/*.ts", "src/server/capital/service.ts"],
    ignores: tests,
    rules: { "no-restricted-syntax": ["error", gateway] },
  },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
