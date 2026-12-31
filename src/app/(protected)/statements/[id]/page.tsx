import { notFound, redirect } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import * as statements from "@/server/statements/service";

/** Old address of one statement. */
export default async function OldStatementPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = await ownerRead((ctx) => statements.statementPage(ctx, id));
  if (!data) notFound();

  redirect(`/investors/${data.statement.party_id}/statements/${id}`);
}
