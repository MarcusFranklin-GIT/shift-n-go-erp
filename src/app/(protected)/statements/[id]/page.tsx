import { notFound } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as statements from "@/server/statements/service";
import { StatementDetail } from "./statement-detail";

export default async function StatementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await ownerRead((ctx) => statements.statementPage(ctx, id));
  if (!data) notFound();

  return <StatementDetail {...data} />;
}
