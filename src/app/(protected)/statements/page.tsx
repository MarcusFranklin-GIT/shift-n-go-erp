import { ownerRead } from "@/server/auth/owner";
import * as statements from "@/server/statements/service";
import { StatementsList } from "./statements-list";

export default async function StatementsPage() {
  const data = await ownerRead((ctx) => statements.listPage(ctx));

  return <StatementsList {...data} />;
}
