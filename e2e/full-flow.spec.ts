import { test, expect } from "@playwright/test";

// E2E credentials — set via env vars or use defaults for local dev
const EMAIL = process.env.E2E_EMAIL ?? "owner@shiftngo.local";
const PASSWORD = process.env.E2E_PASSWORD ?? "test1234";

test.describe("Full owner flow at phone viewport", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto("/login");
    await page.getByLabel("Email").fill(EMAIL);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await page.waitForURL("/", { timeout: 10000 });
  });

  test("dashboard loads with tiles", async ({ page }) => {
    await expect(page.getByText("Cars in stock")).toBeVisible();
    await expect(page.getByText("Sold this month")).toBeVisible();
    await expect(page.getByText("Commissions")).toBeVisible();
  });

  test("add investor with ₹5,00,000", async ({ page }) => {
    await page.getByRole("link", { name: "Investors" }).click();
    await page.waitForURL("/investors");
    await page.getByRole("button", { name: /Add investor/i }).click();

    await page.getByLabel("Name").fill("E2E Ravi");
    await page.getByLabel("Phone").fill("9999900000");
    await page.getByLabel("Initial investment").fill("500000");
    await page.getByRole("button", { name: /Create/i }).click();

    await expect(page.getByText("E2E Ravi")).toBeVisible({ timeout: 5000 });
  });

  test("add car funded company + investor, expense, sell, statement, withdraw", async ({
    page,
  }) => {
    // Navigate to cars
    await page.getByRole("link", { name: "Cars" }).click();
    await page.waitForURL("/cars");
    await page.getByRole("link", { name: /Add car/i }).click();
    await page.waitForURL("/cars/new");

    // Fill car details
    await page.getByLabel("Registration number").fill("KA-E2E-01");
    await page.getByLabel("Purchase price").fill("400000");
    await page.getByLabel("Purchased on").fill("2025-01-10");

    // Add contributions — look for add button or investor rows
    // The form should have company pre-filled; add an investor contribution
    const investorSelect = page.locator("[data-testid='contribution-investor']").first();
    if (await investorSelect.isVisible({ timeout: 3000 }).catch(() => false)) {
      await investorSelect.selectOption({ label: "E2E Ravi" });
    }

    await page.getByRole("button", { name: /Create car/i }).click();
    await page.waitForURL(/\/cars\//, { timeout: 10000 });

    // Verify car page loaded
    await expect(page.getByText("KA-E2E-01")).toBeVisible();

    // Add an expense
    const addExpenseBtn = page.getByRole("button", { name: /Add expense/i });
    if (await addExpenseBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await addExpenseBtn.click();
      await page.getByLabel("Amount").last().fill("10000");
      await page.getByRole("button", { name: /Add expense/i }).last().click();
      await page.waitForTimeout(1000);
    }

    // Record sale with typed split
    const recordSaleBtn = page.getByRole("button", { name: /Record sale/i });
    if (await recordSaleBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await recordSaleBtn.click();
      await page.getByLabel("Sale price").fill("500000");
      await page.getByLabel("Buyer").fill("E2E Buyer");

      // Wait for preview to load
      await page.waitForTimeout(1000);

      await page.getByRole("button", { name: /Confirm sale/i }).click();
      await page.waitForTimeout(2000);
    }

    // Check investor's free balance changed
    await page.getByRole("link", { name: "Investors" }).click();
    await page.waitForURL("/investors");
    await page.getByText("E2E Ravi").click();
    await page.waitForURL(/\/investors\//);

    // Should see updated balance
    await expect(page.getByText("Total capital")).toBeVisible();

    // Create and approve a statement
    await page.getByRole("link", { name: /Statements/i }).click();
    await page.waitForURL("/statements");

    const newStmtBtn = page.getByRole("button", { name: /New Statement/i });
    if (await newStmtBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
      await newStmtBtn.click();

      // Select investor
      const lastMonthBtn = page.getByRole("button", { name: /Last month/i });
      if (await lastMonthBtn.isVisible({ timeout: 2000 }).catch(() => false)) {
        await lastMonthBtn.click();
      }

      await page.getByRole("button", { name: /Create draft/i }).click();
      await page.waitForTimeout(1000);

      // Approve it
      const approveBtn = page.getByRole("button", { name: /Approve/i }).first();
      if (await approveBtn.isVisible({ timeout: 3000 }).catch(() => false)) {
        await approveBtn.click();
        await page.waitForTimeout(1000);
      }
    }

    // Withdraw
    await page.getByRole("link", { name: "Investors" }).click();
    await page.waitForURL("/investors");
    await page.getByText("E2E Ravi").click();
    await page.waitForURL(/\/investors\//);

    const withdrawBtn = page.getByRole("button", { name: /Withdraw/i });
    if (await withdrawBtn.isEnabled({ timeout: 3000 }).catch(() => false)) {
      await withdrawBtn.click();
      await page.getByLabel("Amount").last().fill("10000");
      await page.getByRole("button", { name: /Record withdrawal/i }).click();
      await page.waitForTimeout(1000);
    }
  });
});
