import { ESLint } from "eslint";
import { describe, expect, it } from "vitest";

const eslint = new ESLint();

async function rules(filePath: string, code: string) {
  const [result] = await eslint.lintText(code, { filePath });
  return result.messages.map((m) => m.ruleId);
}

describe("database access lint rules", { timeout: 60_000 }, () => {
  it.each([
    'import { MongoClient } from "mongodb";\nexport const c = MongoClient;\n',
    'import { getDb } from "@/server/db/client";\nexport const d = getDb;\n',
  ])("keep the database out of screens: %s", async (code) => {
    expect(await rules("src/app/page.tsx", code)).toContain("no-restricted-imports");
  });

  it("keep services on the write gateway", async () => {
    const code = "export const f = (c: { insertOne(x: object): void }) => c.insertOne({});\n";
    expect(await rules("src/server/cars/service.ts", code)).toContain("no-restricted-syntax");
    expect(await rules("src/server/db/write.ts", code)).not.toContain("no-restricted-syntax");
  });

  it.each([
    'export const c = "confidential_profits";\n',
    "export const c = `confidential_profits`;\n",
    "export const f = (db: { confidential_profits: number }) => db.confidential_profits;\n",
    'import * as c from "../confidential/service";\nexport const d = c;\n',
  ])("keep confidential profit out of other code: %s", async (code) => {
    for (const file of ["src/server/dashboard/service.ts", "src/app/page.tsx"]) {
      expect(await rules(file, code)).toContain("no-restricted-syntax");
    }
    for (const file of ["src/server/confidential/service.ts", "src/server/capital/service.ts"]) {
      expect(await rules(file, code)).not.toContain("no-restricted-syntax");
    }
  });
});
