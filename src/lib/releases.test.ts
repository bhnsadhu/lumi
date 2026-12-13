import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getMovie, isReleaseDate, validateMovie } from "./movies";
import { recentMovies, recentReleaseFallback } from "./releases";

const today = "2026-12-13T03:00:00Z";
function row(id: string, first: string) {
  return { film: { value: "http://www.wikidata.org/entity/" + id }, first: { value: first + "T00:00:00Z" } };
}
function details(id: string, date: string, title: string) {
  const record = row(id, date);
  return { film: record.film, date: record.first, filmLabel: { value: title } };
}
const response = (bindings: unknown[]) => Response.json({ results: { bindings } });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(today));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("recent releases", () => {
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
    expect(recentReleaseFallback().find((movie) => movie.id === offline.id)?.title).toBe("Dune, troisième partie");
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
