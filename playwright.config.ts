import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "mobile",
      use: { ...devices["iPhone 14"] },
    },
  ],
  webServer: {
    // CI runs the built app; run `pnpm build` first.
    command: process.env.CI ? "pnpm start" : "pnpm dev",
    port: 3000,
    reuseExistingServer: !process.env.CI,
  },
});
