/**
 * Step 22: the sample story on MongoDB gives the figures recorded from Supabase in
 * parity.json. Never edit parity.json or an expectation to make this pass.
 *
 * parity.json lists capital summary rows and sale shares by party name, so their order is
 * not compared here.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

import { position } from "../capital/position";
import * as capital from "../capital/service";
import * as cars from "../cars/service";
import * as commissions from "../commissions/service";
import * as confidential from "../confidential/service";
import * as dashboard from "../dashboard/service";
import { clock } from "../db/tx";
import * as investors from "../investors/service";
import * as expenses from "../office-expenses/service";
import * as parkSell from "../park-sell/service";
import * as receivables from "../receivables-payables/service";
import * as statements from "../statements/service";
import expected from "./parity.json";
import { testDb } from "./db";
import { seedStory } from "./story";

const { db, client } = testDb();

/** A month with no sale in it: `sold_this_month` is 0 in parity.json. */
const NOW = new Date("2026-01-15T06:00:00Z");
const realNow = clock.now;
let story: Awaited<ReturnType<typeof seedStory>>;

beforeAll(() => {
  // The seed is one transaction, so every row of it has the same created_at.
  clock.now = () => NOW;
});
afterAll(() => {
  clock.now = realNow;
});
beforeEach(async () => {
  story = await seedStory(db, client);
});

/** Ids and times were removed from parity.json. */
const bare = <T>(value: T): unknown =>
  JSON.parse(
    JSON.stringify(value, (key, v) =>
      /^(id|.+_id|created_at|updated_at|deleted_at|approved_at|link_path)$/.test(key)
        ? undefined
        : v
    )
  );

const byName = <T extends { party_name: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.party_name.localeCompare(b.party_name));

const parties = () =>
  [
    ["Asha", story.asha],
    ["Meena", story.meena],
    ["Ravi", story.ravi],
  ] as const;

describe("parity with Supabase", () => {
  it("cars, funding and the sale", async () => {
    const names = new Map(
      (await db.collection("parties").find().toArray()).map((p) => [String(p._id), p.name])
    );
    const list = await cars.list({ db });
    const rows = [];
    for (const car of [...list].sort((a, b) => String(a.reg_no).localeCompare(String(b.reg_no)))) {
      const page = (await cars.carPage({ db }, car.id))!;
      const sale = page.sale && {
        buyer: page.sale.buyer,
        shares: byName(
          page.saleShares.map((s) => ({
            amount: s.amount,
            version: s.version,
            party_name: names.get(s.party_id) as string,
          }))
        ),
        sold_on: page.sale.sold_on,
        version: page.sale.version,
        sale_price: page.sale.sale_price,
        return_bank: page.sale.return_bank,
        return_cash: page.sale.return_cash,
      };
      rows.push({
        kind: car.kind,
        sale,
        reg_no: car.reg_no,
        status: car.status,
        purchase_price: car.purchase_price,
        capital_summary: bare(byName(page.capitalSummary)),
      });
    }
    expect(rows).toEqual(expected.cars);
  });

  it("statements", async () => {
    const rows = await statements.list({ db }, story.ravi);
    const result = [];
    for (const row of rows) {
      const lines = await db
        .collection("statement_lines")
        .find({ statement_id: row.id })
        .sort({ date: 1, created_at: 1, line_no: 1 })
        .toArray();
      const regs = new Map((await cars.list({ db })).map((c) => [c.id, c.reg_no]));
      result.push({
        lines: lines.map((l) => ({
          date: l.date,
          type: l.type,
          amount: l.amount / 100,
          reg_no: l.car_id ? regs.get(l.car_id) : null,
          description: l.description,
        })),
        status: row.status,
        period_to: row.period_to,
        party_name: row.investor,
        period_from: row.period_from,
        closing_total_capital: row.closing_total_capital,
        opening_total_capital: row.opening_total_capital,
      });
    }
    expect(result).toEqual(expected.statements);
  });

  it("capital log, company capital and accounts", async () => {
    const log = await capital.log({ db }, { limit: 100 });
    expect.soft(bare([...log].reverse())).toEqual(expected.capital_log);
    const accounts = await capital.accounts({ db });
    expect.soft(accounts).toEqual(expected.capital_accounts);
    expect.soft(accounts.total).toBe(expected.company_capital);
  });

  // parity.json predates these two reads, so they are checked against its figures.
  it("company position and investor totals", async () => {
    const { total, cash, bank } = expected.capital_accounts;
    expect(await position({ db })).toEqual({
      deposited: 2000000,
      withdrawn: 0,
      profit: 48000,
      loss: 0,
      total_capital: 2073000,
      in_cars: 200000,
      free_balance: total,
      net_value: 2073000,
      cash,
      bank,
    });

    // Whole rupees in parity.json, so these sums are exact.
    const sum = (field: "deposited" | "profit" | "loss") =>
      expected.investor_positions.reduce((all, row) => all + row[field], 0);
    expect(await investors.totals({ db })).toEqual({
      deposited: sum("deposited"),
      profit: sum("profit"),
      loss: sum("loss"),
      net_return: sum("profit") - sum("loss"),
    });
  });

  it("investor ledgers", async () => {
    const result: Record<string, unknown> = {};
    for (const [name, id] of [...parties(), ["Shift N GO", story.co] as const]) {
      const history = await investors.history({ db }, id);
      result[name] = history
        .reverse()
        .map((h) => ({
          date: h.date,
          type: h.type,
          amount: h.amount,
          reg_no: h.cars?.reg_no ?? null,
        }));
    }
    expect(result).toEqual(expected.investor_ledgers);
  });

  it("investor reports, positions and free balances", async () => {
    const reports: Record<string, unknown> = {};
    for (const [name, party_id] of parties()) {
      reports[name] = await statements.report(
        { db },
        { party_id, period_from: "2025-01-01", period_to: "2025-02-28" }
      );
    }
    expect(reports).toEqual(expected.investor_reports);
    // Cash and bank did not exist in Supabase: compared apart from parity.json.
    const withoutAccounts = <T extends { cash: number; bank: number; free_balance: number }>(
      rows: T[]
    ) =>
      rows.map(({ cash, bank, ...row }) => {
        expect(cash + bank).toBe(row.free_balance);
        return row;
      });
    // Holding charges did not exist in Supabase either; the story has none.
    const positions = withoutAccounts(await investors.positions({ db })).map((row) => {
      const { holding_charge_returned, ...rest } = row as typeof row & {
        holding_charge_returned?: number;
      };
      expect(holding_charge_returned).toBe(0);
      return rest;
    });
    expect(bare(positions)).toEqual(expected.investor_positions);
    expect(bare(withoutAccounts(await investors.freeBalances({ db })))).toEqual(
      expected.investors_with_free_balance
    );
  });

  it("dashboard, company items and confidential profit", async () => {
    expect(bare(await dashboard.summary({ db }, NOW))).toEqual(expected.dashboard_summary);

    const spent = await expenses.list({ db });
    const open = await receivables.openTotals({ db });
    expect({
      ps_income: await parkSell.income({ db }),
      expenses_paid: spent.paid,
      expenses_unpaid: spent.unpaid,
      payables_open: open.payables_open,
      receivables_open: open.receivables_open,
      commissions_total: (await commissions.list({ db })).total,
    }).toEqual(expected.company_items_summary);

    expect(
      (await confidential.list({ db })).map(({ date, note, amount, account }) => ({
        date,
        note,
        amount,
        account,
      }))
    ).toEqual(expected.confidential_profits);
    const { total, count } = await confidential.totals({ db });
    expect({ count, total_confidential: total }).toEqual(expected.company_earnings_private);
  });
});
