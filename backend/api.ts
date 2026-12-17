import { createHash } from "node:crypto";
import { z } from "zod";
import { catalogBody, tmdbCatalog } from "./catalog.ts";
import { friendBody, Problem, reportBody, syncBody } from "./domain.ts";
import type { Identity } from "./identity.ts";
import { readJson } from "./json.ts";
import { store, type Database } from "./store.ts";

async function body<T>(request: Request, schema: z.ZodType<T>, limit = 1280 * 1024): Promise<T> {
  const invalid = () => new Problem(400, "invalid");
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw invalid();
  }
  const { raw, size } = await readJson(request, limit);
  if (size > 512 * 1024 && !(Array.isArray(raw?.operations) && raw.operations.length === 1 &&
    raw.operations[0]?.kind === "replace")) throw new Problem(413, "too_large");
  const result = schema.safeParse(raw);
  if (!result.success) throw invalid();
  return result.data;
}

// A per-instance burst guard limits repeated requests before remote lookups.
// Durable social limits and uniqueness constraints live in the database.
function limiter(maximum = 60) {
  const windows = new Map<string, { until: number; count: number }>();
  return (token: string) => {
    const key = createHash("sha256").update(token).digest("hex");
    const record = windows.get(key);
    if (record && record.until > Date.now()) {
      if (++record.count > maximum) {
        throw new Problem(429, "rate_limited", Math.max(1, Math.ceil((record.until - Date.now()) / 1000)));
      }
      return;
    }
    if (windows.size >= 2048) windows.delete(windows.keys().next().value!);
    windows.set(key, { count: 1, until: Date.now() + 60_000 });
  };
}

export function allowedOrigins(devOrigins = "") {
  // These two default domains serve the same static release as the custom domain.
  const origins = new Set([
    "https://lumi.bhanusadhu.com", "capacitor://localhost",
    "https://lumi-ba457.web.app", "https://lumi-ba457.firebaseapp.com",
  ]);
  for (const origin of devOrigins.split(",").map((item) => item.trim()).filter(Boolean)) {
    if (!/^http:\/\/(localhost|127\.0\.0\.1):(4173|4187|5173)$/.test(origin)) {
      throw new Error("Invalid development origin");
    }
    origins.add(origin);
  }
  return origins;
}

export function createApi(db: Database, auth: Identity, origins: ReadonlySet<string>, catalog = tmdbCatalog("")) {
  const data = store(db);
  const rateLimit = limiter();
  const catalogLimit = limiter(120);
  return async function handle(request: Request): Promise<Response> {
    const origin = request.headers.get("origin");
    const headers = new Headers({ Vary: "Origin", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
    const json = (value: unknown, status = 200) => Response.json(value, { status, headers });
    const done = () => new Response(null, { status: 204, headers });
    if (!origin || !origins.has(origin)) return json({ error: "forbidden" }, 403);
    headers.set("Access-Control-Allow-Origin", origin);
    if (request.method === "OPTIONS") {
      headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
      headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type");
      headers.set("Access-Control-Max-Age", "600");
      return done();
    }
    try {
      const url = new URL(request.url);
      const route = request.method + " " + url.pathname;
      if (url.search) throw new Problem(404, "not_found");
      // Public requests carry no credentials to the provider and never need the account store.
      if (route === "POST /v1/catalog") {
        catalogLimit(origin);
        return json(await catalog(await body(request, catalogBody, 2048)));
      }
      const ranking = /^GET \/v1\/friends\/([0-9a-f]{16})$/.exec(route);
      if (!ranking && !["GET /v1/me", "DELETE /v1/me", "POST /v1/sync",
        "GET /v1/friends", "POST /v1/friends", "POST /v1/reports"].includes(route)) throw new Problem(404, "not_found");
      const header = request.headers.get("authorization");
      if (!header || header.length > 8192 || !/^Bearer [A-Za-z0-9_.-]+$/i.test(header)) throw new Problem(401, "unauthorized");
      const token = header.slice(7);
      rateLimit(token);
      const deleting = route === "DELETE /v1/me";
      const verificationStarted = Date.now();
      const { owner, signedInAt, verified, missing } = await auth.verify(token, deleting ? "erase" : undefined);
      if (missing && !deleting) throw new Problem(401, "unauthorized");
      if (route === "GET /v1/me") return json(await data.read(owner, verificationStarted));
      if (route === "POST /v1/sync") return json(await data.sync(owner, await body(request, syncBody)));
      if (deleting) {
        const expires = signedInAt + 300;
        if (Math.floor(Date.now() / 1000) >= expires) throw new Problem(401, "reauthenticate");
        const proof = createHash("sha256").update(token).digest("hex");
        if (missing) {
          if (!await data.hasErasure(owner, proof)) throw new Problem(401, "unauthorized");
        } else {
          await data.erase(owner, proof, expires);
          try {
            await auth.erase(token);
          } catch {
            throw new Problem(503, "erasure_pending");
          }
        }
        // The fence is already durable. This optional timestamp must never
        // turn a completed provider deletion into a failed request.
        await data.confirmErasure(owner).catch(() => undefined);
        return done();
      }
      if (!verified) throw new Problem(403, "verify_email");
      if (ranking) return json(await data.ranking(owner, ranking[1]));
      if (route === "POST /v1/reports") {
        await data.report(owner, await body(request, reportBody));
        return done();
      }
      const action = request.method === "POST" ? await body(request, friendBody) : undefined;
      return json(await data.friends(owner, action));
    } catch (error) {
      if (error instanceof Problem) {
        if (error.retryAfter) {
          headers.set("Retry-After", String(error.retryAfter));
          headers.set("Access-Control-Expose-Headers", "Retry-After");
        }
        return json({ error: error.code }, error.status);
      }
      return json({ error: "unavailable" }, 503);
    }
  };
}
