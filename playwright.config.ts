import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests for the pages anyone can open. They run against the dev server
 * (started for you unless one is already on :3000) and its Convex dev deployment,
 * so they never create accounts or send email.
 */
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "tests/e2e/.results",
  fullyParallel: true,
  // Each worker is a Chrome instance, alongside the dev server: keep it light.
  workers: Number(process.env.TEST_WORKERS) || 2,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run dev",
    url: "http://localhost:3000/sign-in",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
