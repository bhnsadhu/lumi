import { afterEach, describe, expect, it, vi } from "vitest";
import { tmdbMoviePage } from "./artwork";
import { emptyLibrary, hydrateLibrary, parseBackup, serializeLibrary } from "./library";
import { clearMovieSearchCache, fetchMovieDetails, lookupMovies, searchMovies } from "./movie-search";
import { getMovie, isRemoteMovie, registerMovie, validateMovie } from "./movies";
import { providerLink } from "./streaming";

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
  clearMovieSearchCache();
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

describe("pasted TMDB movie links", () => {
  const number = "88880001";
  const link = "https://www.themoviedb.org/movie/" + number + "-secret-slug?private=abc#tracking";
  const id = "Q177700005";
  const entity = { film: { value: "http://www.wikidata.org/entity/" + id } };
  const binding = (titleId: string) => ({ titleProperty: "http://www.wikidata.org/prop/direct/P4947", titleId });
  const graph = (bindings: unknown[]) => Response.json({ results: { bindings } });

  it("resolves bundled starters and Wikidata titles offline and never fetches a pasted URL", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    const [starter] = await searchMovies("https://tmdb.org/movie/157336-interstellar", "en");
    const [rrr] = await searchMovies("https://www.themoviedb.org/movie/579974/images/posters", "te");
    expect(starter).toBe(getMovie("interstellar"));
    expect(rrr).toBe(getMovie("wd-Q60424165"));
    for (const invalid of [
      "https://tmdb.org.example.org/movie/157336", "https://tmdb.org@example.org/movie/579974",
      "https://example.org/?next=https://tmdb.org/movie/157336", "https://tmdb.org/movie/001",
      "https://www.themoviedb.org/tv/88880001", "https://tmdb.org/movie/42%22",
      "//tmdb.org/movie/157336", "ftp://example.org/movie/11", "javascript:alert(1)",
    ]) expect(await searchMovies(invalid, "en")).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("sends only the movie number to Wikidata, confirms the reverse mapping and reuses alternate links", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(graph([entity]))
      .mockResolvedValueOnce(graph(rows(id, "Un film", [binding(number), binding(number), { date: "1998" }])));
    vi.stubGlobal("fetch", fetch);
    const found = await searchMovies(link, "fr-CA");
    expect(found).toMatchObject([{ id: "wd-" + id, title: "Un film", year: 1998 }]);
    expect(getMovie("wd-" + id)).toBeUndefined();
    expect(tmdbMoviePage(found[0].id)).toBe("https://www.themoviedb.org/movie/" + number);
    expect(await searchMovies("http://tmdb.org/movie/" + number + "-other", "fr")).toEqual(found);
    expect(fetch).toHaveBeenCalledTimes(2);
    for (const [url, options] of fetch.mock.calls) {
      expect(url.origin + url.pathname).toBe("https://query.wikidata.org/sparql");
      expect(decodeURIComponent(url.href)).not.toMatch(/secret-slug|private|tracking|themoviedb\.org/);
      expect(options).toMatchObject({ credentials: "omit", referrerPolicy: "no-referrer" });
    }
    const reverse = fetch.mock.calls[0][0].searchParams.get("query");
    expect(reverse).toContain('wdt:P4947 "88880001"');
    expect(reverse).toContain("LIMIT 2");
    const details = fetch.mock.calls[1][0].searchParams.get("query");
    expect(details).toContain("VALUES ?film { wd:" + id + " }");
    expect(details).toContain("wdt:P4947");
    expect(details).toContain('"fr,en,mul"');
    clearMovieSearchCache();
    expect(tmdbMoviePage(found[0].id)).toBeUndefined();
  });

  it("does not request details for absent, ambiguous or invalid Wikidata candidates", async () => {
    for (const candidates of [
      [], [entity, { film: { value: "https://www.wikidata.org/entity/Q177700006" } }],
      [{ film: { value: "https://example.org/entity/" + id } }], [{ film: { value: entity.film.value + "/other" } }],
    ]) {
      clearMovieSearchCache();
      const fetch = vi.fn().mockResolvedValueOnce(graph(candidates));
      vi.stubGlobal("fetch", fetch);
      expect(await searchMovies(link, "en")).toEqual([]);
      expect(fetch).toHaveBeenCalledTimes(1);
    }
  });

  it("rejects a changed, conflicting, missing or truncated P4947 claim on the matching item", async () => {
    for (const claims of [
      [binding("88880002")], [binding(number), binding("88880002")], [{ date: "1998" }],
      [{ ...binding(number), titleProperty: "https://example.org/P4947" }], Array(800).fill(binding(number)),
    ]) {
      clearMovieSearchCache();
      const fetch = vi.fn().mockResolvedValueOnce(graph([entity]))
        .mockResolvedValueOnce(graph(rows(id, "Un film", claims)));
      vi.stubGlobal("fetch", fetch);
      expect(await searchMovies(link, "en")).toEqual([]);
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(tmdbMoviePage("wd-" + id)).not.toBe("https://www.themoviedb.org/movie/" + number);
    }
  });
});

describe("public catalog", () => {
  it("reads provider IDs from the details batch only and leaves them out of backups", async () => {
    const property = "http://www.wikidata.org/prop/direct/";
    const netflix = { titleProperty: property + "P1874", titleId: "80117799" };
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ results: [{ id: "Q25188" }, { id: "Q155653" }] }))
      .mockResolvedValueOnce(Response.json({ results: { bindings: [
        ...rows("Q25188", title, [
          netflix, netflix,
          { titleProperty: property + "P7299", titleId: "90" },
          { titleProperty: property + "P7299", titleId: "91" },
          { titleProperty: "https://example.org/P8055", titleId: "B00TU9UFTS" },
          { film: "http://example.org/Q25188", titleProperty: property + "P7760", titleId: "54321" },
        ]),
        ...rows("Q155653", "Spirited Away", [netflix]),
        ...rows("Q999999", "Unrequested", [netflix]),
      ] } }));
    vi.stubGlobal("fetch", fetch);
    const [movie, starter] = await searchMovies("Inception", "en");
    expect(fetch).toHaveBeenCalledTimes(2);
    const query = fetch.mock.calls[1][0].searchParams.get("query");
    for (const property of ["P1874", "P8055", "P13902", "P9586", "P6466", "P7760", "P7299"]) {
      expect(query).toContain("wdt:" + property);
    }
    expect(providerLink(movie, "netflix").url).toBe("https://www.netflix.com/title/80117799");
    expect(providerLink(movie, "mubi").kind).toBe("search");
    expect(providerLink(movie, "prime").kind).toBe("search");
    expect(providerLink(movie, "tubi").kind).toBe("search");
    expect(providerLink({ ...movie, id: "wd-Q999999" }, "netflix").kind).toBe("search");
    expect(starter.id).toBe("spirited-away");
    expect(providerLink(starter, "netflix").url).toBe("https://www.netflix.com/title/60023642");
    expect(JSON.stringify(movie)).not.toContain("80117799");
    const backup = serializeLibrary({ ...emptyLibrary(), movies: [movie], ranked: [movie.id] });
    expect(backup).not.toContain("80117799");
    clearMovieSearchCache();
    expect(providerLink(movie, "netflix").kind).toBe("search");
    expect(providerLink(starter, "netflix").kind).toBe("title");
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("keeps film results but declines to guess a title ID in a truncated batch", async () => {
    const binding = { titleProperty: "http://www.wikidata.org/prop/direct/P7299", titleId: "91" };
    const bindings = rows("Q25188", title, Array(800).fill(binding));
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ results: { bindings } })));
    const [movie] = await fetchMovieDetails([film], "en", new AbortController().signal);
    expect(movie.title).toBe(title);
    expect(providerLink(movie, "mubi").kind).toBe("search");
  });

  it("prevents a late response from repopulating provider links after an account change", async () => {
    const bindings = rows("Q25188", title, [
      { titleProperty: "http://www.wikidata.org/prop/direct/P7299", titleId: "91" },
    ]);
    const fetch = vi.fn()
      .mockResolvedValueOnce(Response.json({ results: [{ id: "Q25188" }] }))
      .mockImplementationOnce(() => {
        clearMovieSearchCache();
        return Promise.resolve(Response.json({ results: { bindings } }));
      });
    vi.stubGlobal("fetch", fetch);
    await expect(searchMovies(title, "en")).rejects.toMatchObject({ name: "AbortError" });
    expect(providerLink(validateMovie({ id: film, title })!, "mubi").direct).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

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
      bindings: rows("Q100000146", "Matrix", [{ date: "1999" }]),
    } }));
    vi.stubGlobal("fetch", fetch);
    const ids = ["interstellar", "wd-Q100000146", manual, "wd-Q100000146", "wd-Q42 1", "wd-Q13417189"];
    const first = await lookupMovies(ids, "fr");
    expect(first.map((movie) => movie.id)).toEqual(["interstellar", "wd-Q100000146"]);
    expect(getMovie("wd-Q100000146")?.title).toBe("Matrix");
    const query = fetch.mock.calls[0][0].searchParams.get("query");
    expect(query).toContain("VALUES ?film { wd:Q100000146 }");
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

describe("Wikibase item fallback", () => {
  const id = "Q177700001";
  const statement = (content: unknown, rank = "normal") => ({ rank, value: { type: "value", content } });
  const item = {
    id,
    labels: { en: "Second Chance", es: "Segunda oportunidad" },
    descriptions: { en: "A movie" },
    statements: {
      P31: [statement("Q11424")],
      P4947: [statement("88880002"), statement("88880003", "preferred")],
      P1874: [statement("12345678"), statement("87654321", "preferred")],
      P7299: [statement("92"), statement("93")],
      P8055: [statement("B00TU9UFTS", "deprecated")],
      P7760: [statement("https://example.org")],
      P57: [statement("Q1234567")],
      P136: [statement("Q471839"), statement("Q188473", "deprecated")],
      P577: [
        statement({ time: "+1975-11-20T00:00:00Z", precision: 11 }),
        statement({ time: "+2013-10-14T00:00:00Z", precision: 11 }, "preferred"),
      ],
      P2047: [statement({ amount: "+6060", unit: "http://www.wikidata.org/entity/Q11574" })],
    },
  };
  const stalled = (_url: URL, { signal }: RequestInit) => new Promise<Response>((_, reject) =>
    signal!.addEventListener("abort", () => reject(signal!.reason), { once: true }));
  const index = () => Response.json({ results: [
    { id: "Q42" }, { id: "Q44" }, { id: "Q46" }, { id, description: { value: "película de 2013" } },
  ] });

  it("ends a slow batch at four seconds, validates film statements and resolves multilingual labels", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn()
      .mockResolvedValueOnce(index())
      .mockImplementationOnce(stalled)
      .mockResolvedValueOnce(Response.json(item))
      .mockResolvedValueOnce(Response.json({ mul: "Maria Ortiz" }));
    vi.stubGlobal("fetch", fetch);
    const pending = searchMovies("Segunda oportunidad", "es-MX");
    await vi.advanceTimersByTimeAsync(3999);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    const results = await pending;
    expect(fetch.mock.calls[1][1].signal.aborted).toBe(true);
    expect(fetch.mock.calls[2][0].href).toBe("https://www.wikidata.org/w/rest.php/wikibase/v1/entities/items/" + id);
    expect(fetch.mock.calls[3][0].pathname).toMatch(/Q1234567\/labels$/);
    expect(results).toMatchObject([{
      id: "wd-" + id, title: "Segunda oportunidad", year: 2013, runtime: 101,
      genres: ["Sci-Fi"], director: "Maria Ortiz", description: "A movie",
    }]);
    expect(await searchMovies("Segunda oportunidad", "es")).toEqual(results);
    expect(providerLink(results[0], "netflix").url).toBe("https://www.netflix.com/title/87654321");
    expect(tmdbMoviePage(results[0].id)).toBe("https://www.themoviedb.org/movie/88880003");
    expect(providerLink(results[0], "mubi").kind).toBe("search");
    expect(providerLink(results[0], "prime").kind).toBe("search");
    expect(providerLink(results[0], "tubi").kind).toBe("search");
    expect(fetch).toHaveBeenCalledTimes(4);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("cancels both graph and item requests without starting more work", async () => {
    vi.useFakeTimers();
    for (const phase of ["batch", "item", "credit"]) {
      const fetch = vi.fn().mockResolvedValueOnce(index());
      if (phase !== "batch") fetch.mockResolvedValueOnce(new Response(null, { status: 502 }));
      if (phase === "credit") fetch.mockResolvedValueOnce(Response.json(item));
      fetch.mockImplementation(stalled);
      vi.stubGlobal("fetch", fetch);
      const controller = new AbortController();
      const pending = searchMovies("cancel " + phase, "en", controller.signal);
      await vi.advanceTimersByTimeAsync(0);
      const count = { batch: 2, item: 3, credit: 4 }[phase]!;
      expect(fetch).toHaveBeenCalledTimes(count);
      controller.abort();
      await expect(pending).rejects.toMatchObject({ name: "AbortError" });
      expect(providerLink(validateMovie({ id: "wd-" + id, title })!, "netflix").direct).toBe(false);
      expect(fetch).toHaveBeenCalledTimes(count);
      expect(vi.getTimerCount()).toBe(0);
    }
  });

  it("never accepts nonfilms, redirected item IDs or deprecated film claims and stops after three", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(index())
      .mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockResolvedValueOnce(Response.json({ ...item, statements: { P31: [statement("Q5")] } }))
      .mockResolvedValueOnce(Response.json(item))
      .mockResolvedValueOnce(Response.json({ ...item, id: "Q44", statements: { P31: [statement("Q11424", "deprecated")] } }));
    vi.stubGlobal("fetch", fetch);
    await expect(searchMovies("invalid fallback", "en")).rejects.toThrow("502");
    expect(fetch).toHaveBeenCalledTimes(5);
  });

  it("keeps a verified movie if the director service is slow", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(index())
      .mockRejectedValueOnce(new TypeError("Unavailable"))
      .mockResolvedValueOnce(Response.json(item))
      .mockImplementationOnce(stalled);
    vi.stubGlobal("fetch", fetch);
    const pending = searchMovies("optional director", "en");
    await vi.advanceTimersByTimeAsync(750);
    expect(await pending).toMatchObject([{ title: "Second Chance", director: "", year: 2013 }]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("honors a graph service rate limit without opening fallback connections", async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(index())
      .mockResolvedValueOnce(new Response(null, { status: 429, headers: { "Retry-After": "10" } }));
    vi.stubGlobal("fetch", fetch);
    await expect(searchMovies("limit graph", "en")).rejects.toThrow("429");
    await expect(searchMovies("later graph", "en")).rejects.toThrow("limited");
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(10_000);
  });
});
