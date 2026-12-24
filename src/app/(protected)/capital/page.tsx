import { unstable_rethrow } from "next/navigation";
import { ownerRead } from "@/server/auth/owner";
import { position as companyPosition } from "@/server/capital/position";
import * as capital from "@/server/capital/service";
import { UserError } from "@/server/errors";
import { CapitalView } from "./capital-view";
import { CAPITAL_CATEGORIES } from "./categories";
import type { CapitalAccount, CapitalCategory, CapitalLogRow, CompanyCapitalPosition } from "@/lib/types";

const PAGE_SIZE = 25;

type SearchParams = Record<string, string | string[] | undefined>;

function one(value: string | string[] | undefined): string {
  return typeof value === "string" ? value : "";
}

function asDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : "";
}

export default async function CapitalPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const page = Math.min(100_000, Math.max(1, Math.trunc(Number(one(sp.page))) || 1));
  const category = Object.hasOwn(CAPITAL_CATEGORIES, one(sp.category)) ? one(sp.category) : "";
  const from = asDate(one(sp.from));
  const to = asDate(one(sp.to));
  const account = ["cash", "bank"].includes(one(sp.account)) ? one(sp.account) : "";

  let position: CompanyCapitalPosition | null = null;
  let rows: CapitalLogRow[] = [];
  let loadError: string | null = null;
  try {
    [position, rows] = await ownerRead((ctx) =>
      Promise.all([
        companyPosition(ctx),
        capital.log(ctx, {
          categories: category ? [category as CapitalCategory] : null,
          from: from || null,
          to: to || null,
          limit: PAGE_SIZE,
          offset: (page - 1) * PAGE_SIZE,
          account: (account || null) as CapitalAccount | null,
        }),
      ]),
    );
  } catch (error) {
    // Next's own signals (reading cookies, redirects) must pass through.
    unstable_rethrow(error);
    if (!(error instanceof UserError)) console.error(error);
    loadError = error instanceof UserError ? error.message : "Something went wrong. Please try again.";
  }

  return (
    <CapitalView
      key={`${category}|${from}|${to}|${account}`}
      position={position}
      rows={rows}
      loadError={loadError}
      page={page}
      pageSize={PAGE_SIZE}
      filters={{ category, from, to, account }}
    />
  );
}
