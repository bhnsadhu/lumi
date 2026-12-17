import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  functions: {
    lumi: {
      name: "Lumi accounts",
      source: "./index.ts",
      env: {
        LUMI_ALLOWED_ORIGINS: process.env.LUMI_ALLOWED_ORIGINS ?? "",
        LUMI_DATABASE_URL: { value: process.env.LUMI_DATABASE_URL, required: true },
        FIREBASE_WEB_API_KEY: { value: process.env.FIREBASE_WEB_API_KEY, required: true },
        FIREBASE_PROJECT_ID: { value: process.env.FIREBASE_PROJECT_ID, required: true },
        TMDB_READ_TOKEN: { value: process.env.TMDB_READ_TOKEN, required: false, onUndefined: "skip" },
      },
    },
  },
});
