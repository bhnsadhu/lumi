import { loadEnv } from "vite";
import { existsSync } from "node:fs";

const required = ["VITE_LUMI_API_URL", "VITE_FIREBASE_API_KEY", "VITE_FIREBASE_PROJECT_ID", "VITE_FIREBASE_APP_ID"];
const env = loadEnv("production", process.cwd(), "VITE_");
const missing = required.filter((name) => !env[name]?.trim());

try {
  if (missing.length) throw new Error("Live accounts are not configured. Missing: " + missing.join(", "));
  const api = new URL(env.VITE_LUMI_API_URL);
  if (api.protocol !== "https:" || api.username || api.password || api.search || api.hash ||
    /(^localhost$|\.invalid$|\.test$|\.example$)/.test(api.hostname)) {
    throw new Error("The release API must use its production HTTPS address.");
  }
  if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(env.VITE_FIREBASE_PROJECT_ID) ||
    !/^1:\d+:web:[a-f0-9]+$/.test(env.VITE_FIREBASE_APP_ID) ||
    !/^AIza[A-Za-z0-9_-]{30,}$/.test(env.VITE_FIREBASE_API_KEY)) {
    throw new Error("Use the registered production Firebase web app configuration.");
  }
  if (existsSync("public/posters") || existsSync("public/backdrops")) {
    throw new Error("Remove the uncleared demonstration artwork before preparing a release.");
  }
  const endpoint = api.href.replace(/\/$/, "") + "/v1/me";
  for (const origin of ["https://lumi.bhanusadhu.com", "capacitor://localhost"]) {
    const response = await fetch(endpoint, {
      method: "OPTIONS", signal: AbortSignal.timeout(20_000),
      headers: { Origin: origin, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type" },
    });
    if (response.status !== 204 || response.headers.get("access-control-allow-origin") !== origin) {
      throw new Error("The deployed API must allow the Lumi website and the installed iPhone app.");
    }
  }
  const response = await fetch(endpoint, { signal: AbortSignal.timeout(20_000),
    headers: { Origin: "https://lumi.bhanusadhu.com" } });
  const result = await response.json();
  if (response.status !== 401 || result?.error !== "unauthorized") {
    throw new Error("The live account endpoint did not enforce authentication as expected.");
  }
  console.log("Release configuration, API authentication and both app origins passed.");
  console.log("Live account journeys and App Store review evidence are tracked in docs/app-store-readiness.md.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Release configuration could not be verified.");
  process.exitCode = 1;
}
