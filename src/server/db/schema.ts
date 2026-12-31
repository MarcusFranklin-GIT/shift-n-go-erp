import "server-only";

import { randomUUID } from "node:crypto";
import type { CollectionInfo, Db, Document, IndexDescription } from "mongodb";

/**
 * Every collection, validator and index. Change the schema here, then run `pnpm db:setup`.
 * Money is int64 paise ("long"), ids are UUID strings, business dates are "YYYY-MM-DD".
 */

// --- field types -------------------------------------------------------------

type Rule = Document;

/** numeric(14,2) in paise. */
const MAX_PAISE = 99_999_999_999_999;

const nullable = (rule: Rule): Rule => ({
  ...rule,
  bsonType: [rule.bsonType as string, "null"].flat(),
  ...(rule.enum ? { enum: [...(rule.enum as unknown[]), null] } : {}),
});

const text: Rule = { bsonType: "string" };
const textOrNull = nullable(text);
const bool: Rule = { bsonType: "bool" };
const oneOf = (...values: string[]): Rule => ({ bsonType: "string", enum: values });
const int = (min?: number, max?: number): Rule => ({
  bsonType: "int",
  ...(min === undefined ? {} : { minimum: min }),
  ...(max === undefined ? {} : { maximum: max }),
});
/** Counters moved by $inc: int until they outgrow it. */
const counter: Rule = { bsonType: ["int", "long"], minimum: 0 };
const money = (min = -MAX_PAISE): Rule => ({ bsonType: "long", minimum: min, maximum: MAX_PAISE });
const positive = money(1);
const notNegative = money(0);
const uuid: Rule = {
  bsonType: "string",
  pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$",
};
const uuidOrNull = nullable(uuid);
/** The shape only; the write gateway also checks that the date exists. */
export const DAY_PATTERN = "^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$";
const day: Rule = { bsonType: "string", pattern: DAY_PATTERN };
const time: Rule = { bsonType: "date" };
const timeOrNull = nullable(time);
const objectOrNull: Rule = { bsonType: ["object", "null"] };

const stamps = { created_at: time, updated_at: time, deleted_at: timeOrNull };

// --- cross-field checks ($expr) ----------------------------------------------

const isNull = (field: string): Rule => ({ $eq: [`$${field}`, null] });

/** Both null or both set (the amounts' own minimum keeps them >= 0). */
const bothOrNeither = (a: string, b: string): Rule => ({ $eq: [isNull(a), isNull(b)] });

const split = { cash_amount: nullable(notNegative), bank_amount: nullable(notNegative) };
const splitCheck = bothOrNeither("cash_amount", "bank_amount");

const capitalSplitCheck: Rule = {
  $or: [
    {
      $and: [
        { $eq: ["$amount", 0] },
        { $ne: ["$bank_amount", 0] },
        { $in: ["$category", ["transfer", "reversal"]] },
      ],
    },
    {
      $and: [
        { $gt: ["$amount", 0] },
        { $gte: ["$bank_amount", 0] },
        { $lte: ["$bank_amount", "$amount"] },
      ],
    },
    {
      $and: [
        { $lt: ["$amount", 0] },
        { $gte: ["$bank_amount", "$amount"] },
        { $lte: ["$bank_amount", 0] },
      ],
    },
  ],
};

/** Stored copies of what Postgres generated. */
const capitalDerivedCheck: Rule = {
  $and: [
    { $eq: ["$cash_amount", { $subtract: ["$amount", "$bank_amount"] }] },
    {
      $eq: [
        "$direction",
        {
          $switch: {
            branches: [
              { case: { $gt: ["$amount", 0] }, then: "in" },
              { case: { $lt: ["$amount", 0] }, then: "out" },
            ],
            default: "transfer",
          },
        },
      ],
    },
  ],
};

const capitalReasonCheck: Rule = {
  $switch: {
    branches: [
      {
        case: { $eq: ["$category", "deposit"] },
        then: { $in: ["$reason", ["owner_funds", "bank_loan", "other"]] },
      },
      {
        case: { $eq: ["$category", "withdrawal"] },
        then: { $in: ["$reason", ["salary", "other"]] },
      },
    ],
    default: isNull("reason"),
  },
};

/** `cash_amount` is the cash part of `amount`; absent = 0. Only investor money has one. */
const ledgerCash: Rule = { $ifNull: ["$cash_amount", 0] };
const ledgerCashCheck: Rule = {
  $switch: {
    branches: [
      {
        case: { $eq: ["$type", "transfer"] },
        then: { $and: [{ $eq: ["$amount", 0] }, { $ne: [ledgerCash, 0] }] },
      },
      {
        case: { $in: ["$type", ["deposit", "withdrawal", "holding_charge_return"]] },
        then: {
          $and: [
            { $gte: [ledgerCash, { $min: [0, "$amount"] }] },
            { $lte: [ledgerCash, { $max: [0, "$amount"] }] },
          ],
        },
      },
    ],
    default: { $eq: [ledgerCash, 0] },
  },
};

/** What each investor got back (signed) from a sale, as cash and bank. */
const investorReturns: Rule = {
  bsonType: "array",
  items: {
    bsonType: "object",
    additionalProperties: false,
    required: ["party_id", "cash", "bank"],
    properties: { party_id: uuid, cash: money(), bank: money() },
  },
};
const opposite = (a: "$gt" | "$lt", b: "$gt" | "$lt"): Rule => ({
  $and: [{ [a]: ["$$row.cash", 0] }, { [b]: ["$$row.bank", 0] }],
});
/** The cash and bank of one investor never point opposite ways. */
const returnSignsCheck: Rule = {
  $allElementsTrue: [
    {
      $map: {
        input: { $ifNull: ["$investor_returns", []] },
        as: "row",
        in: { $not: [{ $or: [opposite("$gt", "$lt"), opposite("$lt", "$gt")] }] },
      },
    },
  ],
};

/** What approval freezes on a statement (paise); absent on statements approved before it. */
const statementSnapshot: Rule = {
  bsonType: "object",
  additionalProperties: false,
  required: ["deposited", "withdrawn", "profit", "holding_returned", "in_cars", "cars"],
  properties: {
    deposited: money(),
    withdrawn: money(),
    profit: money(),
    holding_returned: money(),
    in_cars: money(),
    cars: {
      bsonType: "array",
      items: {
        bsonType: "object",
        additionalProperties: false,
        required: ["car_id", "name", "reg_no", "state", "sold_on", "invested", "profit"],
        properties: {
          car_id: uuid,
          name: text,
          reg_no: textOrNull,
          state: oneOf("sold", "adjusted", "in_stock"),
          sold_on: nullable(day),
          invested: nullable(money()),
          profit: nullable(money()),
        },
      },
    },
  },
};

/**
 * An entry with a `car_id` is that car's holding charge: money to receive, and only such a
 * settled one can name the investor who received it. A missing field is not null in `$expr`.
 */
const holdingChargeChecks: Rule[] = [
  {
    $or: [
      { $eq: [{ $ifNull: ["$car_id", null] }, null] },
      { $eq: ["$direction", "receivable"] },
    ],
  },
  {
    $or: [
      { $eq: [{ $ifNull: ["$received_by_party_id", null] }, null] },
      { $and: ["$settled", { $ne: [{ $ifNull: ["$car_id", null] }, null] }] },
    ],
  },
];

const psSoldCheck: Rule = {
  $cond: [
    { $eq: ["$status", "Sold"] },
    {
      $and: [
        { $not: [isNull("final_price")] },
        { $not: [isNull("sold_on")] },
        { $not: [isNull("owner_paid")] },
        { $lte: ["$owner_paid", "$final_price"] },
      ],
    },
    { $and: [isNull("final_price"), isNull("sold_on"), isNull("owner_paid")] },
  ],
};

// --- collections -------------------------------------------------------------

/**
 * append  : the app may only find and insert (ledgers and history).
 * write   : find, insert, update. Rows are soft-deleted, never removed.
 * read    : find only.
 * auth    : better-auth's own collections, which must also remove (sign-out, expiry).
 */
export type Access = "append" | "write" | "read" | "auth";

export interface CollectionSpec {
  access: Access;
  validator?: Document;
  indexes?: IndexDescription[];
}

/** Strict object: every listed field is required (nulls stored), nothing else allowed. */
function strict(
  fields: Record<string, Rule>,
  { id = uuid, checks = [] as Rule[], optional = {} as Record<string, Rule> } = {}
): Document {
  const schema = {
    bsonType: "object",
    additionalProperties: false,
    required: ["_id", ...Object.keys(fields)],
    properties: { _id: id, ...fields, ...optional },
  };
  return checks.length ? { $jsonSchema: schema, $expr: { $and: checks } } : { $jsonSchema: schema };
}

/** Bumped to make concurrent writers on the same row conflict. */
const lockable = { optional: { lock_v: counter } };

const index = (key: Record<string, 1>, options: Omit<IndexDescription, "key"> = {}) => ({
  key,
  ...options,
});

const live = { deleted_at: { $type: "null" } };

export const COLLECTIONS: Record<string, CollectionSpec> = {
  app_owner: {
    access: "read",
    validator: strict({ user_id: text, created_at: time }, { id: oneOf("owner") }),
  },
  audit_log: {
    access: "append",
    validator: strict({
      table_name: text,
      row_id: text, // "owner" for app_owner, a UUID elsewhere
      action: oneOf("INSERT", "UPDATE", "DELETE"),
      old_data: objectOrNull,
      new_data: objectOrNull,
      changed_by: textOrNull,
      changed_at: time,
    }),
    indexes: [index({ table_name: 1, row_id: 1 })],
  },
  parties: {
    access: "write",
    validator: strict(
      {
        kind: oneOf("company", "investor"),
        name: text,
        phone: textOrNull,
        notes: textOrNull,
        ...stamps,
      },
      lockable
    ),
    indexes: [
      index(
        { kind: 1 },
        { name: "one_company", unique: true, partialFilterExpression: { kind: "company", ...live } }
      ),
    ],
  },
  cars: {
    access: "write",
    validator: strict(
      {
        kind: oneOf("company_owned", "investor_funded"),
        reg_no: textOrNull,
        make: textOrNull,
        model: textOrNull,
        year: nullable(int()),
        purchase_price: positive,
        status: oneOf("Available", "Reserved", "Sold"),
        purchased_on: day,
        ...stamps,
      },
      // expected_price: legacy, no longer written.
      { optional: { ...lockable.optional, expected_price: nullable(positive) } }
    ),
  },
  car_contributions: {
    access: "write",
    validator: strict(
      { car_id: uuid, party_id: uuid, amount: positive, ...split, date: day, ...stamps },
      { checks: [splitCheck] }
    ),
    indexes: [index({ car_id: 1 }), index({ party_id: 1 })],
  },
  car_expenses: {
    access: "write",
    validator: strict(
      {
        car_id: uuid,
        paid_by_party_id: uuid,
        category: text,
        amount: positive,
        ...split,
        date: day,
        note: textOrNull,
        ...stamps,
      },
      { checks: [splitCheck] }
    ),
    indexes: [index({ car_id: 1 }), index({ paid_by_party_id: 1 })],
  },
  car_sales: {
    access: "write",
    validator: strict(
      {
        car_id: uuid,
        sale_price: positive,
        sold_on: day,
        buyer: textOrNull,
        version: int(),
        return_cash: nullable(notNegative),
        return_bank: nullable(notNegative),
        entry_date: nullable(day),
        ...stamps,
      },
      {
        checks: [bothOrNeither("return_cash", "return_bank"), returnSignsCheck],
        optional: { investor_returns: investorReturns },
      }
    ),
    indexes: [
      index(
        { car_id: 1 },
        { name: "one_active_sale", unique: true, partialFilterExpression: live }
      ),
    ],
  },
  car_sale_shares: {
    access: "append",
    validator: strict({
      sale_id: uuid,
      party_id: uuid,
      amount: notNegative,
      version: int(),
      created_at: time,
    }),
    indexes: [index({ sale_id: 1, version: 1 })],
  },
  ledger_entries: {
    access: "append",
    validator: strict(
      {
        party_id: uuid,
        car_id: uuidOrNull,
        type: oneOf(
          "capital_in",
          "capital_return",
          "profit_share",
          "loss_share",
          "loss_absorbed",
          "payout",
          "reinvest",
          "confidential",
          "deposit",
          "withdrawal",
          "transfer",
          "holding_charge_return"
        ),
        amount: money(),
        date: day,
        ref: textOrNull,
        line_no: int(0), // order of rows written by one transaction
        ...stamps,
      },
      { optional: { cash_amount: money() }, checks: [ledgerCashCheck] }
    ),
    indexes: [
      index({ party_id: 1, date: 1, created_at: 1 }),
      index({ car_id: 1 }),
      index({ ref: 1 }),
    ],
  },
  statements: {
    access: "write",
    validator: strict(
      {
        party_id: uuid,
        period_from: day,
        period_to: day,
        status: oneOf("draft", "approved"),
        file_path: textOrNull,
        approved_at: timeOrNull,
        opening_total_capital: nullable(money()),
        closing_total_capital: nullable(money()),
        ...stamps,
      },
      {
        checks: [{ $gte: ["$period_to", "$period_from"] }],
        optional: { snapshot: statementSnapshot },
      }
    ),
    indexes: [index({ party_id: 1, status: 1, period_to: 1 })],
  },
  statement_lines: {
    access: "append",
    validator: strict(
      {
        statement_id: uuid,
        date: day,
        type: text,
        car_id: uuidOrNull,
        description: textOrNull,
        amount: money(),
        created_at: time,
      },
      { optional: { line_no: int(0) } } // ledger order within one date
    ),
    indexes: [index({ statement_id: 1 })],
  },
  capital_entries: {
    access: "append",
    validator: strict(
      {
        seq: counter,
        entry_date: day,
        amount: money(),
        bank_amount: money(),
        cash_amount: money(),
        direction: oneOf("in", "out", "transfer"),
        category: oneOf(
          "deposit",
          "withdrawal",
          "car_purchase",
          "car_expense",
          "car_sale_return",
          "commission",
          "park_sell",
          "receivable",
          "payable",
          "office_expense",
          "reversal",
          "transfer"
        ),
        reason: textOrNull, // allowed values depend on category, see the check
        counterparty: textOrNull,
        source_table: nullable(
          oneOf(
            "car_contributions",
            "car_expenses",
            "car_sales",
            "commissions",
            "ps_cars",
            "receivables_payables",
            "office_expenses"
          )
        ),
        source_id: uuidOrNull,
        source_label: text,
        link_path: textOrNull,
        corrects_entry_id: uuidOrNull,
        note: textOrNull,
        created_at: time,
        created_by: textOrNull,
      },
      { checks: [capitalSplitCheck, capitalDerivedCheck, capitalReasonCheck] }
    ),
    indexes: [
      index({ seq: 1 }, { unique: true }),
      index({ source_table: 1, source_id: 1 }),
      index({ category: 1 }),
      index({ entry_date: 1 }),
      index({ corrects_entry_id: 1 }),
    ],
  },
  ps_cars: {
    access: "write",
    validator: strict(
      {
        owner_name: text,
        owner_phone: textOrNull,
        status: oneOf("Available", "Reserved", "Sold", "Unavailable"),
        final_price: nullable(positive),
        owner_paid: nullable(positive),
        sold_on: nullable(day),
        ...split,
        ...stamps,
      },
      {
        optional: {
          // Car details: older listings lack them.
          make: textOrNull,
          model: textOrNull,
          year: nullable(int()),
          reg_no: textOrNull,
          // Legacy, no longer written.
          owner_price: nullable(positive),
          expected_price: nullable(positive),
        },
        checks: [psSoldCheck, splitCheck],
      }
    ),
  },
  commissions: {
    access: "write",
    validator: strict(
      {
        kind: oneOf("car_deal_buyer", "car_deal_seller", "loan"),
        car_id: uuidOrNull,
        description: textOrNull,
        amount: positive,
        ...split,
        received_on: day,
        ...stamps,
      },
      { checks: [splitCheck] }
    ),
  },
  office_expense_templates: {
    access: "write",
    validator: strict({
      name: text,
      amount: positive,
      day_of_month: int(1, 31),
      active: bool,
      ...stamps,
    }),
  },
  office_expenses: {
    access: "write",
    validator: strict(
      {
        template_id: uuidOrNull,
        name: text,
        amount: positive,
        due_on: day,
        paid: bool,
        paid_on: nullable(day),
        ...split,
        ...stamps,
      },
      // Optional, so expenses saved without them can still be updated.
      { optional: { paid_to: textOrNull, description: textOrNull }, checks: [splitCheck] }
    ),
    indexes: [index({ template_id: 1, due_on: 1 })],
  },
  receivables_payables: {
    access: "write",
    validator: strict(
      {
        direction: oneOf("receivable", "payable"),
        counterparty: text,
        description: textOrNull,
        amount: positive,
        due_on: nullable(day),
        settled: bool,
        settled_on: nullable(day),
        ...split,
        ...stamps,
      },
      {
        optional: { car_id: uuid, received_by_party_id: uuidOrNull },
        checks: [splitCheck, ...holdingChargeChecks],
      }
    ),
    indexes: [
      index(
        { car_id: 1 },
        {
          name: "one_holding_charge",
          unique: true,
          partialFilterExpression: { car_id: { $type: "string" }, ...live },
        }
      ),
    ],
  },
  confidential_profits: {
    access: "write",
    validator: strict({
      car_id: uuidOrNull,
      amount: positive,
      date: day,
      note: textOrNull,
      account: oneOf("cash", "bank"),
      ...stamps,
    }),
  },
  locks: {
    access: "write",
    validator: strict({ seq: counter, lock_v: counter }, { id: oneOf("company_capital") }),
  },

  // better-auth owns the shape of these (no validator); their indexes are declared here for db:setup.
  user: { access: "auth", indexes: [index({ email: 1 }, { unique: true })] },
  session: {
    access: "auth",
    indexes: [
      index({ token: 1 }, { unique: true }),
      index({ userId: 1 }),
      index({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    ],
  },
  account: {
    access: "auth",
    indexes: [index({ userId: 1 }), index({ providerId: 1, accountId: 1 }, { unique: true })],
  },
  verification: {
    access: "auth",
    indexes: [index({ identifier: 1 }), index({ expiresAt: 1 }, { expireAfterSeconds: 0 })],
  },
  rateLimit: { access: "auth", indexes: [index({ key: 1 }, { unique: true })] },
};

// --- apply -------------------------------------------------------------------

/** Create or update collections, validators and indexes, and the two fixed rows. Repeatable. */
export async function applySchema(db: Db): Promise<void> {
  const existing = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      (c: Pick<CollectionInfo, "name">) => c.name
    )
  );

  for (const [name, spec] of Object.entries(COLLECTIONS)) {
    const options = spec.validator
      ? { validator: spec.validator, validationLevel: "strict", validationAction: "error" }
      : {};
    if (!existing.has(name)) await db.createCollection(name, options);
    else if (spec.validator) await db.command({ collMod: name, ...options });
    if (spec.indexes) await db.collection(name).createIndexes(spec.indexes);
  }

  const now = new Date();
  await db.collection<{ _id: string }>("parties").updateOne(
    { kind: "company", deleted_at: null },
    {
      $setOnInsert: {
        _id: randomUUID(),
        name: "Shift N GO",
        phone: null,
        notes: null,
        created_at: now,
        updated_at: now,
      },
    },
    { upsert: true }
  );
  await db
    .collection<{ _id: string }>("locks")
    .updateOne(
      { _id: "company_capital" },
      { $setOnInsert: { seq: 0, lock_v: 0 } },
      { upsert: true }
    );
}

// --- app role ----------------------------------------------------------------

export const APP_ROLE = "shiftngo_app";

const ACTIONS: Record<Access, string[]> = {
  append: ["find", "insert"],
  write: ["find", "insert", "update"],
  read: ["find"],
  auth: ["find", "insert", "update", "remove"],
};

export function appPrivileges(dbName: string) {
  return Object.entries(COLLECTIONS).map(([collection, spec]) => ({
    resource: { db: dbName, collection },
    actions: ACTIONS[spec.access],
  }));
}

/** Needs an admin connection. Atlas refuses this command: create the role there by hand. */
export async function applyAppRole(db: Db): Promise<void> {
  const found = await db.command({ rolesInfo: APP_ROLE });
  const command = (found.roles as unknown[]).length ? "updateRole" : "createRole";
  await db.command({ [command]: APP_ROLE, privileges: appPrivileges(db.databaseName), roles: [] });
}
