import { defineConfig, devices } from "@playwright/test";

const baseURL = "http://127.0.0.1:4199";

export default defineConfig({
  testDir: "./tests",
  testMatch: "tmdb.spec.ts",
  outputDir: "test-results/tmdb",
  workers: 1,
  forbidOnly: true,
  reporter: "list",
  use: {
    ...devices["iPhone 13"],
    browserName: "webkit",
    baseURL,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev -- --host 127.0.0.1 --port 4199 --strictPort",
    env: {
      VITE_LUMI_API_URL: "https://catalog.example.test",
      VITE_TMDB_ENABLED: "true",
      VITE_FIREBASE_API_KEY: "",
      VITE_FIREBASE_PROJECT_ID: "",
      VITE_FIREBASE_APP_ID: "",
    },
    url: baseURL,
    reuseExistingServer: false,
  },
});
