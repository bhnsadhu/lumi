import assert from "node:assert/strict";
import { test } from "node:test";
import { allowedOrigins, createApi } from "../api.ts";
import { tmdbCatalog } from "../catalog.ts";

const origin = "https://lumi.bhanusadhu.com";
const search = { kind: "search", language: "fr", query: "Le Voyage" };
const releases = { kind: "releases", language: "es" };
const movies = (...ids) => ({ kind: "movies", ids, language: "en" });
const movie = { adult: false, id: 15, title: "Title" };
const empty = {
  id: 15, title: "Title", releaseDate: "", runtime: 0, director: "", genres: [],
  overview: "", language: "", poster: "", backdrop: "", cast: [], trailer: "",
};
function setup(t, provider, token = "server-test") {
  const forbidden = t.mock.fn(() => { throw new Error("unexpected account access"); });
  const send = t.mock.fn(provider);
  const api = createApi({ transaction: forbidden }, { verify: forbidden }, allowedOrigins(), tmdbCatalog(token, send));
  t.after(() => assert.equal(forbidden.mock.callCount(), 0));
  async function request(body, status = 200, options = {}) {
    const method = options.method ?? "POST";
    const response = await api(new Request("https://example.test/v1/catalog" + (options.path ?? ""), {
      method, body: method === "POST" ? JSON.stringify(body) : undefined,
      headers: { Origin: origin, "Content-Type": "application/json", ...options.headers },
    }));
    const json = await response.json();
    assert.equal(response.status, status, JSON.stringify(json));
    assert.equal(response.headers.get("cache-control"), "private, no-store");
    assert.ok(!JSON.stringify(json).includes("server-test"));
    if (status === 429) {
      assert.equal(response.headers.get("access-control-expose-headers"), "Retry-After");
      assert.ok(Number(response.headers.get("retry-after")) >= 1);
    }
    return { json, headers: response.headers };
  }
  return { request, send };
}

test("anonymous catalog reads require an allowed origin, a strict bounded POST and server configuration", async (t) => {
  const { request, send } = setup(t, () => Response.json({ results: [] }), "");
  await request(search, 403, { headers: { Origin: "https://example.org" } });
  await request(search, 404, { method: "GET" });
  await request(search, 404, { path: "?query=le" });
  await request(search, 400, { headers: { "Content-Type": "text/plain" } });
  await request({ ...search, query: "a".repeat(2048) }, 413);
  for (const value of [
    ...["", " a ", "a".repeat(161), "a\0b", "ab\ud800"].map((query) => ({ ...search, query })),
    ...[0, 1.5, 11, "1"].map((page) => ({ ...search, page })),
    ...[0, 1.2, -1, 10_000_000_000, "3"].map((id) => movies(id)),
    movies(), movies(...Array(13).fill(1)), { ...search, language: "de" }, { ...movies(1), poster: "x" },
    { ...releases, page: 3 }, { ...search, owner: "private" }, { ...search, kind: "other" },
  ]) await request(value, 400);
  assert.deepEqual((await request(search, 503)).json, { error: "unavailable" });
  assert.equal(send.mock.callCount(), 0);
});

test("search sends only public fields and drops adult, unclassified, duplicate or malformed results", async (t) => {
  const { request, send } = setup(t, () => Response.json({
    total_pages: 20, results: [
      null, { ...movie, id: 1, adult: true }, { id: 2, title: "Missing flag" },
      { ...movie, id: 3, adult: "false" }, { ...movie, id: -1 }, { ...movie, id: 4, title: " " },
      { ...movie, id: 5, release_date: "2025-02-29" }, { ...movie, id: 6, title: "Bad\0title" },
      { ...movie, id: 7, poster_path: "https://example.org/x.jpg", backdrop_path: "/../x.jpg" },
      { ...movie, release_date: "2024-02-29", genre_ids: [16, 16, 18, 878, 99999], original_language: "ja",
        poster_path: "/j1.jpg", backdrop_path: "/b.jpg", overview: " Story.\n", secret: "server-test" },
      movie,
    ],
  }));
  const query = "Le Voyage &page=4";
  const { json, headers } = await request({ ...search, query: " " + query + " " }, 200,
    { headers: { Origin: "capacitor://localhost", Authorization: "Bearer user-token", Cookie: "sid=private" } });
  assert.equal(headers.get("access-control-allow-origin"), "capacitor://localhost");
  assert.deepEqual(json, {
    more: true, results: [{ ...empty, id: 7 }, { ...empty, releaseDate: "2024-02-29",
      genres: ["Animation", "Drama", "Sci-Fi"], language: "ja", poster: "/j1.jpg", backdrop: "/b.jpg", overview: "Story." }],
  });
  const [url, init] = send.mock.calls[0].arguments;
  assert.equal(url.origin + url.pathname, "https://api.themoviedb.org/3/search/movie");
  assert.deepEqual(Object.fromEntries(url.searchParams), { query, language: "fr-FR", page: "1", include_adult: "false" });
  assert.deepEqual(init.headers, { Authorization: "Bearer server-test", Accept: "application/json" });
  assert.equal(init.credentials, "omit");
  assert.equal(init.redirect, "error");
  assert.ok(init.signal instanceof AbortSignal);
  await request({ ...search, query, page: 1 });
  assert.equal(send.mock.callCount(), 1);
  assert.equal((await request({ ...search, query, page: 10 })).json.more, false);
  await request({ ...search, query, language: "en" });
  assert.equal(send.mock.callCount(), 3);
});

test("detail batches match IDs, select approved media and omit unavailable films", async (t) => {
  const trailer = { key: "aZbD0123_-w", site: "YouTube", type: "Trailer", official: true };
  const { request, send } = setup(t, (url) => {
    const id = Number(url.pathname.split("/").at(-1));
    if (id === 1) return new Response(null, { status: 404 });
    if (id === 2) return Response.json({ ...movie, id, adult: true });
    if (id === 3) return Response.json(movie);
    if (id === 4) return Response.json({ title: "Unknown", id });
    return Response.json({
      ...movie, id, runtime: 125, genres: [{ id: 28 }, { id: 10402 }],
      credits: { cast: [4, 0, 3, 2, 5, 1].map((order) => ({ order, name: "Cast " + order })),
        crew: [{ job: "Writer", name: "Other" }, { job: "Director", name: "One" }, { job: "Director", name: "Two" }] },
      videos: { results: [
        { ...trailer, key: "unofficial1", official: false }, { ...trailer, key: "bad/url.jpg" },
        { ...trailer, key: "nonYouTube1", site: "Other" }, { ...trailer, key: "notTrailer1", type: "Teaser" }, trailer,
      ] },
    });
  });
  const { json } = await request(movies(1, 2, 15, 3, 4, 15));
  assert.deepEqual(json, { results: [{ ...empty, runtime: 125, genres: ["Action", "Music"],
    director: "One & Two", trailer: trailer.key, cast: ["Cast 0", "Cast 1", "Cast 2", "Cast 3", "Cast 4"] }] });
  await request(movies(15, 1));
  assert.equal(send.mock.callCount(), 5);
  const [url] = send.mock.calls[2].arguments;
  assert.equal(url.pathname, "/3/movie/15");
  assert.deepEqual(Object.fromEntries(url.searchParams), { language: "en-US", append_to_response: "credits,videos" });
});

test("new releases use sixty UTC days through today, ordered by popularity, with local date validation", async (t) => {
  t.mock.method(Date, "now", () => Date.parse("2024-03-01T00:00:00Z"));
  const { request, send } = setup(t, () => Response.json({
    results: ["2024-01-01", "2024-01-02", "2024-03-02", "2024-03-01", ""]
      .map((release_date, i) => ({ ...movie, release_date, id: i + 1 })),
  }));
  const { json } = await request(releases);
  assert.deepEqual(json.results.map((item) => item.releaseDate), ["2024-01-02", "2024-03-01"]);
  const [url] = send.mock.calls[0].arguments;
  assert.equal(url.pathname, "/3/discover/movie");
  assert.deepEqual(Object.fromEntries(url.searchParams), {
    language: "es-ES", include_adult: "false", include_video: "false", sort_by: "popularity.desc",
    "primary_release_date.gte": "2024-01-02", "primary_release_date.lte": "2024-03-01",
  });
});

test("overlapping batches share lookups, preserve input order and bound provider concurrency", async (t) => {
  let active = 0, highWater = 0;
  const { request, send } = setup(t, async (url) => {
    highWater = Math.max(highWater, ++active);
    await new Promise((resolve) => setImmediate(resolve));
    active--;
    return Response.json({ ...movie, id: Number(url.pathname.split("/").at(-1)) });
  });
  const ids = Array.from({ length: 12 }, (_, i) => i + 1);
  const batches = [ids, [6, 3, 2, 1], [12, 2, 13]];
  const responses = await Promise.all(batches.map((batch) => request(movies(...batch))));
  assert.deepEqual(responses.map(({ json }) => json.results.map(({ id }) => id)), batches);
  assert.equal(send.mock.callCount(), 13);
  assert.equal(highWater, 4);
});

test("provider Retry-After pauses uncached lookups without dropping cached results or disclosing errors", async (t) => {
  let now = Date.parse("2026-01-01T00:00:00Z");
  t.mock.method(Date, "now", () => now);
  let limited = false;
  const { request, send } = setup(t, () => limited
    ? new Response("server-test", { status: 429, headers: { "Retry-After": "50" } })
    : Response.json({ results: [] }));
  await request(search);
  limited = true;
  const response = await request(releases, 429);
  assert.equal(response.headers.get("retry-after"), "50");
  assert.deepEqual(response.json, { error: "rate_limited" });
  now += 10_000;
  assert.equal((await request(movies(1), 429)).headers.get("retry-after"), "40");
  await request(search);
  assert.equal(send.mock.callCount(), 2);
  limited = false;
  now += 40_000;
  await request(releases);
  now += 300_000;
  await request(search);
  assert.equal(send.mock.callCount(), 4);
});

test("provider burst budget is shared across origins and recovers without a retry loop", async (t) => {
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const { request, send } = setup(t, () => Response.json({ results: [] }));
  for (let i = 0; i < 24; i++) await request({ ...search, query: "film " + i });
  await request(releases, 429, { headers: { Origin: "capacitor://localhost" } });
  assert.equal(send.mock.callCount(), 24);
  now += 1000;
  await request(releases);
  assert.equal(send.mock.callCount(), 25);
});

test("a rejected read token pauses queued work without treating it as an account sign-out", async (t) => {
  const { request, send } = setup(t, () => new Response("server-test", { status: 401 }));
  const failed = await request(movies(1, 2, 3, 4, 5, 6), 503);
  assert.deepEqual(failed.json, { error: "unavailable" });
  assert.equal(failed.headers.get("retry-after"), "60");
  await request(search, 503);
  assert.equal(send.mock.callCount(), 4);
});

test("one deadline covers an entire movie batch and prevents timed-out queued requests", async (t) => {
  const controller = new AbortController();
  const timeout = t.mock.method(AbortSignal, "timeout", () => controller.signal);
  const { request, send } = setup(t, (_, { signal }) => new Promise((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason), { once: true });
  }));
  const pending = request(movies(1, 2, 3, 4, 5, 6), 503);
  await new Promise((resolve) => setImmediate(resolve));
  controller.abort();
  await pending;
  assert.equal(timeout.mock.callCount(), 1);
  assert.equal(timeout.mock.calls[0].arguments[0], 6000);
  assert.equal(send.mock.callCount(), 4);
});

test("provider failures, malformed JSON and oversized bodies return an opaque error and can recover", async (t) => {
  const responses = [
    () => { throw new Error("server-test"); },
    () => new Response("server-test"), () => Response.json({ results: Array(21).fill(movie) }),
    () => Response.json({ results: [], extra: "x".repeat(1024 * 1024) }), () => Response.json({ results: [] }),
  ];
  const { request } = setup(t, () => responses.shift()());
  while (responses.length > 1) assert.deepEqual((await request(search, 503)).json, { error: "unavailable" });
  assert.deepEqual((await request(search)).json.results, []);
});

test("a failed provider connection for one movie keeps the rest of a batch available", async (t) => {
  const { request } = setup(t, (url) => {
    if (url.pathname.endsWith("/10")) throw new Error("disconnected");
    return Response.json(movie);
  });
  const { json } = await request(movies(10, 15));
  assert.deepEqual(json.results, [empty]);
});
