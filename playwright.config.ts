import { defineConfig } from "@playwright/test";

// Keine `retries` hier: die eine CI-Wiederholung setzt das Makefile-Ziel `e2e`.
export default defineConfig({
  testDir: "./tests/akzeptanz",
  testMatch: "**/*.spec.ts",
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
  },
  projects: [{ name: "chromium", use: { browserName: "chromium" } }],
});
