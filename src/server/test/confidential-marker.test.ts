/**
 * Step 22: a marker amount of confidential profit changes no read except the company capital
 * total (with its Cash and Bank balances) and the confidential module's own reads. Of the
 * company position it may move only total capital, free balance, net value and its account.
 */
import { beforeEach, describe, expect, it } from "vitest";

import { position } from "../capital/position";
import * as capital from "../capital/service";
import * as carStatement from "../car-statement/service";
import * as cars from "../cars/service";
import * as commissions from "../commissions/service";
import * as companyStatement from "../company-statement/service";
import * as confidential from "../confidential/service";
import * as dashboard from "../dashboard/service";
import * as holding from "../holding-charges/service";
import * as investors from "../investors/service";
import * as expenses from "../office-expenses/service";
import * as parkSell from "../park-sell/service";
import * as receivables from "../receivables-payables/service";
import * as sales from "../sales/service";
import * as statements from "../statements/service";
import { testDb } from "./db";
import { r, seedStory } from "./story";

const { db, client } = testDb();

const MARKER = 76_54_321;
const NOTE = "marker-note-zzq";
const NOW = new Date("2026-01-15T06:00:00Z");

let story: Awaited<ReturnType<typeof seedStory>>;
let draft: string;

beforeEach(async () => {
  story = await seedStory(db, client);
  const { tx, ravi } = story;
  draft = await tx((t) =>
    statements.create(t, { party_id: ravi, period_from: "2025-01-01", period_to: "2025-12-31" })
  );
  await tx((t) =>
    receivables.create(t, { direction: "receivable", counterparty: "Suresh", amount: r(100) })
  );
  await tx((t) => expenses.create(t, { name: "Rent", amount: r(100), due_on: "2025-05-01" }));
  await tx((t) => holding.set(t, { car_id: story.mh01, amount: r(100), from: null }));
});

/** Every read outside the confidential module. */
async function reads(): Promise<Record<string, unknown>> {
  const at = { db };
  const { ravi, meena, co, ka01, mh01, statement } = story;
  const period = { party_id: ravi, period_from: "2025-01-01", period_to: "2025-12-31" };
  const sale = (car_id: string) => ({
    car_id,
    sale_price: r(520000),
    sold_on: "2025-04-01",
    shares: [],
  });
  const all: Record<string, () => Promise<unknown>> = {
    "capital.log": () => capital.log(at, { limit: 100 }),
    "car-statement.forCar": async () => [
      await carStatement.forCar(at, ka01),
      await carStatement.forCar(at, mh01),
    ],
    "company-statement.forPeriod": async () => [
      await companyStatement.forPeriod(at, { from: "2025-02-01", to: "2025-02-28" }),
      await companyStatement.forPeriod(at, { from: "2025-01-01", to: "2025-12-31" }),
    ],
    "cars.live": () => cars.live(at, "cars", ka01),
    "cars.company": () => cars.company(at),
    "cars.capitalRows": () => cars.capitalRows(at, ka01),
    "cars.capitalSummary": () => cars.capitalSummary(at, ka01),
    "cars.list": () => cars.list(at),
    "cars.addCarData": () => cars.addCarData(at),
    "cars.saleReturns": async () =>
      cars.saleReturns(at, (await db.collection("car_sales").findOne({ car_id: ka01 })) as never),
    "cars.carPage": async () => [await cars.carPage(at, ka01), await cars.carPage(at, mh01)],
    "commissions.list": () => commissions.list(at),
    "dashboard.summary": () => dashboard.summary(at, NOW),
    "dashboard.home": async () => {
      // The capital total is the owner's exception.
      const { summary, investors: rows } = await dashboard.home(at, NOW);
      return [summary, rows];
    },
    "holding-charges.list": () => holding.list(at),
    "holding-charges.forCar": async () => [
      await holding.forCar(at, ka01),
      await holding.forCar(at, mh01),
    ],
    "investors.approvedFrom": () => investors.approvedFrom(at, [ravi, meena], "2025-01-01"),
    "investors.investor": () => investors.investor(at, ravi),
    "investors.accounts": async () => [
      await investors.accounts(at, ravi),
      await investors.accounts(at, meena),
    ],
    "investors.position": () => investors.position(at, ravi),
    "investors.positions": () => investors.positions(at),
    "investors.freeBalance": () => investors.freeBalance(at, meena),
    "investors.freeBalances": () => investors.freeBalances(at),
    "investors.sums": async () => [
      await investors.sums(at, ravi),
      await investors.sums(at, meena),
      await investors.sums(at, co),
    ],
    "investors.totals": () => investors.totals(at),
    "investors.holdings": async () => [
      await investors.holdings(at, ravi, {}),
      await investors.holdings(at, meena, {}),
    ],
    "investors.history": async () => [
      await investors.history(at, ravi),
      await investors.history(at, co),
    ],
    "office-expenses.list": () => expenses.list(at),
    "park-sell.list": () => parkSell.list(at),
    "park-sell.income": () => parkSell.income(at),
    "position.position": async () => {
      // The other five fields hold the capital total, the owner's exception.
      const { deposited, withdrawn, profit, loss, in_cars } = await position(at);
      return { deposited, withdrawn, profit, loss, in_cars };
    },
    "receivables-payables.list": () => receivables.list(at),
    "receivables-payables.openTotals": () => receivables.openTotals(at),
    "sales.preview": async () => [
      await sales.preview(at, sale(mh01)),
      await sales.preview(at, sale(ka01)),
    ],
    "sales.changedParties": () => sales.changedParties(at, sale(ka01)),
    "sales.entryDate": () => sales.entryDate(at, { ...sale(ka01), sold_on: "2025-02-01" }),
    "statements.report": () => statements.report(at, period),
    "statements.list": () => statements.list(at, ravi),
    "statements.statementPage": async () => [
      await statements.statementPage(at, statement),
      await statements.statementPage(at, draft),
    ],
  };
  const result: Record<string, unknown> = {};
  for (const [name, read] of Object.entries(all)) result[name] = await read();
  return result;
}

/** Exports that are not in `reads`: writers, pure helpers, and the allowed readers. */
const NOT_SWEPT: Record<string, string[]> = {
  capital: [
    "accounts", // allowed: the capital total
    "check",
    "checkAccount",
    "deposit",
    "post",
    "reverse",
    "split",
    "totals", // allowed: the capital total, in paise
    "transfer",
    "withdrawal",
  ],
  "car-statement": [],
  cars: [
    "addContribution",
    "addExpense",
    "create",
    "removeContribution",
    "removeExpense",
    "updateContribution",
    "updateExpense",
  ],
  commissions: ["create", "remove", "update"],
  "company-statement": [],
  dashboard: [],
  "holding-charges": ["receive", "remove", "reopen", "set"],
  investors: [
    "checkAccounts",
    "checkNotApproved",
    "create",
    "deposit",
    "transfer",
    "withdraw",
  ],
  "office-expenses": [
    "create",
    "createTemplate",
    "edit",
    "editTemplate",
    "generateDue",
    "markPaid",
    "markUnpaid",
    "removeTemplate",
    "setTemplateActive",
  ],
  "park-sell": ["cancelSale", "create", "recordSale", "setStatus", "update"],
  position: [],
  "receivables-payables": ["create", "edit", "remove", "reopen", "settle"],
  sales: ["edit", "record"],
  statements: ["approve", "create"],
};

const modules: Record<string, object> = {
  capital,
  "car-statement": carStatement,
  cars,
  commissions,
  "company-statement": companyStatement,
  dashboard,
  "holding-charges": holding,
  investors,
  "office-expenses": expenses,
  "park-sell": parkSell,
  position: { position },
  "receivables-payables": receivables,
  sales,
  statements,
};

describe("confidential marker", () => {
  it("every service export is swept or listed as not a read", async () => {
    const swept = Object.keys(await reads());
    for (const [name, module] of Object.entries(modules)) {
      const unclassified = Object.entries(module)
        .filter(([, value]) => typeof value === "function")
        .map(([fn]) => fn)
        .filter((fn) => !NOT_SWEPT[name].includes(fn) && !swept.includes(`${name}.${fn}`));
      expect(unclassified, name).toEqual([]);
    }
  });

  it.each(["cash", "bank"] as const)(
    "moves only the totals and its account on the position (%s)",
    async (account) => {
      const before = await position({ db });
      await story.tx((t) =>
        confidential.record(t, { amount: r(MARKER), date: "2025-02-15", account })
      );
      expect(await position({ db })).toEqual({
        ...before,
        total_capital: before.total_capital + MARKER,
        free_balance: before.free_balance + MARKER,
        net_value: before.net_value + MARKER,
        [account]: before[account] + MARKER,
      });
    }
  );

  it.each(["cash", "bank"] as const)("changes no read (%s)", async (account) => {
    const before = await reads();
    const capitalBefore = await capital.accounts({ db });

    for (const car_id of [story.ka01, story.mh01, null]) {
      await story.tx((t) =>
        confidential.record(t, {
          amount: r(MARKER),
          date: "2025-02-15",
          car_id,
          note: NOTE,
          account,
        })
      );
    }

    // The marker really is there: the allowed readers see it.
    const after = await capital.accounts({ db });
    expect(after.total - capitalBefore.total).toBe(3 * MARKER);
    expect(after[account] - capitalBefore[account]).toBe(3 * MARKER);
    expect((await confidential.totals({ db })).total).toBe(25_000 + 3 * MARKER);

    const now = await reads();
    for (const name of Object.keys(before)) expect(now[name], name).toEqual(before[name]);
    const text = JSON.stringify(now);
    expect(text).not.toContain(NOTE);
    expect(text).not.toContain(String(MARKER));
  });
});
