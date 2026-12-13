import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.LUMI_BASE_URL || "http://localhost:5173";

export default defineConfig({
  testDir: "./tests",
  outputDir: "test-results/guest",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  reporter: "list",
  use: {
    baseURL,
    headless: true,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chrome",
      testMatch: "lumi.spec.ts",
      use: {
        ...devices["Desktop Chrome"],
        channel: process.env.CI ? undefined : "chrome",
        viewport: { width: 1440, height: 960 },
      },
    },
    {
      name: "iphone",
      testMatch: "iphone.spec.ts",
      use: {
        ...devices["iPhone 13"],
        browserName: "webkit",
        viewport: { width: 390, height: 844 },
        screen: { width: 390, height: 844 },
      },
    },
  ],
  webServer: process.env.LUMI_BASE_URL
    ? undefined
    : {
        command: "npm run build && npm run preview -- --port 5173",
        url: "http://localhost:5173",
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
});
