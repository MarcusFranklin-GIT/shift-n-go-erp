import { notFound } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as investors from "@/server/investors/service";
import * as statements from "@/server/statements/service";
import { InvestorDetail } from "./investor-detail";

export default async function InvestorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await ownerRead(async (ctx) => {
    const party = await investors.investor(ctx, id);
    if (!party) return null;
    const [position, ledgerEntries, statementRows] = await Promise.all([
      investors.position(ctx, id),
      investors.history(ctx, id),
      statements.list(ctx, id),
    ]);
    return { party, position, ledgerEntries, statementRows };
  });
  if (!data) notFound();

  return <InvestorDetail {...data} />;
}
