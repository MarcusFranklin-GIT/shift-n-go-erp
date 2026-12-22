import { createClient } from "@/lib/supabase/server";
import { CapitalView } from "./capital-view";
import { CAPITAL_CATEGORIES } from "./categories";
import type { CapitalLogRow, CompanyCapitalPosition } from "@/lib/types";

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

  const supabase = await createClient();
  const [positionRes, logRes] = await Promise.all([
    supabase.rpc("company_capital_position"),
    supabase.rpc("capital_log", {
      p_categories: category ? [category] : null,
      p_from: from || null,
      p_to: to || null,
      p_limit: PAGE_SIZE,
      p_offset: (page - 1) * PAGE_SIZE,
      p_account: account || null,
    }),
  ]);

  const position = ((positionRes.data ?? []) as CompanyCapitalPosition[])[0] ?? null;

  return (
    <CapitalView
      key={`${category}|${from}|${to}|${account}`}
      position={position}
      rows={(logRes.data ?? []) as CapitalLogRow[]}
      loadError={positionRes.error?.message ?? logRes.error?.message ?? null}
      page={page}
      pageSize={PAGE_SIZE}
      filters={{ category, from, to, account }}
    />
  );
}
