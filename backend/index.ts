import pg from "pg";
import { allowedOrigins, createApi } from "./api.ts";
import { tmdbCatalog } from "./catalog.ts";
import { firebaseIdentity } from "./identity.ts";
import type { Database } from "./store.ts";

// The runtime URL must belong to the restricted app role, never a database owner.
const url = process.env.LUMI_DATABASE_URL;
if (!url) throw new Error("Missing Lumi database configuration");
const pool = new pg.Pool({
  connectionString: url, max: 3, idleTimeoutMillis: 10_000, connectionTimeoutMillis: 5000,
});
pool.on("error", () => console.error("Database connection unavailable"));

const database: Database = {
  async transaction(run) {
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query("begin");
      await client.query("set local statement_timeout = '4s'");
      const result = await run(async (sql, args) => (await client.query(sql, args)).rows);
      await client.query("commit");
      return result;
    } catch (error) {
      await client.query("rollback").catch(() => { discard = true; });
      throw error;
    } finally {
      client.release(discard);
    }
  },
};

const identity = firebaseIdentity(process.env.FIREBASE_PROJECT_ID ?? "", process.env.FIREBASE_WEB_API_KEY ?? "");
const origins = allowedOrigins(process.env.LUMI_ALLOWED_ORIGINS);
const catalog = tmdbCatalog(process.env.TMDB_READ_TOKEN?.trim() ?? "");
export default { fetch: createApi(database, identity, origins, catalog) };
