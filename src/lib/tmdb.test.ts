import { afterEach, describe, expect, it, vi } from "vitest";
import type { TmdbFilm } from "../../backend/contracts";

const film = (id: number): TmdbFilm => ({
  id, title: "New Movie", runtime: 111, director: "Sam", genres: ["Drama"], language: "te",
  overview: "A fresh start", releaseDate: "2026-01-20", cast: ["Ravi"], trailer: "ID_12345678",
  poster: "/one.jpg", backdrop: "/two.jpg",
});

async function configured(enabled = true) {
  vi.stubEnv("VITE_TMDB_ENABLED", String(enabled));
  vi.stubEnv("VITE_LUMI_API_URL", "https://catalog.example.test");
  return import("./tmdb");
}
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.resetModules();
});

describe("TMDB catalog", () => {
  it("makes no requests until explicitly enabled, even with a configured account API", async () => {
    const send = vi.fn();
    vi.stubGlobal("fetch", send);
    const api = await configured(false);
    expect(api.tmdbEnabled).toBe(false);
    await expect(api.searchTmdb("Film", "en", 1, new AbortController().signal)).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });

  it("only builds image URLs for provider filenames", async () => {
    const { tmdbImage } = await configured();
    expect(tmdbImage("/ab_1-2.jpg", "w342")).toBe("https://image.tmdb.org/t/p/w342/ab_1-2.jpg");
    for (const invalid of ["/../a.jpg", "/a.jpg?name=x", "//evil.org/a.jpg", "http://host/a.jpg", "/a.svg", ""]) {
      expect(tmdbImage(invalid, "w780")).toBeUndefined();
    }
  });

  it("preserves stable IDs, validates previews and sends only query, page and language", async () => {
    const { searchTmdb } = await configured();
    const { getMovie, registerMovie } = await import("./movies");
    const { filmLanguages } = await import("./catalog");
    const { emptyLibrary, serializeLibrary } = await import("./library");
    const send = vi.fn().mockResolvedValue(Response.json({ more: true, results: [
      film(157336), film(579974), film(8000031), film(8000031), film(8000032), film(-2),
      { ...film(320), language: "en-XX", title: "" }, null,
    ] }));
    vi.stubGlobal("fetch", send);
    const signal = new AbortController().signal;
    const results = await searchTmdb("  A & B  ", "es-MX", 2, signal);
    expect(results.more).toBe(true);
    expect(results.movies.map((m) => m.id)).toEqual(["interstellar", "wd-Q60424165", "tmdb-8000031", "tmdb-8000032"]);
    expect(results.movies[0]).toBe(getMovie("interstellar"));
    expect(getMovie("tmdb-8000031")).toBeUndefined();
    expect(filmLanguages("tmdb-8000031")).toEqual(["te"]);
    const chosen = registerMovie(results.movies[2]);
    expect(chosen.source).toBe("https://www.themoviedb.org/movie/8000031");
    const backup = JSON.parse(serializeLibrary({ ...emptyLibrary(), watchlist: [chosen.id] }));
    expect(backup).toEqual({ ...emptyLibrary(), watchlist: ["tmdb-8000031"] });
    const [url, init] = send.mock.calls[0];
    expect(url).toBe("https://catalog.example.test/v1/catalog");
    expect(init).toMatchObject({ method: "POST", credentials: "omit", referrerPolicy: "no-referrer" });
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(init.body)).toEqual({ kind: "search", language: "es", page: 2, query: "A & B" });
    await searchTmdb("aa", "en", 11, signal);
    await searchTmdb(" ", "en", 1, signal);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("bounds shared film lookups, preserves order and ignores unrelated records", async () => {
    await configured();
    const { lookupMovies } = await import("./movie-search");
    const send = vi.fn(async (_url, init) => {
      const { ids } = JSON.parse(init.body);
      return Response.json({ results: [...ids.map(film).reverse(), film(150)] });
    });
    vi.stubGlobal("fetch", send);
    const ids = Array.from({ length: 30 }, (_, i) => "tmdb-" + (9000000 + i));
    expect((await lookupMovies(ids, "fr")).map((movie) => movie.id)).toEqual(ids.slice(0, 25));
    expect(send.mock.calls.map(([, init]) => JSON.parse(init.body).ids.length)).toEqual([12, 12, 1]);
  });

  it("cancels stale searches, respects Retry-After and resets for another session", async () => {
    const { searchTmdb, clearTmdbCache } = await configured();
    vi.useFakeTimers();
    const send = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "2" } }))
      .mockResolvedValueOnce(Response.json({ results: [film(403)] }));
    vi.stubGlobal("fetch", send);
    const run = () => searchTmdb("New Movie", "en", 1, new AbortController().signal);
    await expect(run()).rejects.toThrow();
    await expect(run()).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(2000);
    const pending = run();
    clearTmdbCache();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(send).toHaveBeenCalledTimes(2);
    expect(vi.getTimerCount()).toBe(0);
  });
});

it("only uses a unique Wikidata movie number for films outside the bundled gallery list", async () => {
  await configured();
  const { fetchMovieDetails, clearMovieSearchCache } = await import("./movie-search");
  const { posterGallery } = await import("./artwork");
  const id = "wd-Q100000009";
  const row = (number: string) => ({
    film: { value: "http://www.wikidata.org/entity/Q100000009" }, filmLabel: { value: "Movie" },
    titleProperty: { value: "http://www.wikidata.org/prop/direct/P4947" },
    titleId: { value: number },
  });
  const query = async (...values: string[]) => {
    const send = vi.fn().mockResolvedValue(Response.json({ results: { bindings: values.map(row) } }));
    vi.stubGlobal("fetch", send);
    await fetchMovieDetails([id], "en", new AbortController().signal);
    expect(send.mock.calls[0][0].searchParams.get("query")).toContain("wdt:P4947");
    return posterGallery(id);
  };
  expect(await query("8000031", "8000031")).toBe("https://www.themoviedb.org/movie/8000031/images/posters");
  expect(await query("8000031", "8000032")).toBeUndefined();
  expect(await query("8000031/redirect")).toBeUndefined();
  expect(await query("157336")).toBeUndefined();
  await query("8000031");
  clearMovieSearchCache();
  expect(posterGallery(id)).toBeUndefined();
});

it("uses public facts for matched releases even when the device has a private import with the same ID", async () => {
  const { tmdbReleases } = await configured();
  const { registerMovie, validateMovie } = await import("./movies");
  registerMovie(validateMovie({ id: "wd-Q60424165", title: "Private label" })!);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ results: [film(579974)] })));
  const movies = await tmdbReleases("en", new AbortController().signal);
  expect(movies[0]).toMatchObject({ id: "wd-Q60424165", title: "RRR" });
});
