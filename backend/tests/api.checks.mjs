import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { readFile } from "node:fs/promises";
import { createHash, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { generateKeyPair, SignJWT } from "jose";
import { allowedOrigins, createApi } from "../api.ts";
import { Problem, syncBody } from "../domain.ts";
import { firebaseIdentity } from "../identity.ts";

const origin = "https://lumi.bhanusadhu.com";
const sql = new PGlite();
const db = {
  transaction: (work) => sql.transaction(async (tx) => {
    await tx.query("set local role lumi_api");
    return work(async (query, args) => (await tx.query(query, args)).rows);
  }),
};
let api;
const auth = {
  async verify(token) {
    if (!/^[abc](-stale|-unverified)?$/.test(token)) throw new Problem(401, "unauthorized");
    return {
      owner: token[0].repeat(64), verified: !token.endsWith("-unverified"),
      signedInAt: Math.floor(Date.now() / 1000) - (token.endsWith("-stale") ? 400 : 0),
    };
  },
  async erase() {},
};
const setup = (provider = auth) => createApi(db, provider, new Set([origin, "capacitor://localhost"]));
before(async () => {
  await sql.exec(await readFile(new URL("../schema.sql", import.meta.url), "utf8"));
  await sql.exec("create role lumi_api");
  await sql.exec(await readFile(new URL("../grants.sql", import.meta.url), "utf8"));
  await sql.exec(await readFile(new URL("../erasure-retention.sql", import.meta.url), "utf8"));
});
beforeEach(async () => {
  api = setup();
  await sql.exec("truncate lumi.accounts,lumi.erasures cascade");
});
after(() => sql.close());

async function send(actor, path, body, method = body ? "POST" : "GET", assertStatus = 200, site = origin) {
  const headers = { Origin: site, Authorization: "Bearer " + actor, "Content-Type": "application/json" };
  const result = await api(new Request("https://example.test/v1/" + path, {
    headers, method, ...(body && { body: JSON.stringify(body) }),
  }));
  const json = result.status === 204 ? null : await result.json();
  assert.equal(result.status, assertStatus, JSON.stringify(json));
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  return json;
}
const get = (actor, path = "me", status = 200) => send(actor, path, undefined, "GET", status);
const sync = (actor, baseRevision, operations, status = 200) => send(actor, "sync",
  { requestId: randomUUID(), baseRevision, operations }, "POST", status);
const friends = (actor, action, code, status = 200) => send(actor, "friends", { action, code }, "POST", status);
const erase = (actor, status = 204) => send(actor, "me", undefined, "DELETE", status);
const me = (actor) => get(actor).then((r) => r.profile.code);
const movie = { id: "custom-" + randomUUID(), title: "Private film", runtime: 0, year: 0, director: "",
  genres: [], poster: "", description: "" };
const note = (text, id = "arrival") => ({ kind: "note", id, text });
const rank = (id) => ({ kind: "rank", id, reaction: "liked" });

test("restricts browser origins, credentials, methods, query strings and payload lengths", async () => {
  const req = (site) => new Request("https://example.test/v1/me", { method: "OPTIONS", headers: { Origin: site } });
  for (const site of [origin, "capacitor://localhost"]) {
    const result = await api(req(site));
    assert.equal(result.status, 204);
    assert.equal(result.headers.get("access-control-allow-origin"), site);
  }
  const denied = await api(req("https://lumi.bhanusadhu.com.invalid"));
  assert.equal(denied.status, 403);
  assert.equal(denied.headers.get("access-control-allow-origin"), null);
  await get("invalid", "me", 401);
  await get("a", "me?owner=other", 404);
  await send("a", "sync", { oversized: "a".repeat(524288) }, "POST", 413);
  await send("a", "sync", { owner: "b", requestId: randomUUID(), baseRevision: 0, operations: [rank("arrival")] }, "POST", 400);
  assert.equal((await sql.query("select * from lumi.accounts")).rows.length, 0);
});

test("keeps user libraries separate, merges unrelated offline changes and never replays a request", async () => {
  await me("a");
  await me("b");
  const patch = { requestId: randomUUID(), baseRevision: 0, operations: [note("first"), rank("arrival")] };
  assert.equal((await send("a", "sync", patch)).revision, 1);
  const merged = await sync("a", 0, [note("other", "whiplash"), { kind: "save", id: "parasite", saved: true }]);
  assert.equal(merged.revision, 2);
  const retried = await send("a", "sync", patch);
  assert.deepEqual(retried, merged);
  assert.deepEqual(retried.library.notes, { arrival: "first", whiplash: "other" });
  await send("a", "sync", { ...patch, operations: [note("replacement")] }, "POST", 409);
  await sync("a", 0, [note("overwrite")], 409);
  await sync("a", 0, [rank("whiplash")], 409);
  await sync("a", 1, [{ kind: "save", id: "parasite", saved: false }], 409);
  assert.deepEqual((await get("b")).library.notes, {});
  assert.equal((await send("b", "sync", patch)).revision, 1);
});

test("ranking and metadata changes commit atomically, enforce reactions and reject arbitrary URLs", async () => {
  await me("a");
  await sync("a", 0, [rank("arrival"), { ...rank("parasite"), before: "arrival" },
    { kind: "watchedOn", id: "arrival", source: "cinema" }]);
  await sync("a", 1, [note("not committed"), { ...rank("whiplash"), before: "missing" }], 400);
  await sync("a", 1, [note("not committed"), { ...rank("whiplash"), before: "aftersun" }], 409);
  await sync("a", 1, [{ ...rank("whiplash"), reaction: "disliked", before: "arrival" }], 400);
  await sync("a", 1, [{ ...rank(movie.id), movie: { ...movie, poster: "https://example.org" } }], 400);
  await sync("a", 1, [note("forged", "__proto__")], 400);
  await sync("a", 1, [{ ...rank(movie.id), movie: { ...movie, id: "wd-Q100" } }], 400);
  const state = await get("a");
  assert.equal(state.revision, 1);
  assert.deepEqual(state.library.notes, {});
  assert.deepEqual(state.library.ranked, ["parasite", "arrival"]);
  const changed = await sync("a", 1, [{ kind: "unrank", id: "arrival" }]);
  assert.equal(changed.library.watchedOn.arrival, undefined);
});

test("only the recipient can approve a follow, and approval shares public film IDs alone", async () => {
  const a = await me("a"), b = await me("b");
  const remote = { ...movie, id: "wd-Q25188", source: "https://example.org" };
  await sync("a", 0, [rank("arrival"), { ...rank(movie.id), movie }, { ...rank(remote.id), movie: remote },
    note("private"), { kind: "watchedOn", id: "arrival", source: "other" }, { kind: "services", services: ["max"] }]);
  assert.equal((await get("a")).library.movies.find((m) => m.id === remote.id).source, "https://www.wikidata.org/wiki/Q25188");
  await friends("a", "request", a, 404);
  await friends("b-unverified", "request", a, 403);
  assert.deepEqual((await friends("b", "request", a)).outgoing, [a]);
  assert.deepEqual((await get("a", "friends")).incoming, [b]);
  await friends("b", "accept", a, 404);
  await get("b", "friends/" + a, 404);
  await friends("a", "accept", b);
  assert.deepEqual(await get("b", "friends/" + a), { code: a, ranked: ["arrival", remote.id] });
  await get("a", "friends/" + b, 404);
  await friends("a", "remove", b);
  await get("b", "friends/" + a, 404);
});

test("TMDB films sync by ID alone, even when a client supplies temporary metadata", async () => {
  const a = await me("a"), b = await me("b");
  const film = { ...movie, id: "tmdb-9999999999", source: "https://example.org" };
  for (const id of ["tmdb-0", "tmdb-01", "tmdb-10000000000", "tmdb--1", "tmdb-1?x=2", "tmdb-1/"]) {
    await sync("a", 0, [{ ...rank(id), movie: { ...film, id } }], 400);
  }
  await sync("a", 0, [{ ...rank(film.id), movie: { ...film, poster: "/image.jpg" } }], 400);
  const operation = { ...rank(film.id), movie: film };
  const parsed = syncBody.parse({ requestId: randomUUID(), baseRevision: 0, operations: [operation] });
  assert.equal(parsed.operations[0].movie.source, "https://www.themoviedb.org/movie/9999999999");
  const result = await sync("a", 0, [operation, note("private", film.id), rank("tmdb-1"),
    { kind: "save", id: "tmdb-2", saved: true }, note("personal", "tmdb-3")]);
  assert.deepEqual(result.library.movies, []);
  const restored = await sync("a", 1, [{ kind: "replace", library: result.library }]);
  assert.deepEqual(restored.library, result.library);
  await sync("a", 2, [{ kind: "replace", library: { ...result.library, movies: [film] } }]);
  assert.deepEqual((await get("a")).library, result.library);
  await friends("b", "request", a);
  await friends("a", "accept", b);
  assert.deepEqual(await get("b", "friends/" + a), { code: a, ranked: [film.id, "tmdb-1"] });
});

test("blocking severs both directions, disables ranking access and still allows a report", async () => {
  const a = await me("a"), b = await me("b");
  await friends("a", "request", b);
  await friends("b", "request", a);
  await friends("a", "accept", b);
  assert.deepEqual((await friends("a", "block", b)).blocked, [b]);
  assert.deepEqual((await get("b", "friends")), { blocked: [], followers: [], following: [], incoming: [], outgoing: [] });
  await friends("b", "request", a, 404);
  await get("b", "friends/" + a, 404);
  await send("a", "reports", { code: b, reason: "abuse", note: "text" }, "POST", 400);
  await send("a", "reports", { code: b, reason: "abuse" }, "POST", 204);
  assert.equal((await sql.query("select reason from lumi.reports")).rows[0].reason, "abuse");
  await friends("a", "unblock", b);
  await get("b", "friends/" + a, 404);
  await sql.query("update lumi.accounts set suspended=true where code=$1", [b]);
  await get("b", "me", 403);
  await friends("a", "request", b, 404);
  await erase("b");
});

test("requires fresh authentication, then deletes even unverified users and fences failed provider cleanup", async () => {
  const a = await me("a"), b = await me("b");
  await sync("a", 0, [note("erase this")]);
  await friends("b", "request", a);
  await friends("a", "accept", b);
  await erase("a-stale", 401);
  assert.equal((await get("a")).library.notes.arrival, "erase this");
  api = setup({ ...auth, async erase() { throw new Error("identity provider down"); } });
  const pending = { error: "erasure_pending" };
  assert.deepEqual(await erase("a-unverified", 503), pending);
  assert.deepEqual(await get("a", "me", 503), pending);
  assert.deepEqual(await sync("a", 1, [note("late update")], 503), pending);
  assert.deepEqual((await get("b", "friends")).following, []);
  assert.equal((await sql.query("select * from lumi.receipts")).rows.length, 0);
  const [original] = (await sql.query("select * from lumi.erasures")).rows;
  assert.equal(original.confirmed_at, null);
  api = setup();
  await erase("a");
  assert.deepEqual(await get("a", "me", 503), pending);
  const [completed] = (await sql.query("select * from lumi.erasures")).rows;
  assert(completed.confirmed_at);
  assert.deepEqual(original.started_at, completed.started_at);
  assert.notEqual(original.retry_hash, completed.retry_hash);
  assert.equal((await sql.query("select * from lumi.accounts where owner=$1", ["a".repeat(64)])).rows.length, 0);
  assert.equal(await me("b"), b);
});

test("receipt pruning cannot make an old replay valid again", async () => {
  await me("a");
  const patch = { requestId: randomUUID(), baseRevision: 0, operations: [note("original")] };
  await send("a", "sync", patch);
  for (let version = 1; version <= 64; version++) {
    if (version === 50) api = setup();
    await sync("a", version, [note("edit " + version, "whiplash")]);
  }
  await send("a", "sync", patch, "POST", 409);
  assert.equal((await get("a")).revision, 65);
  assert.equal((await sql.query("select * from lumi.receipts")).rows.length, 64);
});

test("a successful account open prunes only old confirmations and expired retry proofs", async () => {
  await erase("a");
  api = setup({ ...auth, async erase() { throw new Error("provider unavailable"); } });
  await erase("b", 503);
  await sql.exec(`
    update lumi.erasures set started_at=now()-interval '90 days', retry_until=now()-interval '1 minute';
    insert into lumi.erasures(owner,started_at,confirmed_at,retry_hash,retry_until) values
      (repeat('d',64),now()-interval '8 hours',now()-interval '7 hours',null,null),
      (repeat('e',64),now()-interval '8 hours',now()-interval '7 hours',repeat('e',64),now()+interval '1 minute'),
      (repeat('f',64),now()-interval '8 hours',now()-interval '5 hours',null,null);
  `);
  const rows = async () => (await sql.query("select * from lumi.erasures order by owner")).rows;
  const initial = await rows();
  // An upgrade can be reapplied without modifying records or opening access.
  await sql.exec(await readFile(new URL("../erasure-retention.sql", import.meta.url), "utf8"));
  assert.deepEqual(await rows(), initial);
  await me("c");
  const withoutRetry = (entry) => ({ ...entry, retry_hash: null, retry_until: null });
  assert.deepEqual(await rows(), [
    withoutRetry(initial[0]), withoutRetry(initial[1]), initial[3], initial[4],
  ]);
  assert.deepEqual(await get("b", "me", 503), { error: "erasure_pending" });
  assert.deepEqual(await sync("b", 0, [note("late")], 503), { error: "erasure_pending" });
  await sql.exec("update lumi.erasures set retry_until=now()-interval '1 minute' where owner=repeat('e',64)");
  await erase("c", 503);
  assert.deepEqual((await rows()).map(({ owner }) => owner[0]), ["a", "b", "c", "f"]);
});

test("a previously verified read cannot recreate a profile after deletion and cleanup", async (t) => {
  await me("a");
  const verified = Promise.withResolvers(), resume = Promise.withResolvers();
  api = setup({ ...auth, async verify(token, purpose) {
    const identity = await auth.verify(token);
    if (token === "a" && !purpose) {
      verified.resolve();
      await resume.promise;
    }
    return identity;
  } });
  const delayed = get("a", "me", 503);
  await verified.promise;
  await erase("a");
  // Substitute an already-aged row as the migration owner. The restricted
  // runtime cannot move a real confirmation back in time.
  await sql.exec(`with old as (delete from lumi.erasures returning owner)
    insert into lumi.erasures(owner,started_at,confirmed_at)
    select owner,now()-interval '8 hours',now()-interval '7 hours' from old`);
  await me("b");
  assert.equal((await sql.query("select * from lumi.erasures")).rows.length, 0);
  const later = Date.now() + 7 * 60 * 60 * 1000;
  t.mock.method(Date, "now", () => later);
  resume.resolve();
  assert.deepEqual(await delayed, { error: "unavailable" });
  assert.equal((await sql.query("select * from lumi.accounts where owner=repeat('a',64)")).rows.length, 0);
});

test("server role cannot suspend users, remove erasure records or change schema", async () => {
  const code = await me("a");
  await assert.rejects(db.transaction((query) => query("update lumi.accounts set suspended=true where code=$1", [code])),
    { code: "42501" });
  await assert.rejects(db.transaction((query) => query("delete from lumi.erasures")), { code: "42501" });
  await assert.rejects(db.transaction((query) => query("alter table lumi.accounts add column secret text")), { code: "42501" });
  await sql.exec("insert into lumi.erasures(owner,started_at) values (repeat('b',64),now()-interval '1 year')");
  await db.transaction(async (query) => {
    await query("update lumi.erasures set confirmed_at=now()-interval '1 year'");
    await query("select lumi.prune_erasures()");
    assert.deepEqual(await query("select confirmed_at >= now() as fresh from lumi.erasures"), [{ fresh: true }]);
  });
  await sql.exec("create role lumi_other");
  const [other] = (await sql.query(`select has_function_privilege(
    'lumi_other','lumi.prune_erasures()','execute') as allowed`)).rows;
  assert.equal(other.allowed, false);
});

test("limits authenticated bursts and rejects excess operations before changing state", async () => {
  await me("a");
  await sync("a", 0, Array.from({ length: 101 }, () => note("max")), 400);
  for (let i = 2; i < 60; i++) await get("a");
  await get("a", "me", 429);
  assert.equal((await get("b")).revision, 0);
});

test("only Lumi's own hosting domains and native app can use the API by default", () => {
  assert.deepEqual(allowedOrigins(), new Set([
    "https://lumi.bhanusadhu.com", "capacitor://localhost",
    "https://lumi-ba457.web.app", "https://lumi-ba457.firebaseapp.com",
  ]));
  for (const origin of ["https://lumi-ba457.web.app.example.org", "https://other.firebaseapp.com", "http://lumi-ba457.web.app"]) {
    assert.equal(allowedOrigins().has(origin), false);
  }
});

test("opt-in test origins are limited to known loopback ports", () => {
  assert.equal(allowedOrigins().has("http://localhost:5173"), false);
  assert.equal(allowedOrigins("http://localhost:5173,http://127.0.0.1:4187").size, allowedOrigins().size + 2);
  for (const bad of ["*", "null", "http://localhost:8000", "http://localhost:5173.example.org"]) {
    assert.throws(() => allowedOrigins(bad), /Invalid development origin/);
  }
});

test("an atomic restore checks the entire revision, preserves ordering, and conflicts with stale unrelated edits", async () => {
  const first = await get("a");
  const titles = Array.from({ length: 145 }, (_, i) => ({ ...movie, id: "wd-Q" + (1000000 + i) }));
  const library = { ...first.library, movies: titles, ranked: titles.map((m) => m.id),
    notes: { [titles[0].id]: "restored" }, likes: ["sample"], following: ["example"] };
  const patch = { requestId: randomUUID(), baseRevision: 0, operations: [{ kind: "replace", library }] };
  const restored = await send("a", "sync", patch);
  assert.equal(restored.revision, 1);
  assert.deepEqual(restored.library.ranked, library.ranked);
  assert.deepEqual(restored.library.following, []);
  assert.deepEqual((await send("a", "sync", patch)).library.ranked, library.ranked);
  await sync("a", 0, [note("stale")], 409);
  await sync("a", 0, [{ kind: "replace", library: first.library }], 409);
  await sync("a", 1, [{ kind: "replace", library: first.library }, note("mixed")], 400);
  for (const change of [{ ranked: ["arrival", "arrival"] }, { ranked: ["arrival"], watchlist: ["arrival"] },
    { notes: { "wd-Q8999": "missing metadata" } }, { watchedOn: { arrival: "cinema" } }]) {
    await sync("a", 1, [{ kind: "replace", library: { ...first.library, ...change } }], 400);
  }
  assert.equal((await get("a")).revision, 1);
  assert.equal((await sync("a", 1, [{ kind: "replace", library: first.library }])).library.ranked.length, 0);
});

const nickname = (actor, code, name, status = 200) =>
  send(actor, "friends", { action: "nickname", code, name }, "POST", status);

test("only the viewer can read or edit a private friend label, including during a pending request", async () => {
  const a = await me("a"), b = await me("b"), c = await me("c");
  await nickname("a", b, "Unknown", 404);
  await nickname("a", a, "Myself", 404);
  await friends("b", "request", a);
  await nickname("a-unverified", b, "Not verified", 403);
  await send("a", "friends", { action: "nickname", code: b, owner: c, name: "Forged" }, "POST", 400);
  const reply = await nickname("a", b, "  Cine\u0301 club 🎞️  ");
  assert.deepEqual(reply.nicknames, { [b]: "Ciné club 🎞️" });
  assert.equal((await get("b", "friends")).nicknames, undefined);
  await nickname("b", a, "Teammate");
  await friends("a", "accept", b);
  assert.deepEqual((await get("a", "friends")).nicknames, { [b]: "Ciné club 🎞️" });
  assert.deepEqual((await get("b", "friends")).nicknames, { [a]: "Teammate" });
  assert.deepEqual(await get("b", "friends/" + a), { code: a, ranked: [] });
  assert.equal(JSON.stringify(await get("a")).includes("Ciné club"), false);
  await friends("c", "request", a);
  await friends("a", "accept", c);
  assert.equal((await get("c", "friends")).nicknames, undefined);
  await nickname("c", b, "Unrelated", 404);
  await nickname("a", b, "Family");
  assert.deepEqual((await get("a", "friends")).nicknames, { [b]: "Family" });
  await nickname("a", b, "   ");
  assert.equal((await get("a", "friends")).nicknames, undefined);
  assert.deepEqual((await get("b", "friends")).nicknames, { [a]: "Teammate" });
});

test("counts Unicode code points and rejects control-only, multi-line or spoofed labels", async () => {
  await me("a");
  const b = await me("b");
  await friends("a", "request", b);
  for (const name of ["👩‍💻 みき", "ليلى", "🪩".repeat(32)]) {
    assert.equal((await nickname("a", b, name)).nicknames[b], name);
  }
  for (const name of ["🪩".repeat(33), "a\nb", "a\u0000b", "a\u202Eb", "a\u2028b", "\u200D", "\uD800"]) {
    await nickname("a", b, name, 400);
  }
  assert.equal((await get("a", "friends")).nicknames[b], "🪩".repeat(32));
});

test("last-edge removal, decline, block and deletion scrub both viewers' private labels", async () => {
  const a = await me("a"), b = await me("b");
  const count = async () => (await sql.query("select * from lumi.friend_labels")).rows.length;
  const label = async () => {
    await nickname("a", b, "Friend A");
    await nickname("b", a, "Friend B");
    assert.equal(await count(), 2);
  };
  await friends("a", "request", b);
  await label();
  await friends("b", "decline", a);
  assert.equal(await count(), 0);
  await friends("a", "request", b);
  await friends("b", "accept", a);
  await friends("b", "request", a);
  await friends("a", "accept", b);
  await label();
  await friends("a", "unfollow", b);
  assert.equal(await count(), 2);
  await friends("a", "remove", b);
  assert.equal(await count(), 0);
  await friends("a", "request", b);
  await label();
  await friends("a", "block", b);
  assert.equal(await count(), 0);
  await nickname("a", b, "Still blocked", 404);
  await nickname("b", a, "Still blocked", 404);
  await friends("a", "unblock", b);
  await friends("a", "request", b);
  assert.equal((await get("a", "friends")).nicknames, undefined);
  await label();
  await erase("a");
  assert.equal(await count(), 0);
});

test("an open report can escalate to abuse without duplicates or a later downgrade", async () => {
  await me("a");
  const b = await me("b"), c = await me("c");
  const report = (code, reason) => send("a", "reports", { code, reason }, "POST", 204);
  await report(b, "spam");
  await report(c, "other");
  const rows = async () => (await sql.query(
    "select reason,created_at,resolution from lumi.reports order by target"
  )).rows;
  const original = await rows();
  for (const code of [b, c]) await report(code, "abuse");
  const escalated = await rows();
  assert.deepEqual(escalated.map((r) => r.created_at), original.map((r) => r.created_at));
  assert.deepEqual(escalated.map((entry) => entry.reason), ["abuse", "abuse"]);
  for (const reason of ["abuse", "spam", "other"]) await report(b, reason);
  assert.deepEqual(await rows(), escalated);
  await sql.exec("update lumi.reports set resolution='resolved'");
  await report(b, "other");
  assert.deepEqual((await rows()).map(({ reason, resolution }) => [reason, resolution]),
    [["other", null], ["abuse", "resolved"]]);
});

test("a failed timestamp update cannot undo a deletion and only the authorized token can replay it", async () => {
  const keys = await generateKeyPair("RS256");
  const now = Math.floor(Date.now() / 1000);
  const sign = (extra = {}, key = keys.privateKey) => new SignJWT({
    iss: "https://securetoken.google.com/lumi-tests", aud: "lumi-tests", sub: "test-owner",
    auth_time: now - 30, iat: now, exp: now + 3600, email_verified: true,
    firebase: { sign_in_provider: "password" }, ...extra,
  }).setProtectedHeader({ alg: "RS256", kid: "local" }).sign(key);
  const token = await sign();
  let state = "missing", deletes = 0, calls = 0;
  const identity = firebaseIdentity("lumi-tests", "test-key", async () => keys.publicKey, async (url) => {
    calls++;
    if (url.pathname.endsWith(":delete")) {
      deletes++;
      state = "missing";
      return Response.json({});
    }
    if (state === "missing") return Response.json({ error: { message: "USER_NOT_FOUND" } }, { status: 400 });
    if (state === "invalid") return Response.json({ error: { message: "INVALID_ID_TOKEN" } }, { status: 400 });
    if (state === "unknown") throw new Error("lookup timed out");
    return Response.json({ users: [{ localId: "test-owner", emailVerified: true, disabled: state === "disabled",
      validSince: String(state === "revoked" ? now : now - 60) }] });
  });
  let failAudit = true;
  const audited = {
    transaction: (run) => db.transaction((query) => run((text, params) => {
      if (failAudit && text.includes("set confirmed_at")) throw new Error("audit unavailable");
      return query(text, params);
    })),
  };
  api = createApi(audited, identity, new Set([origin]));
  await erase(token, 401); // A missing Firebase user alone is insufficient.
  assert.equal((await sql.query("select * from lumi.erasures")).rows.length, 0);
  state = "active";
  await me(token);
  await erase(token);
  const marker = async () => (await sql.query("select * from lumi.erasures")).rows[0];
  const erased = await marker();
  assert.equal(erased.confirmed_at, null);
  assert.equal(erased.retry_hash, createHash("sha256").update(token).digest("hex"));
  assert.equal(erased.retry_until.getTime(), (now + 270) * 1000);
  assert.equal((await sql.query("select * from lumi.accounts")).rows.length, 0);
  failAudit = false;
  await get(token, "me", 401);
  await get(token, "friends", 401);
  await sync(token, 0, [note("unwanted")], 401);
  await erase(await sign({ jti: "other-session" }), 401);
  await erase(await sign({ sub: "other-user" }), 401);
  await erase(await sign({ auth_time: now - 350 }), 401);
  const callsBeforeForgery = calls;
  const foreign = await generateKeyPair("RS256");
  await erase(await sign({}, foreign.privateKey), 401);
  await erase(await sign({ aud: "another-project" }), 401);
  assert.equal(calls, callsBeforeForgery);
  for (state of ["disabled", "revoked", "invalid"]) await erase(token, 401);
  state = "unknown";
  assert.deepEqual(await erase(token, 503), { error: "unavailable" });
  assert.equal((await marker()).confirmed_at, null);
  state = "missing";
  await erase(token);
  const confirmed = await marker();
  assert(confirmed.confirmed_at);
  await erase(token);
  assert.deepEqual(await marker(), confirmed);
  await sql.exec("update lumi.erasures set retry_until=now()-interval '1 second'");
  await erase(token, 401);
  assert.equal(deletes, 1);
  api = setup();
  await erase("b");
  const cleaned = (await sql.query("select * from lumi.erasures where owner=$1", [erased.owner])).rows[0];
  assert.equal(cleaned.retry_hash, null);
  assert.equal(cleaned.retry_until, null);
  assert.deepEqual(cleaned.started_at, erased.started_at);
  assert.deepEqual(cleaned.confirmed_at, confirmed.confirmed_at);
});

test("a failed database transaction never asks Firebase to erase an account", async () => {
  let attempts = 0;
  api = createApi({ transaction: async () => { throw new Error("unavailable"); } },
    { ...auth, async erase() { attempts++; } }, new Set([origin]));
  assert.deepEqual(await erase("a", 503), { error: "unavailable" });
  assert.equal(attempts, 0);
});
