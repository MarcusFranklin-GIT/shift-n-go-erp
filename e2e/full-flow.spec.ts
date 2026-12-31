import { test, expect, type Page } from "@playwright/test";

// The owner made with `pnpm db:seed` (or `pnpm db:create-owner`). No default: there is no shared password.
// Each test signs in; the app allows 5 tries a minute, so wait a minute before a second run.
const EMAIL = process.env.E2E_EMAIL ?? "";
const PASSWORD = process.env.E2E_PASSWORD ?? "";

// Unique per run so earlier data does not make names ambiguous.
const RUN = String(Date.now()).slice(-6);
const INVESTOR = `E2E Ravi ${RUN}`;
const REG_NO = `KA01EE${RUN.slice(-4)}`;

// Statement periods are calendar months in India. The app dates new entries today.
const TODAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const THIS_MONTH = TODAY.slice(0, 7);
const previous = new Date(`${THIS_MONTH}-01T00:00:00Z`);
previous.setUTCMonth(previous.getUTCMonth() - 1);
const LAST_MONTH = previous.toISOString().slice(0, 7);
const monthLabel = (month: string) =>
  new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`)
  );

async function openInvestor(page: Page) {
  await page.getByRole("link", { name: "Investors", exact: true }).click();
  await page.waitForURL("/investors");
  await page.getByRole("link", { name: new RegExp(INVESTOR) }).click();
  await page.waitForURL(/\/investors\/.+/);
}

/** One row of a table, shown as a card at phone width. */
const row = (page: Page, table: string, text: string) =>
  page.getByRole("list", { name: table, exact: true }).getByRole("listitem").filter({ hasText: text });

async function chooseMonth(page: Page, month: string) {
  const drawer = page.getByRole("dialog", { name: "Create statement" });
  await drawer.getByLabel("Month", { exact: true }).click();
  await page.getByRole("option", { name: monthLabel(month), exact: true }).click();
}

/** The A4 look: tag logo, watermark, and a Print button that stays off the paper. */
async function expectPrintLayout(page: Page, heading: string) {
  const main = page.getByRole("main");
  const title = main.getByRole("heading", { name: heading, exact: true });
  const logo = main.getByRole("img", { name: "Shift N' GO, The car shop" });
  const watermark = main.locator('[aria-hidden="true"] > img[src="/brand/logo-tag.webp"]');
  const print = main.getByRole("button", { name: "Print" });
  await expect(title).toBeVisible();
  await expect(logo).toBeVisible();
  await expect(watermark).toHaveCount(1);
  await expect(print).toBeVisible();

  await page.emulateMedia({ media: "print" });
  await expect(title).toBeVisible();
  await expect(logo).toBeVisible();
  await expect(print).toBeHidden();
  // Paper gets real tables, not the phone cards.
  await expect(main.getByRole("table").first()).toBeVisible();
  await page.emulateMedia({ media: "screen" });
}

test.describe.serial("Full owner flow at phone viewport", () => {
  test.beforeAll(() => {
    if (!EMAIL || !PASSWORD) throw new Error("Set E2E_EMAIL and E2E_PASSWORD");
  });

  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("**/dashboard", { timeout: 10000 });
  });

  test("dashboard loads with tiles", async ({ page }) => {
    const main = page.getByRole("main");
    await expect(main.getByText("Cars in stock")).toBeVisible();
    await expect(main.getByText("Sold this month")).toBeVisible();
    await expect(main.getByText("Commissions", { exact: true })).toBeVisible();
  });

  test("add investor with ₹5,00,000", async ({ page }) => {
    await page.getByRole("link", { name: "Investors", exact: true }).click();
    await page.waitForURL("/investors");
    await page.getByRole("button", { name: "Add investor" }).first().click();

    await page.getByLabel("Name", { exact: true }).fill(INVESTOR);
    await page.getByLabel("Phone").fill("9999900000");
    await page.getByLabel("Initial investment").fill("5,00,000");
    await page.getByRole("button", { name: "Save investor" }).click();

    await expect(page.getByRole("link", { name: new RegExp(INVESTOR) })).toBeVisible();
  });

  // Company money in a car is blocked without enough company capital.
  test("deposit company capital", async ({ page }) => {
    await page.goto("/capital");
    await page.getByRole("button", { name: "Deposit" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Amount").fill("10,00,000");
    await dialog.getByRole("button", { name: /^Deposit/ }).click();
    await expect(dialog).toBeHidden();
  });

  test("add car, expense, sell, withdraw, statements", async ({ page }) => {
    // One long flow across many screens; the dev server compiles each on first use.
    test.setTimeout(180_000);
    await page.getByRole("link", { name: "Cars", exact: true }).click();
    await page.waitForURL("/cars");
    await page.getByRole("button", { name: "Add car" }).click();

    await page.getByLabel("Registration no.").fill(`ka-01-ee-${RUN.slice(-4)}`);
    await page.getByLabel("Purchase price").fill("4,00,000");
    await page.getByRole("button", { name: "Add investor" }).click();
    await page.getByLabel("Investor 1", { exact: true }).click();
    await page.getByRole("option", { name: new RegExp(INVESTOR) }).click();
    await page.getByLabel("Investor 1 amount").fill("2,00,000");
    // The company takes the rest without typing.
    await expect(page.getByText("Funding matches the purchase price")).toBeVisible();
    await page.getByRole("button", { name: "Create car" }).click();
    await page.waitForURL(/\/cars\/[0-9a-f-]{36}/, { timeout: 10000 });
    await expect(page.getByText(REG_NO).first()).toBeVisible();

    await page.getByRole("button", { name: "Add expense" }).click();
    await page.getByLabel("Category").fill("Repairs");
    await page.getByLabel("Amount", { exact: true }).fill("20,000");
    await page.getByRole("button", { name: "Save expense" }).click();
    await expect(page.getByRole("button", { name: /Edit .*Repairs expense/ })).toBeVisible();

    await page.getByRole("button", { name: "Record sale" }).click();
    await page.getByLabel("Sale price").fill("5,00,000");
    await page.getByLabel("Buyer").fill("E2E Buyer");
    // Both directions: the company share fills the investor, then the investor fills the company.
    const investorShare = page.getByLabel(`${INVESTOR} share`);
    // The company is listed after the investors, so its share field is the last one.
    const companyShare = page.getByLabel(/ share$/).last();
    await companyShare.fill("35,000");
    await expect(investorShare).toHaveValue("45000.00");
    await investorShare.fill("40,000");
    await expect(companyShare).toHaveValue("40000.00");
    await page.getByRole("button", { name: "Review sale" }).click();
    await page.getByRole("button", { name: "Confirm sale" }).click();
    await expect(page.getByRole("button", { name: "Edit sale" })).toBeVisible();

    await openInvestor(page);
    await expect(page.getByText("Total capital")).toBeVisible();
    await page.getByRole("button", { name: "Withdraw" }).click();
    await page.getByLabel("Amount", { exact: true }).fill("10,000");
    await page.getByRole("button", { name: "Record withdrawal" }).click();
    await page
      .getByRole("dialog", { name: "Record withdrawal?" })
      .getByRole("button", { name: "Record withdrawal" })
      .click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // A deposit dated last month, so that month has something to approve. It must go in
    // before the approval: afterwards nothing can be dated inside the month.
    await page.getByRole("button", { name: "Deposit", exact: true }).click();
    const deposit = page.getByRole("dialog", { name: "Add investment" });
    await deposit.getByLabel("Amount", { exact: true }).fill("1,00,000");
    await deposit.getByLabel("Date").fill(`${LAST_MONTH}-15`);
    await deposit.getByRole("button", { name: "Record deposit" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const investorUrl = new URL(page.url()).pathname;

    // Last month: create from the investor page and approve.
    await page.getByRole("button", { name: "Create statement" }).click();
    await chooseMonth(page, LAST_MONTH);
    await page.getByRole("button", { name: "Create draft" }).click();
    await page.waitForURL(/\/investors\/.+\/statements\/.+/);
    await expect(row(page, "Your money in this period", "Closing balance")).toContainText("1,00,000");
    await page.getByRole("button", { name: "Approve", exact: true }).click();
    await page.getByRole("button", { name: "Approve statement" }).click();
    await expect(page.getByRole("main").getByText("Approved", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Approve", exact: true })).toHaveCount(0);

    // A late entry inside the approved month is refused.
    await page.goto(investorUrl);
    await page.getByRole("button", { name: "Withdraw" }).click();
    await page.getByLabel("Amount", { exact: true }).fill("1,000");
    await page.getByLabel("Date").fill(`${LAST_MONTH}-20`);
    await page.getByRole("button", { name: "Record withdrawal" }).click();
    await page
      .getByRole("dialog", { name: "Record withdrawal?" })
      .getByRole("button", { name: "Record withdrawal" })
      .click();
    await expect(page.getByText(/statement up to .+ is approved\. Pick a later date\./)).toBeVisible();

    // This month: the draft lists the car.
    await page.goto(investorUrl);
    await page.getByRole("button", { name: "Create statement" }).click();
    await chooseMonth(page, THIS_MONTH);
    await page.getByRole("button", { name: "Create draft" }).click();
    await page.waitForURL(/\/investors\/.+\/statements\/.+/);
    await expect(page.getByText("Draft, not approved")).toBeVisible();
    const line = row(page, "Your cars", REG_NO);
    await expect(line).toContainText("Sold");
    await expect(line).toContainText("2,00,000");
    await expect(line).toContainText("Profit");
    await expect(line).toContainText("40,000");
    const money = (item: string) => row(page, "Your money in this period", item);
    await expect(money("Opening balance")).toContainText("1,00,000");
    await expect(money("Money added")).toContainText("5,00,000");
    await expect(money("Money withdrawn")).toContainText("10,000");
    await expect(money("Closing balance")).toContainText("6,30,000");
    await expectPrintLayout(page, "Investor statement (draft)");

    // The car's own statement opens from the car page.
    await page.goto("/cars");
    await page.getByRole("link", { name: new RegExp(REG_NO) }).click();
    await page.waitForURL(/\/cars\/[0-9a-f-]{36}/);
    await page.getByRole("link", { name: "Create statement" }).click();
    await page.waitForURL(/\/cars\/[0-9a-f-]{36}\/statement$/);
    await expect(row(page, "Who paid what", INVESTOR)).toContainText("40,000");
    await expect(row(page, "Expenses", "Repairs")).toContainText("20,000");
    await expectPrintLayout(page, "Car statement");

    // The business statement opens from Company capital for a month.
    await page.goto("/capital");
    await page.getByRole("button", { name: "Create statement" }).click();
    await chooseMonth(page, THIS_MONTH);
    await page.getByRole("button", { name: "View statement" }).click();
    await page.waitForURL(`/capital/statement?period=${THIS_MONTH}`);
    await expect(page.getByRole("main").getByText(monthLabel(THIS_MONTH), { exact: true })).toBeVisible();
    await expect(row(page, "Cars sold", REG_NO)).toContainText("5,00,000");
    await expectPrintLayout(page, "Business statement");

    // The old address redirects, and neither the nav nor More lists statements.
    await page.goto("/statements");
    await page.waitForURL("/investors");
    await page.goto("/more");
    await expect(page.getByRole("heading", { name: "More" })).toBeVisible();
    // By address too, so links hidden at this width (the sidebar) are counted.
    await expect(page.locator('a[href="/statements"]')).toHaveCount(0);
    await expect(page.getByRole("link", { name: /statement/i })).toHaveCount(0);
  });
});
