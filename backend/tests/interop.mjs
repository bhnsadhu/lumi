// Uses the client application's installed Vite to run its unmodified TS modules.
// Kept separate so the standalone server tests need no frontend dependencies.
import assert from "node:assert/strict";
import { after, before, beforeEach, test } from "node:test";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import { PGlite } from "@electric-sql/pglite";
import { createApi, allowedOrigins } from "../api.ts";
import { syncBody, applyChanges, visibleRanking } from "../domain.ts";

const root = fileURLToPath(new URL("../../", import.meta.url));
const client = await createServer({
  root, configFile: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
const { AccountSync } = await client.ssrLoadModule("/src/lib/account-sync.ts");
const { emptyLibrary, rankMovie, unrankMovie } = await client.ssrLoadModule("/src/lib/library.ts");
const { registerMovie, movies } = await client.ssrLoadModule("/src/lib/movies.ts");
const { browseFilms } = await client.ssrLoadModule("/src/lib/catalog.ts");
const { cleanLibrary, libraryChanges } = await client.ssrLoadModule("/src/lib/library-sync.ts");
const postgres = new PGlite();
const database = {
  transaction: (run) => postgres.transaction(async (tx) => {
    await tx.query("set local role lumi_api");
    return run(async (sql, args) => (await tx.query(sql, args)).rows);
  }),
};
before(async () => {
  await postgres.exec(await readFile(new URL("../schema.sql", import.meta.url), "utf8"));
  await postgres.exec("create role lumi_api");
  await postgres.exec(await readFile(new URL("../grants.sql", import.meta.url), "utf8"));
  await postgres.exec(await readFile(new URL("../erasure-retention.sql", import.meta.url), "utf8"));
});
beforeEach(async () => { await postgres.exec("truncate lumi.accounts,lumi.erasures cascade"); });
after(async () => {
  await client.close();
  await postgres.close();
});

function memory() {
  const backing = new Map();
  return { getItem: (key) => backing.get(key) ?? null, setItem: (key, value) => backing.set(key, value),
    removeItem: (key) => backing.delete(key) };
}
function connection() {
  const api = createApi(database, {
    async verify() { return { owner: "a".repeat(64), verified: true, signedInAt: Date.now() / 1000 }; },
  }, allowedOrigins());
  const request = async (route, signal, body) => {
    const response = await api(new Request("https://example.test/v1/" + route, {
      method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined, signal,
      headers: { Origin: "capacitor://localhost", Authorization: "Bearer test", "Content-Type": "application/json" },
    }));
    const result = await response.json();
    if (!response.ok) throw Object.assign(new Error(result.error), { code: result.error });
    return result;
  };
  return { get: (signal) => request("me", signal), send: (patch, signal) => request("sync", signal, patch) };
}

test("all catalog movies sync and only ranked titles appear in the top 25 shared with friends", () => {
  const ids = browseFilms(movies).map(({ id }) => id);
  // Use independent small libraries to exercise each title in the friends feed.
  for (let start = 0; start < ids.length; start += 25) {
    const batch = ids.slice(start, start + 25);
    let state = { revision: 0, clocks: {}, library: emptyLibrary() };
    for (const field of ["watchlist", "ranked"]) {
      const next = { ...emptyLibrary(), [field]: batch };
      const operations = libraryChanges(state.library, next);
      const payload = { requestId: crypto.randomUUID(), baseRevision: state.revision, operations };
      state = applyChanges(state, syncBody.parse(JSON.parse(JSON.stringify(payload))));
      assert.deepEqual(cleanLibrary(state.library), cleanLibrary(next));
      assert.deepEqual(visibleRanking(state.library), field === "ranked" ? batch : []);
    }
  }
});

test("client-generated changes preserve reaction order, watch history, private metadata and a full restore", async () => {
  const remote = connection();
  const session = new AccountSync("sample", remote, memory());
  await session.sync();
  const manual = registerMovie({ id: "custom-" + crypto.randomUUID(), title: "Unlisted title" });
  const online = registerMovie({ id: "wd-Q25188", title: "Inception", runtime: 148, year: 2010, director: "Christopher Nolan" });
  let library = emptyLibrary();
  async function apply(next, replace = false) {
    session.update(next, replace);
    await session.sync();
    const state = session.getSnapshot();
    assert.equal(state.status, "synced", state.error);
    assert.deepEqual(cleanLibrary((await remote.get()).library), cleanLibrary(next));
    library = state.library;
  }
  await apply({ ...library, watchlist: [manual.id, online.id, "whiplash"], notes: { [manual.id]: "Private note" } });
  await apply(rankMovie(library, online.id, "okay", 0));
  await apply(rankMovie(library, "arrival", "liked", 0));
  await apply({ ...library, watchedOn: { arrival: "cinema" }, services: ["mubi", "apple"] });
  await apply(rankMovie(library, manual.id, "liked", 1));
  await apply(rankMovie(library, online.id, "liked", 0));
  await apply(unrankMovie(library, "arrival"));
  await apply({ ...library, watchlist: ["whiplash", "arrival"] });
  await apply({ ...library, watchlist: ["arrival", "whiplash"] });
  await apply({ ...library, watchlist: ["parasite", "arrival", "whiplash"] });
  await apply({ ...emptyLibrary(), watchlist: ["past-lives", "aftersun"] }, true);
  await apply(emptyLibrary(), true);
  session.close();
});

test("independent installations merge distinct notes and detect same-note conflicts before an explicit resolution", async () => {
  const a = new AccountSync("sample", connection(), memory());
  const b = new AccountSync("sample", connection(), memory());
  await a.sync();
  await b.sync();
  a.update({ ...emptyLibrary(), notes: { arrival: "first" } });
  await a.sync();
  b.update({ ...emptyLibrary(), notes: { whiplash: "second" } });
  await b.sync();
  assert.deepEqual(b.getSnapshot().library.notes, { arrival: "first", whiplash: "second" });
  b.update({ ...b.getSnapshot().library, notes: { ...b.getSnapshot().library.notes, arrival: "new cloud" } });
  await b.sync();
  a.update({ ...a.getSnapshot().library, notes: { arrival: "draft" } });
  await a.sync();
  assert.equal(a.getSnapshot().status, "conflict");
  assert.equal(a.getSnapshot().library.notes.arrival, "draft");
  await a.resolve("cloud");
  assert.equal(a.getSnapshot().library.notes.arrival, "new cloud");
  a.close();
  b.close();
});

test("relaunch after a lost acknowledgement replays one transaction without duplicating a saved film", async () => {
  const storage = memory();
  const remote = connection();
  const lost = new AccountSync("sample", {
    ...remote,
    async send(patch, signal) {
      await remote.send(patch, signal);
      throw Object.assign(new Error("lost acknowledgement"), { code: "offline" });
    },
  }, storage);
  await lost.sync();
  lost.update({ ...emptyLibrary(), watchlist: ["arrival"] });
  await lost.sync();
  assert.equal(lost.getSnapshot().status, "offline");
  lost.close();
  const relaunched = new AccountSync("sample", remote, storage);
  await relaunched.sync();
  const result = await remote.get();
  assert.equal(result.revision, 1);
  assert.deepEqual(result.library.watchlist, ["arrival"]);
  assert.equal(relaunched.getSnapshot().pendingCount, 0);
  relaunched.close();
});

test("an edit during a refresh cannot silently advance to another installation's revision", async () => {
  const remote = connection();
  let refresh;
  const a = new AccountSync("sample", {
    ...remote,
    async get(signal) {
      const result = await remote.get(signal);
      if (refresh) await refresh;
      return result;
    },
  }, memory());
  const b = new AccountSync("sample", connection(), memory());
  await a.sync();
  await b.sync();
  b.update({ ...emptyLibrary(), notes: { arrival: "different installation" } });
  await b.sync();
  let resume;
  refresh = new Promise((resolve) => { resume = resolve; });
  const pending = a.sync();
  a.update({ ...emptyLibrary(), notes: { arrival: "edited during refresh" } });
  resume();
  await pending;
  assert.equal(a.getSnapshot().status, "conflict");
  assert.equal(a.getSnapshot().library.notes.arrival, "edited during refresh");
  assert.equal((await remote.get()).library.notes.arrival, "different installation");
  a.close();
  b.close();
});

test("passive refresh in a second browser tab cannot erase an offline queue", async () => {
  const storage = memory();
  const a = new AccountSync("sample", {
    ...connection(), async send() { throw Object.assign(new Error("offline"), { code: "offline" }); },
  }, storage);
  await a.sync();
  const b = new AccountSync("sample", connection(), storage);
  a.update({ ...emptyLibrary(), notes: { arrival: "offline draft" } });
  await a.sync();
  assert.equal(a.getSnapshot().pendingCount, 1);
  await b.sync();
  b.close();
  a.close();
  const relaunched = new AccountSync("sample", connection(), storage);
  assert.equal(relaunched.getSnapshot().library.notes.arrival, "offline draft");
  assert.equal(relaunched.getSnapshot().pendingCount, 1);
  await relaunched.sync();
  assert.equal(relaunched.getSnapshot().pendingCount, 0);
  relaunched.close();
});

test("a lost acknowledgement cannot rebase an unsent draft over another device", async () => {
  const remote = connection();
  const storage = memory();
  let wasLost = false;
  const a = new AccountSync("sample", {
    ...remote,
    async send(patch, signal) {
      const result = await remote.send(patch, signal);
      if (!wasLost) {
        wasLost = true;
        throw Object.assign(new Error("lost acknowledgement"), { code: "offline" });
      }
      return result;
    },
  }, storage);
  await a.sync();
  a.update({ ...emptyLibrary(), watchlist: ["arrival"] });
  await a.sync();
  assert.equal(a.getSnapshot().status, "offline");
  const b = new AccountSync("sample", connection(), memory());
  await b.sync();
  b.update({ ...b.getSnapshot().library, notes: { whiplash: "other device" } });
  await b.sync();
  a.update({ ...a.getSnapshot().library, notes: { whiplash: "my draft" } });
  await a.sync();
  assert.equal((await remote.get()).library.notes.whiplash, "other device");
  assert.equal(a.getSnapshot().status, "conflict");
  a.close();
  b.close();
  const reopened = new AccountSync("sample", remote, storage);
  await reopened.sync();
  assert.equal(reopened.getSnapshot().status, "conflict");
  assert.equal(reopened.getSnapshot().library.notes.whiplash, "my draft");
  assert.equal((await remote.get()).library.notes.whiplash, "other device");
  await reopened.resolve("device");
  assert.equal((await remote.get()).library.notes.whiplash, "my draft");
  reopened.close();
});

test("TMDB-only choices survive sync and restore without copying catalog data", async () => {
  const api = connection();
  const sync = new AccountSync("tmdb-viewer", api, memory());
  await sync.sync();
  const film = registerMovie({ id: "tmdb-887766", title: "Temporary title", year: 2024,
    genres: ["Drama"], runtime: 95, director: "", description: "Temporary plot", poster: "" });
  const saved = { ...emptyLibrary(), watchlist: [film.id], notes: { [film.id]: "Watch Tuesday" } };
  sync.update(saved);
  await sync.sync();
  const first = await api.get();
  assert.deepEqual(first.library.watchlist, [film.id]);
  assert.deepEqual(first.library.movies, []);
  assert.ok(!JSON.stringify(first).includes("Temporary"));
  const ranked = rankMovie(sync.getSnapshot().library, film.id, "liked", 0);
  sync.update(ranked, true);
  await sync.sync();
  const final = await api.get();
  assert.deepEqual(visibleRanking(final.library), [film.id]);
  assert.equal(final.library.notes[film.id], "Watch Tuesday");
  assert.deepEqual(final.library.watchlist, []);
  assert.ok(!JSON.stringify(final).includes("Temporary"));
  sync.close();
});
