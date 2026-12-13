import { afterEach, describe, expect, it, vi } from "vitest";
import { emptyLibrary, hydrateLibrary, parseBackup, serializeLibrary } from "./library";
import { lookupMovies, searchMovies } from "./movie-search";
import { getMovie, isRemoteMovie, registerMovie, validateMovie } from "./movies";

const manual = "custom-906005e8-5531-41d5-a6ca-b72a7a10362c";
const film = "wd-Q25188";
const title = "Inception";

function rows(id: string, label: string, values: Record<string, string>[]) {
  return values.map((value) => Object.fromEntries(
    Object.entries({ film: "http://www.wikidata.org/entity/" + id, filmLabel: label, ...value })
      .map(([key, text]) => [key, { value: text }]),
  ));
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("movie records", () => {
  it("uses the existing poster and ID for a bundled movie in another language", () => {
    const local = getMovie("spirited-away")!;
    expect(getMovie("wd-Q155653")).toBe(local);
    expect(registerMovie({ ...local, id: "wd-Q155653", title: "Le Voyage de Chihiro" })).toBe(local);
    expect(isRemoteMovie(local)).toBe(false);
    expect(validateMovie({ id: local.id, poster: "https://example.org/a" })).toBe(local);
  });

  it("accepts manual entries without optional facts and never trusts imported URLs", () => {
    const movie = validateMovie({
      id: manual, title: "  まぼろし  ", source: "javascript:alert(1)", poster: "//example.org/test",
      backdrop: "/posters/../other.webp",
    })!;
    expect(movie).toEqual({
      id: manual, title: "まぼろし", year: 0, runtime: 0, director: "", genres: [],
      description: "", poster: "",
    });
    expect(isRemoteMovie(movie)).toBe(true);
    expect(validateMovie({ id: film, title, source: "https://www.wikidata.org.example.org" })?.source)
      .toBe("https://www.wikidata.org/wiki/Q25188");
    for (const bad of [
      { id: "custom-any" }, { id: "wd-Q1/new" }, { id: "__proto__" },
      { title: " " }, { director: {} }, { genres: [1] }, { genres: ["constructor"] },
      { runtime: -1 }, { year: 2023.5 },
    ]) expect(validateMovie({ id: film, title, ...bad })).toBeNull();
  });

  it("round trips manual and online movies through a backup, excluding unselected previews", () => {
    const selected = registerMovie(validateMovie({ id: manual, title: "Chosen" })!);
    const other = registerMovie(validateMovie({ id: "wd-Q47703", title: "El padrino", year: 1972 })!);
    registerMovie(validateMovie({ id: "wd-Q108839994", title: "Unselected" })!);
    const backup = serializeLibrary({ ...emptyLibrary(), ranked: [selected.id], watchlist: [other.id] });
    expect(backup).not.toContain("Unselected");
    const restored = hydrateLibrary(parseBackup(backup));
    expect(restored.movies).toEqual([selected, other]);
    expect(getMovie(restored.watchlist[0])?.title).toBe("El padrino");
  });
});

describe("public catalog", () => {
  it("limits requests to the indexed candidates and preserves relevance order across the batch", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ results: [
        { id: "Q25188" }, { id: "Q155653" }, { id: "Q25188" }, { id: "Q42" }, { id: "Q42 } unsafe" },
      ] }))
      .mockResolvedValueOnce(Response.json({ results: { bindings: [
        ...rows("Q155653", "Le Voyage de Chihiro", [{ date: "2001-07-20" }]),
        ...rows("Q999", "Unrequested", [{ date: "2001" }]),
        ...rows("Q25188", title, [
          { date: "2011-01-02" }, { date: "2010-07-08" },
          { runtime: "8880", unit: "Q11574" }, { runtime: "1", unit: "Q999999999" },
          { genre: "Q471839" }, { genre: "Q471839" }, { directorLabel: "Christopher Nolan" },
        ]),
      ] } }));
    vi.stubGlobal("fetch", fetch);
    const movies = await searchMovies("  Origen & sueños  ", "es-MX");
    expect(movies.map((movie) => movie.id)).toEqual([film, "spirited-away"]);
    expect(movies[0]).toMatchObject({
      title, year: 2010, runtime: 148, genres: ["Sci-Fi"], director: "Christopher Nolan",
    });
    const [search, options] = fetch.mock.calls[0];
    expect(search.hostname).toBe("www.wikidata.org");
    expect(search.searchParams.get("q")).toBe("Origen & sueños");
    expect(search.searchParams.get("language")).toBe("es");
    expect(options).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
    const details = fetch.mock.calls[1][0];
    expect(details.hostname).toBe("query.wikidata.org");
    expect(details.searchParams.get("query")).toContain("wd:Q25188 wd:Q155653 wd:Q42");
    expect(details.searchParams.get("query")).not.toContain("unsafe");
    expect(await searchMovies("Origen & sueños", "es")).toEqual(movies);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("resolves shared IDs without sending manual entries or repeating known lookups", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: {
      bindings: rows("Q83495", "Matrix", [{ date: "1999" }]),
    } }));
    vi.stubGlobal("fetch", fetch);
    const ids = ["interstellar", "wd-Q83495", manual, "wd-Q83495", "wd-Q42 1", "wd-Q13417189"];
    const first = await lookupMovies(ids, "fr");
    expect(first.map((movie) => movie.id)).toEqual(["interstellar", "wd-Q83495"]);
    expect(getMovie("wd-Q83495")?.title).toBe("Matrix");
    const query = fetch.mock.calls[0][0].searchParams.get("query");
    expect(query).toContain("VALUES ?film { wd:Q83495 }");
    expect(query).toContain('"fr,en,mul"');
    expect(await lookupMovies(ids, "fr")).toEqual(first);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("avoids empty searches and bounds outgoing terms", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ results: [] }));
    vi.stubGlobal("fetch", fetch);
    expect(await searchMovies("  ", "en")).toEqual([]);
    expect(await searchMovies("x".repeat(200), 'fr"bad')).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(1);
    const { searchParams } = fetch.mock.calls[0][0];
    expect(searchParams.get("q")).toHaveLength(160);
    expect(searchParams.get("language")).toBe("en");
  });

  it("cancels stale requests and times out a stalled provider", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn((_url: URL, { signal }: RequestInit) => new Promise<Response>((_, reject) => {
      signal!.addEventListener("abort", () => reject(signal!.reason), { once: true });
    }));
    vi.stubGlobal("fetch", fetch);
    const controller = new AbortController();
    const stale = searchMovies("stale", "en", controller.signal);
    controller.abort();
    await expect(stale).rejects.toMatchObject({ name: "AbortError" });
    const stalled = searchMovies("stalled", "en");
    const rejected = expect(stalled).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(10_000);
    await rejected;
    expect(vi.getTimerCount()).toBe(0);
  });

  it("honors both Retry-After formats before allowing another request", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(0);
    for (const delay of ["5", "Thu, 01 Jan 1970 00:00:10 GMT"]) {
      const fetch = vi.fn()
        .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": delay } }))
        .mockResolvedValueOnce(Response.json({ results: [] }));
      vi.stubGlobal("fetch", fetch);
      await expect(searchMovies("limited-" + delay, "en")).rejects.toThrow("429");
      await expect(searchMovies("other", "en")).rejects.toThrow("limited");
      expect(fetch).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(5000);
      expect(await searchMovies("limited-" + delay, "en")).toEqual([]);
    }
  });
});
