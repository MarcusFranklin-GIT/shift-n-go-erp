import { notFound } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as statements from "@/server/statements/service";
import { InvestorStatement } from "./investor-statement";

export default async function InvestorStatementPage({
  params,
}: {
  params: Promise<{ id: string; statementId: string }>;
}) {
  const { id, statementId } = await params;
  const data = await ownerRead((ctx) => statements.statementPage(ctx, statementId));
  // Never show one investor's statement under another's address.
  if (!data || data.statement.party_id !== id) notFound();

  return <InvestorStatement {...data} />;
}
