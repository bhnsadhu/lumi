import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearMovieSearchCache } from "./movie-search";
import { clearRegisteredMovies, getMovie, isReleaseDate, registerMovie, validateMovie } from "./movies";
import { recentMovies, recentReleaseFallback, savedReleases } from "./releases";

const today = "2026-12-13T03:00:00Z";
function row(id: string, first: string) {
  return { film: { value: "http://www.wikidata.org/entity/" + id }, first: { value: first + "T00:00:00Z" } };
}
function details(id: string, date: string, title: string) {
  const record = row(id, date);
  return { film: record.film, date: record.first, filmLabel: { value: title } };
}
const response = (bindings: unknown[]) => Response.json({ results: { bindings } });
const stored = new Map<string, string>();
const storage = {
  getItem: (key: string) => stored.get(key) ?? null,
  setItem: (key: string, value: string) => stored.set(key, value),
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(today));
  clearMovieSearchCache();
  clearRegisteredMovies();
  stored.clear();
  vi.stubGlobal("localStorage", storage);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("recent releases", () => {
  it("only extends Discover with existing, in-window releases in the selected language", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    expect(savedReleases("en")).toEqual([]);
    stored.set("lumi-releases-v1:es", JSON.stringify([
      ["wd-Q123", "2026-12-12", "El río", "", 105, []],
      ["wd-Q124", "2026-10-14", "Antiguo", "", 120, []],
    ]));
    expect(savedReleases("fr")).toEqual([]);
    expect(savedReleases("es-ES").map((movie) => movie.title)).toEqual(["El río"]);
    expect(getMovie("wd-Q123")?.title).toBe("El río");
    expect(getMovie("wd-Q124")).toBeUndefined();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("keeps complete dates only and expires the bundled list instead of freezing it in time", () => {
    expect(isReleaseDate("2024-02-29")).toBe(true);
    for (const date of ["2026-11-31", "2026-02-29", "2026-12", "2026-10-15T00:00:00Z", null]) {
      expect(isReleaseDate(date)).toBe(false);
      expect(validateMovie({ id: "wd-Q1001", title: "Movie", releaseDate: date })?.releaseDate).toBeUndefined();
    }
    const list = recentReleaseFallback();
    expect(list).toHaveLength(20);
    expect(list[0].releaseDate).toBe("2026-12-11");
    expect(list.at(-1)?.releaseDate).toBe("2026-10-15");
    expect(list.every((movie) => movie.source?.startsWith("https://www.wikidata.org/wiki/Q"))).toBe(true);
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    expect(recentReleaseFallback()).toHaveLength(19);
    vi.setSystemTime(new Date("2027-02-09T00:00:00Z"));
    expect(recentReleaseFallback()).toEqual([]);
    vi.setSystemTime(new Date("2026-10-14T23:59:59Z"));
    expect(recentReleaseFallback()).toEqual([]);
  });

  it("bounds the UTC window, refreshes offline metadata and requires a matching precise day", async () => {
    const offline = recentReleaseFallback().find((movie) => movie.id === "wd-Q124714245")!;
    const fetch = vi.fn()
      .mockResolvedValueOnce(response([
        row("Q124714245", "2026-12-02"), row("Q100000001", "2026-12-13"),
        row("Q100000002", "2026-10-14"), row("Q100000003", "2026-12-14"),
        row("Q100000004", "2026-11-31"), row("Q100000005", "2026-11-01"),
        row("Q1 } unsafe", "2026-12-03"), { film: { value: 13 } }, null,
      ]))
      .mockResolvedValueOnce(response([
        details("Q124714245", "2026-12-02", "Dune, troisième partie"),
        details("Q100000001", "2026-12-13", "Film du jour"),
        details("Q100000005", "2026-11-12", "Different precise date"),
      ]));
    vi.stubGlobal("fetch", fetch);
    const list = await recentMovies("fr-CA");
    expect(list.map((movie) => movie.id)).toEqual(["wd-Q100000001", offline.id]);
    expect(getMovie(offline.id)?.title).toBe("Dune, troisième partie");
    expect(recentReleaseFallback("fr").find((movie) => movie.id === offline.id)?.title).toBe("Dune, troisième partie");
    expect(recentReleaseFallback("en").find((movie) => movie.id === offline.id)?.title).toBe("Dune: Part Three");
    const query = fetch.mock.calls[0][0].searchParams.get("query");
    expect(query.match(/\^\^xsd:dateTime/g)).toHaveLength(61);
    expect(query).toContain("2026-10-15T00:00:00Z");
    expect(query).toContain("LIMIT 20");
    const batch = fetch.mock.calls[1][0].searchParams.get("query");
    expect(batch).toContain("VALUES ?film { wd:Q124714245 wd:Q100000001 wd:Q100000005 }");
    expect(batch).toContain('"fr,en,mul"');
    expect(batch).toContain("FILTER(?precision = 11)");
    expect(await recentMovies("fr-CA")).toEqual(list);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("stores only public facts by language, independent of saved records and account switches", async () => {
    const id = "wd-Q100000001", date = "2026-12-10";
    registerMovie({ id, title: "Private import", description: "notes", director: "secret", year: 2026,
      poster: "", genres: [], runtime: 0 });
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    for (const [locale, title] of [["en-US", "River"], ["fr", "Fleuve"], ["es-MX", "Río"]]) {
      fetch.mockResolvedValueOnce(response([row("Q100000001", date)]))
        .mockResolvedValueOnce(response([{ ...details("Q100000001", date, title),
          filmDescription: { value: "https://example.org/poster" } }]));
      await recentMovies(locale);
      expect(JSON.parse(stored.get("lumi-releases-v1:" + locale.slice(0, 2))!))
        .toEqual([[id, date, title, "", 0, []]]);
    }
    expect(stored.size).toBe(3);
    clearRegisteredMovies();
    clearMovieSearchCache();
    expect(recentReleaseFallback("es")[0].title).toBe("Río");
    expect(recentReleaseFallback("fr-CA")[0].title).toBe("Fleuve");
    expect(recentReleaseFallback("en")[0].title).toBe("River");
    expect(recentReleaseFallback("other")[0].title).toBe("River");
    expect(getMovie(id)?.title).toBe("Río");
  });

  it("drops expired or future rows on read, retaining the fresh portion through provider failure", async () => {
    const english = "lumi-releases-v1:en";
    const valid = ["wd-Q123", "2026-12-13", "Current", "", 101, ["Comedy"]];
    stored.set(english, JSON.stringify([valid, ["wd-Q124", "2026-10-15", "Last day", "", 0, []],
      ["wd-Q125", "2026-12-14", "Future", "", 0, []]]));
    expect(recentReleaseFallback().map((movie) => movie.title)).toEqual(["Current", "Last day"]);
    vi.setSystemTime(new Date("2026-12-14T00:00:00Z"));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("Network offline")));
    await expect(recentMovies("en")).rejects.toThrow("Network offline");
    expect(recentReleaseFallback()).toHaveLength(1);
    expect(JSON.parse(stored.get(english)!)).toEqual([valid]);
    vi.setSystemTime(new Date("2027-02-11T00:00:00Z"));
    expect(recentReleaseFallback()).toEqual([]);
    expect(stored.get(english)).toBe("[]");
  });

  it("honors a successful empty refresh and keeps the ten-minute cache across regional variants", async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(response([row("Q123", "2026-12-13")]))
      .mockResolvedValueOnce(response([details("Q123", "2026-12-13", "Premiere")]))
      .mockResolvedValueOnce(response([]));
    vi.stubGlobal("fetch", fetch);
    expect(await recentMovies("en")).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(599_999);
    expect(await recentMovies("en-GB")).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await recentMovies("en-US")).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(3);
    expect(recentReleaseFallback("en")).toEqual([]);
    expect(stored.get("lumi-releases-v1:en")).toBe("[]");
  });

  it("rejects corrupted, oversized, duplicated or private cache records", () => {
    const row = ["wd-Q123", "2026-12-13", "Sample", "Director", 100, ["Drama"]];
    for (const bad of [
      "bad json", " ".repeat(32_769), "{}", JSON.stringify(Array(21).fill(row)),
      JSON.stringify([row, row]), JSON.stringify([[...row, { notes: "private" }]]),
      JSON.stringify([["custom-c04cac0a-43c0-414d-a31a-dc080cf8bdda", ...row.slice(1)]]),
      JSON.stringify([[...row.slice(0, 2), "https://bad.example/", ...row.slice(3)]]),
      JSON.stringify([[...row.slice(0, 5), ["__proto__"]]]),
    ]) {
      stored.set("lumi-releases-v1:en", bad);
      expect(recentReleaseFallback()).toHaveLength(20);
    }
    expect(getMovie("wd-Q123")).toBeUndefined();
  });

  it("uses the live result even when storage is blocked", async () => {
    const blocked = () => { throw new Error("Storage disabled"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(response([row("Q123", "2026-12-13")]))
      .mockResolvedValueOnce(response([details("Q123", "2026-12-13", "Live")])));
    expect(recentReleaseFallback()).toHaveLength(20);
    expect((await recentMovies("en"))[0].title).toBe("Live");
    expect(stored.size).toBe(0);
  });

  it("surfaces network failure, respects cancellation and bounds the entire refresh", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 502 }))
      .mockImplementation((_url: URL, { signal }: RequestInit) => new Promise<Response>((_, reject) => {
        signal!.addEventListener("abort", () => reject(signal!.reason), { once: true });
      }));
    vi.stubGlobal("fetch", fetch);
    await expect(recentMovies("en")).rejects.toThrow("502");
    const controller = new AbortController();
    const pending = recentMovies("en", controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    const slow = expect(recentMovies("en")).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(20_000);
    await slow;
    expect(vi.getTimerCount()).toBe(0);
  });
});
