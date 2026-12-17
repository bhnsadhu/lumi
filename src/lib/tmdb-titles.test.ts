import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { filmLanguages } from "./catalog";
import { clearLanguageCache } from "./film-languages";
import { emptyLibrary, hydrateLibrary, serializeLibrary } from "./library";
import { clearRegisteredMovies, getMovie, registerMovie, type Movie } from "./movies";
import { clearTmdbTitles, purgeTmdbTitles, rememberTmdbTitle, watchTmdbTitles } from "./tmdb-titles";

const movie: Movie = {
  id: "tmdb-42", title: "A film", director: "A director", runtime: 112, year: 2016, genres: ["Drama"],
  description: "A plot", poster: "/image.jpg", source: "https://example.org", releaseDate: "2016-05-30",
};
const library = { ...emptyLibrary(), watchlist: [movie.id] };
const guest = "lumi-tmdb-titles-v1:guest";
const day = 86_400_000;
const now = Date.UTC(2026, 11, 12);
const storage = new Map<string, string>();
const cached = () => JSON.parse(storage.get(guest) ?? "[]");

function endSession() {
  clearTmdbTitles();
  clearRegisteredMovies();
  clearLanguageCache();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(now);
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value),
    removeItem: (key: string) => storage.delete(key),
  });
});
afterEach(() => {
  endSession();
  storage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("local TMDB title cache", () => {
  it("keeps unselected previews private and writes only basic fields for a library ID", () => {
    const refresh = vi.fn();
    const stop = watchTmdbTitles(undefined, emptyLibrary(), refresh);
    rememberTmdbTitle(movie, "te");
    rememberTmdbTitle({ ...movie, id: "tmdb-43" }, "fr");
    expect(getMovie(movie.id)).toBeUndefined();
    expect(refresh).not.toHaveBeenCalled();
    registerMovie(movie);
    rememberTmdbTitle({ ...movie, runtime: 119 }, "te");
    expect(getMovie(movie.id)?.runtime).toBe(119);
    expect(refresh).toHaveBeenCalledOnce();
    expect(storage.size).toBe(0);
    stop();

    watchTmdbTitles(undefined, library, vi.fn());
    expect(cached()).toEqual([{ id: movie.id, title: movie.title, genres: ["Drama"], director: movie.director,
      language: "te", year: 2016, runtime: 119, fetched: now }]);
    expect(JSON.parse(serializeLibrary(library))).toEqual(library);
    watchTmdbTitles(undefined, emptyLibrary(), vi.fn());
    expect(storage.size).toBe(0);
    watchTmdbTitles(undefined, library, vi.fn());
    expect(cached()[0].runtime).toBe(119);
  });

  it("fills a synchronized placeholder immediately, restores it offline and expires it from the original fetch", () => {
    const refresh = vi.fn();
    watchTmdbTitles(undefined, hydrateLibrary(library), refresh);
    expect(getMovie(movie.id)?.title).toBe("TMDB #42");
    rememberTmdbTitle(movie, "te");
    expect(getMovie(movie.id)?.title).toBe(movie.title);
    expect(refresh).toHaveBeenCalledOnce();
    endSession();

    vi.setSystemTime(now + 29 * day);
    watchTmdbTitles(undefined, hydrateLibrary(library), refresh);
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(getMovie(movie.id)).toMatchObject({ title: movie.title, description: "", poster: "",
      source: "https://www.themoviedb.org/movie/42" });
    expect(filmLanguages(movie.id)).toEqual(["te"]);
    expect(cached()[0].fetched).toBe(now);
    endSession();

    vi.setSystemTime(now + 30 * day);
    watchTmdbTitles(undefined, hydrateLibrary(library), refresh);
    expect(getMovie(movie.id)?.title).toBe("TMDB #42");
    expect(filmLanguages(movie.id)).toEqual([]);
    expect(storage.size).toBe(0);
  });

  it("isolates account titles, ranks and notes from guest data, then purges the signed-out account", () => {
    watchTmdbTitles(undefined, hydrateLibrary(library), vi.fn());
    rememberTmdbTitle(movie, "te");
    endSession();

    const personal = { ...emptyLibrary(), ranked: [movie.id], notes: { "tmdb-43": "private note" } };
    watchTmdbTitles("guest", hydrateLibrary(personal), vi.fn());
    expect(getMovie(movie.id)?.title).toBe("TMDB #42");
    rememberTmdbTitle({ ...movie, title: "Signed-in title" }, "fr");
    rememberTmdbTitle({ ...movie, id: "tmdb-43", title: "Noted title" }, "en");
    const signedIn = storage.get("lumi-tmdb-titles-v1:user:guest");
    expect(signedIn).toContain("Signed-in title");
    expect(signedIn).toContain("Noted title");
    expect(signedIn).not.toContain("private note");
    endSession();

    watchTmdbTitles("another", hydrateLibrary(personal), vi.fn());
    expect(getMovie(movie.id)?.title).toBe("TMDB #42");
    purgeTmdbTitles("guest");
    expect([...storage.keys()]).toEqual([guest]);
    endSession();
    watchTmdbTitles(undefined, hydrateLibrary(library), vi.fn());
    expect(getMovie(movie.id)?.title).toBe(movie.title);
  });

  it("validates stored timestamps, language and film fields, and drops injected URLs and plots", () => {
    const valid = { ...movie, language: "fr", fetched: now };
    storage.set(guest, JSON.stringify([null, { ...valid, id: "tmdb-90" },
      { ...valid, runtime: -5 }, { ...valid, language: "not a code" }, { ...valid, fetched: now + day },
      { ...valid, id: "wd-Q1" }, { ...valid, id: "tmdb-43" }]));
    watchTmdbTitles(undefined, hydrateLibrary({ ...library, ranked: ["tmdb-43"] }), vi.fn());
    expect(getMovie(movie.id)?.title).toBe("TMDB #42");
    expect(getMovie("tmdb-90")).toBeUndefined();
    expect(getMovie("wd-Q1")).toBeUndefined();
    expect(getMovie("tmdb-43")).toMatchObject({ title: movie.title, description: "", poster: "" });
    expect(cached()).toHaveLength(1);
    expect(storage.get(guest)).not.toContain("example.org");
    expect(storage.get(guest)).not.toContain("A plot");
  });

  it("bounds preview retention and tolerates blocked local storage", () => {
    for (let id = 1; id <= 401; id++) rememberTmdbTitle({ ...movie, id: "tmdb-" + id }, "");
    watchTmdbTitles(undefined, hydrateLibrary({ ...library, ranked: ["tmdb-1", "tmdb-401"] }), vi.fn());
    expect(getMovie("tmdb-1")?.title).toBe("TMDB #1");
    expect(getMovie("tmdb-401")?.title).toBe(movie.title);
    endSession();
    vi.stubGlobal("localStorage", undefined);
    watchTmdbTitles("another", hydrateLibrary(library), vi.fn());
    rememberTmdbTitle(movie, "fr");
    expect(getMovie(movie.id)?.title).toBe(movie.title);
    purgeTmdbTitles("another");
  });
});
