import "server-only";

import type { Document } from "mongodb";

import { todayIST } from "@/lib/date";
import { AMOUNT_ERROR } from "@/lib/paise";
import type {
  CapitalSummaryRow,
  Car,
  CarContribution,
  CarExpense,
  CarSale,
  CarSaleShare,
  InvestorFreeBalance,
  Party,
} from "@/lib/types";

import { split, type Reader, type Split } from "../capital/service";
import { lock } from "../db/locks";
import type { Tx } from "../db/tx";
import { insert, update } from "../db/write";
import { UserError } from "../errors";
import * as investors from "../investors/service";
import { toDbPaise, toRupees } from "../money";

/**
 * Cars and their funding. Amounts going in are integer paise; amounts coming out are rupees.
 * Every writer locks the car, then the parties; the gateway then locks company capital.
 */

export interface CarInput {
  reg_no?: string | null;
  make?: string | null;
  model?: string | null;
  year?: number | null;
  purchase_price: number;
  expected_price?: number | null;
  /** Absent or null = today in India. */
  purchased_on?: string | null;
}

/** `cash` and `bank` split the amount; absent = all cash. */
export interface FundingInput extends Split {
  party_id: string;
  amount: number;
}

export interface ContributionInput extends FundingInput {
  car_id: string;
  /** Absent or null = today in India. */
  date?: string | null;
}

export interface ContributionUpdate extends Split {
  id: string;
  amount: number;
}

export interface ExpenseInput extends Split {
  car_id: string;
  paid_by_party_id: string;
  category: string;
  amount: number;
  /** Absent or null = today in India. */
  date?: string | null;
  note?: string | null;
}

export interface ExpenseUpdate extends Split {
  id: string;
  amount: number;
  /** Absent or null = keep. */
  category?: string | null;
  /** Always replaces the stored note. */
  note?: string | null;
}

export interface AddCarData {
  company: { id: string; name: string };
  investors: InvestorFreeBalance[];
}

export interface CarPageData {
  car: Car;
  /** Live rows, newest date first. */
  contributions: CarContribution[];
  expenses: CarExpense[];
  capitalSummary: CapitalSummaryRow[];
  /** All money in the car, in place of the 1-rupee sale preview. */
  totalCost: number;
  company: Party;
  investors: InvestorFreeBalance[];
  /** Investors with a live contribution in this car, at any balance: they may pay its expenses. */
  expensePayers: InvestorFreeBalance[];
  sale: CarSale | null;
  /** Of the sale's current version. */
  saleShares: CarSaleShare[];
}

type Row = Document & { _id: string };

/** What Postgres said when `select ... into strict` found nothing. */
const noRows = () => new UserError("query returned no rows");

/** The row that is not removed, or the error above. */
export async function live({ db, session }: Reader, collection: string, id: string): Promise<Row> {
  const row = await db
    .collection<Row>(collection)
    .findOne({ _id: id, deleted_at: null }, { session });
  if (!row) throw noRows();
  return row;
}

export async function company({ db, session }: Reader): Promise<Row> {
  const row = await db
    .collection<Row>("parties")
    .findOne({ kind: "company", deleted_at: null }, { session });
  if (!row) throw noRows();
  return row;
}

function positive(amount: number, message = "amount must be positive") {
  if (!(amount > 0)) throw new UserError(message);
}

const dbPaise = (paise: number | null | undefined) => (paise == null ? null : toDbPaise(paise));

/** An investor cannot put in more than is free; company money is checked against capital. */
async function checkFree(tx: Tx, party: Row, extra: number) {
  if (party.kind !== "investor") return;
  const free = await investors.freeBalance(tx, party._id);
  if (extra > free) {
    throw new UserError(`${party.name} has only ₹${toRupees(free).toFixed(2)} free`);
  }
}

/** An investor's balances before a write, or null for the company. Lock the party first. */
const accountsBefore = async (tx: Tx, party: Row) =>
  party.kind === "investor" ? investors.accounts(tx, party._id) : null;

/** After the write: neither account of an investor may be taken below 0. */
async function checkAfter(tx: Tx, party: Row, before: investors.Accounts | null) {
  if (before) await investors.checkAccounts(tx, party, before);
}

/** Returns the new car's id. */
export async function create(tx: Tx, car: CarInput, funding: FundingInput[]): Promise<string> {
  const price = car.purchase_price;
  positive(price, "purchase_price must be positive");
  if (car.expected_price != null && !(car.expected_price > 0)) throw new UserError(AMOUNT_ERROR);
  await company(tx);
  await lock(tx, { parties: funding.map((row) => row.party_id) });

  let total = 0;
  let hasInvestor = false;
  const listed = new Set<string>();
  const held: [Row, investors.Accounts | null][] = [];
  for (const row of funding) {
    positive(row.amount, "each funding amount must be positive");
    const party = await live(tx, "parties", row.party_id);
    if (party.kind === "investor") hasInvestor = true;
    // The free check is per row, so a party may have only one.
    if (listed.has(row.party_id)) {
      throw new UserError(`${party.name} is listed more than once in the funding`);
    }
    listed.add(row.party_id);
    await checkFree(tx, party, row.amount);
    held.push([party, await accountsBefore(tx, party)]);
    total += row.amount;
  }
  if (total !== price) {
    const text = (paise: number) => toRupees(paise).toFixed(2);
    throw new UserError(`funding (₹${text(total)}) must equal purchase price (₹${text(price)})`);
  }

  const date = car.purchased_on ?? todayIST(tx.now);
  const { _id } = await insert(tx, "cars", {
    kind: hasInvestor ? "investor_funded" : "company_owned",
    reg_no: car.reg_no ?? null,
    make: car.make ?? null,
    model: car.model ?? null,
    year: car.year ?? null,
    purchase_price: toDbPaise(price),
    expected_price: dbPaise(car.expected_price),
    status: "Available",
    purchased_on: date,
  });
  for (const row of funding) {
    await insert(tx, "car_contributions", {
      car_id: _id,
      party_id: row.party_id,
      amount: toDbPaise(row.amount),
      date,
      cash_amount: dbPaise(row.cash),
      bank_amount: dbPaise(row.bank),
    });
  }
  for (const [party, before] of held) await checkAfter(tx, party, before);
  return _id;
}

/** The live car of a new contribution or expense; a sold one takes neither. */
async function openCar(tx: Tx, carId: string, what: "contribution" | "expense"): Promise<Row> {
  const car = await live(tx, "cars", carId);
  if (car.status === "Sold") throw new UserError(`cannot add ${what} to a sold car`);
  return car;
}

/** Lock and read the party of a new row. */
async function payingParty(tx: Tx, partyId: string): Promise<Row> {
  await lock(tx, { parties: [partyId] });
  return live(tx, "parties", partyId);
}

/** An investor pays a car's expenses only with a live contribution in that car. */
async function checkInCar(tx: Tx, party: Row, carId: string) {
  if (party.kind !== "investor") return;
  const contribution = await tx.db
    .collection("car_contributions")
    .findOne({ car_id: carId, party_id: party._id, deleted_at: null }, { session: tx.session });
  if (!contribution) {
    throw new UserError(
      `${party.name} has no money in this car. Only the company and this car's investors can pay its expenses.`
    );
  }
}

async function markInvestorFunded(tx: Tx, car: Row, party: Row) {
  if (party.kind === "investor" && car.kind === "company_owned") {
    await update(tx, "cars", car._id, { kind: "investor_funded" });
  }
}

/** Returns the new row's id. */
export async function addContribution(tx: Tx, input: ContributionInput): Promise<string> {
  const { car_id, party_id, amount } = input;
  await lock(tx, { car: car_id });
  positive(amount);
  const car = await openCar(tx, car_id, "contribution");
  const party = await payingParty(tx, party_id);
  await checkFree(tx, party, amount);
  const before = await accountsBefore(tx, party);

  const { _id } = await insert(tx, "car_contributions", {
    car_id,
    party_id,
    amount: toDbPaise(amount),
    date: input.date ?? todayIST(tx.now),
    cash_amount: dbPaise(input.cash),
    bank_amount: dbPaise(input.bank),
  });
  await checkAfter(tx, party, before);
  await markInvestorFunded(tx, car, party);
  return _id;
}

/** Returns the new row's id. */
export async function addExpense(tx: Tx, input: ExpenseInput): Promise<string> {
  const { car_id, paid_by_party_id, amount } = input;
  await lock(tx, { car: car_id });
  positive(amount);
  const category = input.category?.trim();
  if (!category) throw new UserError("category is required");
  const car = await openCar(tx, car_id, "expense");
  const party = await payingParty(tx, paid_by_party_id);
  await checkInCar(tx, party, car_id);
  await checkFree(tx, party, amount);
  const before = await accountsBefore(tx, party);

  const { _id } = await insert(tx, "car_expenses", {
    car_id,
    paid_by_party_id,
    category,
    amount: toDbPaise(amount),
    date: input.date ?? todayIST(tx.now),
    note: input.note ?? null,
    cash_amount: dbPaise(input.cash),
    bank_amount: dbPaise(input.bank),
  });
  await checkAfter(tx, party, before);
  await markInvestorFunded(tx, car, party);
  return _id;
}

type FundingRows = "car_contributions" | "car_expenses";

/** Lock the car of an existing row. */
async function lockCarOf(tx: Tx, collection: FundingRows, id: string) {
  const { db, session } = tx;
  const row = await db.collection<Row>(collection).findOne({ _id: id }, { session });
  if (row) await lock(tx, { car: row.car_id });
}

/** The live row and car of an edit or removal. */
async function openRow(tx: Tx, collection: FundingRows, id: string, blocked: string) {
  const row = await live(tx, collection, id);
  const car = await live(tx, "cars", row.car_id);
  if (car.status === "Sold") throw new UserError(blocked);
  return { row, car };
}

/**
 * The amount and split of an edit: only the increase needs to be free. Also returns the
 * party and its balances before the write.
 */
async function changedMoney(
  tx: Tx,
  partyId: string,
  stored: number,
  { amount, cash, bank }: ContributionUpdate | ExpenseUpdate
) {
  await lock(tx, { parties: [partyId] });
  const party = await live(tx, "parties", partyId);
  if (amount > stored) await checkFree(tx, party, amount - stored);
  const before = await accountsBefore(tx, party);

  // A typed split is always checked; none keeps the stored one.
  let money: Document = { amount: toDbPaise(amount) };
  if (cash != null || bank != null) {
    split(amount, { cash, bank });
    money = { ...money, cash_amount: dbPaise(cash), bank_amount: dbPaise(bank) };
  }
  return { money, party, before };
}

export async function updateContribution(tx: Tx, input: ContributionUpdate): Promise<void> {
  await lockCarOf(tx, "car_contributions", input.id);
  positive(input.amount);
  const { row } = await openRow(
    tx,
    "car_contributions",
    input.id,
    "cannot modify contribution on a sold car"
  );
  const { money, party, before } = await changedMoney(tx, row.party_id, row.amount, input);
  await update(tx, "car_contributions", input.id, money);
  await checkAfter(tx, party, before);
}

export async function updateExpense(tx: Tx, input: ExpenseUpdate): Promise<void> {
  await lockCarOf(tx, "car_expenses", input.id);
  positive(input.amount);
  const { row } = await openRow(
    tx,
    "car_expenses",
    input.id,
    "cannot modify expense on a sold car"
  );
  const { money, party, before } = await changedMoney(
    tx,
    row.paid_by_party_id,
    row.amount,
    input
  );
  await update(tx, "car_expenses", input.id, {
    ...money,
    category: input.category ?? row.category,
    note: input.note ?? null,
  });
  await checkAfter(tx, party, before);
}

/** Whether a live contribution or expense of this car is an investor's. */
async function hasInvestorMoney({ db, session }: Tx, carId: string): Promise<boolean> {
  const investorIds = (
    await db
      .collection<Row>("parties")
      .find({ kind: "investor" }, { session, projection: { _id: 1 } })
      .toArray()
  ).map((party) => party._id);
  const any = async (collection: FundingRows, field: string) =>
    (await db
      .collection(collection)
      .findOne(
        { car_id: carId, deleted_at: null, [field]: { $in: investorIds } },
        { session }
      )) !== null;
  return (
    (await any("car_contributions", "party_id")) ||
    (await any("car_expenses", "paid_by_party_id"))
  );
}

export async function removeContribution(tx: Tx, id: string): Promise<void> {
  await lockCarOf(tx, "car_contributions", id);
  const { row, car } = await openRow(
    tx,
    "car_contributions",
    id,
    "cannot remove contribution from a sold car"
  );
  // The removal raises the party's free balance.
  await lock(tx, { parties: [row.party_id] });
  await update(tx, "car_contributions", id, { deleted_at: tx.now });

  if (car.kind === "investor_funded" && !(await hasInvestorMoney(tx, car._id))) {
    await update(tx, "cars", car._id, { kind: "company_owned" });
  }
}

/** `cars.kind` is not recomputed here, as in the SQL. */
export async function removeExpense(tx: Tx, id: string): Promise<void> {
  await lockCarOf(tx, "car_expenses", id);
  const { row } = await openRow(tx, "car_expenses", id, "cannot remove expense from a sold car");
  await lock(tx, { parties: [row.paid_by_party_id] });
  await update(tx, "car_expenses", id, { deleted_at: tx.now });
}

/** Live rows of one car, newest date first. */
function carRows({ db, session }: Reader, collection: FundingRows, carId: string) {
  return db
    .collection<Row>(collection)
    .find({ car_id: carId, deleted_at: null }, { session })
    .sort({ date: -1, created_at: -1 })
    .toArray();
}

/**
 * The money of each party in the car, in paise: company first, then investors by name.
 */
export async function capitalRows(reader: Reader, carId: string) {
  const contributions = await carRows(reader, "car_contributions", carId);
  const expenses = await carRows(reader, "car_expenses", carId);

  const totals = new Map<string, { contributions: number; expenses: number }>();
  const add = (partyId: string, field: "contributions" | "expenses", amount: number) => {
    const sums = totals.get(partyId) ?? { contributions: 0, expenses: 0 };
    sums[field] += amount;
    totals.set(partyId, sums);
  };
  for (const row of contributions) add(row.party_id, "contributions", row.amount);
  for (const row of expenses) add(row.paid_by_party_id, "expenses", row.amount);

  const parties = await reader.db
    .collection<Row>("parties")
    .find({ _id: { $in: [...totals.keys()] }, deleted_at: null }, { session: reader.session })
    .toArray();
  parties.sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, "en-IN"));

  return parties.map((party) => ({ party, ...totals.get(party._id)! }));
}

/** One row per party with money in the car. */
export async function capitalSummary(
  reader: Reader,
  carId: string
): Promise<CapitalSummaryRow[]> {
  return (await capitalRows(reader, carId)).map(({ party, contributions, expenses }) => ({
    party_id: party._id,
    party_name: party.name,
    party_kind: party.kind,
    contributions: toRupees(contributions),
    expenses: toRupees(expenses),
    total_capital: toRupees(contributions + expenses),
  }));
}

const rupeesOrNull = (paise: number | null) => (paise == null ? null : toRupees(paise));

const toCar = (row: Row): Car => ({
  id: row._id,
  kind: row.kind,
  reg_no: row.reg_no,
  make: row.make,
  model: row.model,
  year: row.year,
  purchase_price: toRupees(row.purchase_price),
  expected_price: rupeesOrNull(row.expected_price),
  status: row.status,
  purchased_on: row.purchased_on,
  created_at: row.created_at.toISOString(),
  deleted_at: null,
});

/** The fields contributions and expenses share. An investor row without a split is bank. */
function moneyFields(row: Row, investor: boolean) {
  const unsplit = investor && row.cash_amount == null && row.bank_amount == null;
  return {
    id: row._id,
    car_id: row.car_id,
    amount: toRupees(row.amount),
    cash_amount: unsplit ? 0 : rupeesOrNull(row.cash_amount),
    bank_amount: rupeesOrNull(unsplit ? row.amount : row.bank_amount),
    date: row.date,
    created_at: row.created_at.toISOString(),
    deleted_at: null,
  };
}

/** Live cars, newest first. */
export async function list({ db, session }: Reader): Promise<Car[]> {
  const rows = await db
    .collection<Row>("cars")
    .find({ deleted_at: null }, { session })
    .sort({ created_at: -1 })
    .toArray();
  return rows.map(toCar);
}

/** What the add-car form needs. */
export async function addCarData(reader: Reader): Promise<AddCarData> {
  const { _id, name } = await company(reader);
  return { company: { id: _id, name }, investors: await investors.freeBalances(reader) };
}

/**
 * What each investor with money in a sold car got back, signed paise: capital plus the
 * sale's shares. `cash` is what the sale stores (none on an old sale), `bank` the rest.
 */
export async function saleReturns(reader: Reader, sale: Document & { _id: string }) {
  const { db, session } = reader;
  const posted = await db
    .collection("ledger_entries")
    .find({ car_id: sale.car_id, ref: sale._id, deleted_at: null }, { session })
    .toArray();
  const stored = new Map<string, number>(
    ((sale.investor_returns ?? []) as { party_id: string; cash: number }[]).map((row) => [
      row.party_id,
      row.cash,
    ])
  );

  return (await capitalRows(reader, sale.car_id))
    .filter(({ party }) => party.kind === "investor")
    .map(({ party, contributions, expenses }) => {
      const amount = posted
        .filter((row) => row.party_id === party._id)
        .reduce((sum, row) => sum + row.amount, contributions + expenses);
      const cash = stored.get(party._id) ?? 0;
      return { party_id: party._id, amount, cash, bank: amount - cash };
    });
}

/** The live sale of a car and the shares of its current version. */
async function saleOf(reader: Reader, carId: string) {
  const { db, session } = reader;
  const row = await db
    .collection<Row>("car_sales")
    .findOne({ car_id: carId, deleted_at: null }, { session });
  if (!row) return { sale: null, saleShares: [] };

  const shares = await db
    .collection<Row>("car_sale_shares")
    .find({ sale_id: row._id, version: row.version }, { session })
    .toArray();
  const sale: CarSale = {
    id: row._id,
    car_id: row.car_id,
    sale_price: toRupees(row.sale_price),
    sold_on: row.sold_on,
    buyer: row.buyer,
    return_cash: rupeesOrNull(row.return_cash),
    return_bank: rupeesOrNull(row.return_bank),
    investor_returns: (await saleReturns(reader, row)).map(({ party_id, cash, bank }) => ({
      party_id,
      cash: toRupees(cash),
      bank: toRupees(bank),
    })),
    version: row.version,
    entry_date: row.entry_date,
    created_at: row.created_at.toISOString(),
    deleted_at: null,
  };
  const saleShares: CarSaleShare[] = shares.map((share) => ({
    id: share._id,
    sale_id: share.sale_id,
    party_id: share.party_id,
    amount: toRupees(share.amount),
    version: share.version,
    created_at: share.created_at.toISOString(),
  }));
  return { sale, saleShares };
}

/** What `/cars/[id]` needs; null for a removed or unknown car. */
export async function carPage(reader: Reader, carId: string): Promise<CarPageData | null> {
  const car = await reader.db
    .collection<Row>("cars")
    .findOne({ _id: carId, deleted_at: null }, { session: reader.session });
  if (!car) return null;

  const contributions = await carRows(reader, "car_contributions", carId);
  const expenses = await carRows(reader, "car_expenses", carId);
  const owner = await company(reader);
  const inCar = new Set(contributions.map((row) => row.party_id));
  const positions = await investors.positions(reader);

  return {
    car: toCar(car),
    contributions: contributions.map((row) => ({
      ...moneyFields(row, row.party_id !== owner._id),
      party_id: row.party_id,
    })),
    expenses: expenses.map((row) => ({
      ...moneyFields(row, row.paid_by_party_id !== owner._id),
      paid_by_party_id: row.paid_by_party_id,
      category: row.category,
      note: row.note,
    })),
    capitalSummary: await capitalSummary(reader, carId),
    totalCost: toRupees([...contributions, ...expenses].reduce((sum, row) => sum + row.amount, 0)),
    company: {
      id: owner._id,
      kind: "company",
      name: owner.name,
      phone: owner.phone ?? null,
      notes: owner.notes ?? null,
      created_at: owner.created_at.toISOString(),
      deleted_at: null,
    },
    investors: await investors.freeBalances(reader),
    expensePayers: positions
      .filter((row) => inCar.has(row.party_id))
      .map(({ party_id, party_name, free_balance, cash, bank }) => ({
        party_id,
        party_name,
        free_balance,
        cash,
        bank,
      })),
    ...(await saleOf(reader, carId)),
  };
}
