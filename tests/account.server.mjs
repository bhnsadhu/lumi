import { fileURLToPath } from "node:url";
import { createServer } from "vite";

// Only this loopback server substitutes the identity adapter. Use the normal
// React app, storage, account controller and HTTP client without live credentials.
Object.assign(process.env, {
  VITE_LUMI_API_URL: "https://account.example.invalid",
  VITE_FIREBASE_API_KEY: "fixture",
  VITE_FIREBASE_PROJECT_ID: "fixture",
  VITE_FIREBASE_APP_ID: "fixture",
});

const server = await createServer({
  envDir: false,
  cacheDir: "node_modules/.vite-accounts",
  server: { host: "127.0.0.1", port: 4198, strictPort: true, hmr: false },
  resolve: {
    alias: [{
      find: /^\.\/account-auth$/,
      replacement: fileURLToPath(new URL("./fixtures/account-auth.ts", import.meta.url)),
    }],
  },
});
await server.listen();
