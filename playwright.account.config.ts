import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:4198";

export default defineConfig({
  testDir: "./tests",
  testMatch: "account.spec.ts",
  outputDir: "test-results/accounts",
  workers: 1,
  forbidOnly: true,
  reporter: "list",
  use: {
    ...devices["iPhone 13"],
    browserName: "webkit",
    viewport: { width: 320, height: 568 },
    screen: { width: 320, height: 568 },
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "node tests/account.server.mjs",
    url: baseURL,
    reuseExistingServer: false,
  },
});
