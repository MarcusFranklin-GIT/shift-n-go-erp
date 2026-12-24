import { test, expect, type Page } from "@playwright/test";

// The owner made with `pnpm db:seed` (or `pnpm db:create-owner`). No default: there is no shared password.
// Each test signs in; the app allows 5 tries a minute, so wait a minute before a second run.
const EMAIL = process.env.E2E_EMAIL ?? "";
const PASSWORD = process.env.E2E_PASSWORD ?? "";

// Unique per run so earlier data does not make names ambiguous.
const RUN = String(Date.now()).slice(-6);
const INVESTOR = `E2E Ravi ${RUN}`;
const REG_NO = `KA01EE${RUN.slice(-4)}`;

async function openInvestor(page: Page) {
  await page.getByRole("link", { name: "Investors", exact: true }).click();
  await page.waitForURL("/investors");
  await page.getByRole("link", { name: new RegExp(INVESTOR) }).click();
  await page.waitForURL(/\/investors\/.+/);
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

  test("add car, expense, sell, statement, withdraw", async ({ page }) => {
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

    await page.getByRole("link", { name: "More", exact: true }).click();
    await page.getByRole("link", { name: /Statements/i }).click();
    await page.waitForURL("/statements");
    await page.getByRole("button", { name: "New statement" }).click();
    await page.getByLabel("Investor", { exact: true }).click();
    await page.getByRole("option", { name: INVESTOR }).click();
    await page.getByRole("button", { name: "Year to date" }).click();
    await page.getByRole("button", { name: "Create draft" }).click();

    await page
      .getByRole("listitem")
      .filter({ hasText: INVESTOR })
      .getByRole("button", { name: "Approve", exact: true })
      .click();
    await page.getByRole("button", { name: "Approve statement" }).click();
    await expect(page.getByRole("listitem").filter({ hasText: INVESTOR })).toContainText("Approved");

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
  });
});
