import { periodIST } from "@/lib/date";
import { parseStatementPeriod } from "@/lib/statement-period";
import { ownerRead } from "@/server/auth/owner";
import * as companyStatement from "@/server/company-statement/service";
import { CompanyStatementView } from "./company-statement";

export default async function CompanyStatementPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string | string[] }>;
}) {
  const { period: asked } = await searchParams;
  // A missing or bad period means last month.
  const period =
    parseStatementPeriod(typeof asked === "string" ? asked : null) ??
    parseStatementPeriod(periodIST("last_month").from.slice(0, 7))!;
  const statement = await ownerRead((ctx) =>
    companyStatement.forPeriod(ctx, { from: period.from, to: period.to }),
  );

  return <CompanyStatementView label={period.label} statement={statement} />;
}
