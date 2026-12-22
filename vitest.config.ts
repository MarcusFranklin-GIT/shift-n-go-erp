import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          environment: "jsdom",
          setupFiles: ["./src/test/setup.ts"],
          include: ["src/**/*.test.{ts,tsx}"],
          exclude: ["src/server/**"],
        },
      },
      {
        extends: true,
        resolve: {
          // "server-only" throws outside a React server build.
          alias: { "server-only": path.resolve(__dirname, "./src/server/test/server-only.ts") },
        },
        test: {
          name: "server",
          environment: "node",
          include: ["src/server/**/*.test.ts"],
          globalSetup: ["./src/server/test/global-setup.ts"],
          testTimeout: 30_000,
          // The first run downloads the MongoDB binary.
          hookTimeout: 120_000,
        },
      },
    ],
  },
});
