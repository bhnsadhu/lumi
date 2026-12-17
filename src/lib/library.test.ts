import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./movies", async (original) => ({
  tmdbId: (await original<typeof import("./movies")>()).tmdbId,
  isRemoteMovie: () => false,
  getMovie: (id: string) => movies.find((movie) => movie.id === id),
  movies: [
    { id: "parasite", genres: ["Thriller"] },
    { id: "whiplash", director: "Damien Chazelle", genres: ["Drama"] },
    { id: "arrival", genres: ["Science fiction"] },
    { id: "the-grand-budapest-hotel", genres: ["Comedy"] },
    { id: "aftersun", genres: ["Drama"] },
    { id: "the-truman-show", genres: ["Comedy"] },
    { id: "past-lives", genres: ["Drama"] },
    { id: "perfect-days", genres: ["Drama"] },
    { id: "dune-part-two", genres: ["Science fiction"] },
    { id: "alien", genres: ["Thriller"] },
    { id: "spirited-away", genres: ["Animation"] },
    { id: "untagged-film", genres: [] },
  ],
}));

import { movies } from "./movies";
import {
  compareTaste,
  DEFAULT_LIBRARY,
  discoverCatalog,
  getRecommendations,
  recommendationReason,
  serializeLibrary,
  insertRanking,
  LIBRARY_STORAGE_KEY,
  compareNext,
  midpoint,
  parseBackup,
  rankingRange,
  rankMovie,
  undoUnrank,
  unrankMovie,
  readLibrary,
  saveLibrary,
  type Library,
} from "./library";

function emptyLibrary(overrides: Partial<Library> = {}): Library {
  return { ranked: [], reactions: {}, watchlist: [], notes: {}, likes: [], following: [], ...overrides };
}

describe("library persistence", () => {
  let data: Map<string, string>;

  beforeEach(() => {
    data = new Map();
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => data.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => data.set(key, value)),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("returns independent default collections on first use", () => {
    const first = readLibrary();
    expect(first).toEqual(DEFAULT_LIBRARY);
    first.ranked.pop();
    first.following.push("extra");
    first.notes.parasite = "Changed locally";
    expect(readLibrary()).toEqual(DEFAULT_LIBRARY);
  });

  it.each(["{broken", "null", "[]", '"text"', "42"])("recovers from malformed stored data: %s", (stored) => {
    data.set(LIBRARY_STORAGE_KEY, stored);
    expect(readLibrary()).toEqual(DEFAULT_LIBRARY);
  });

  it("validates identifiers, deduplicates lists, and removes watched movies from the watchlist", () => {
    data.set(LIBRARY_STORAGE_KEY, JSON.stringify({
      ranked: ["parasite", "parasite", "missing-film", 12, null, "arrival"],
      watchlist: ["arrival", "past-lives", "past-lives", "missing-film"],
      notes: { parasite: "Keep this note", arrival: 42, "missing-film": "Drop this" },
      likes: ["activity-1", "activity-1", null, ""],
      following: ["maya", false, "maya", "alex"],
    }));
    expect(readLibrary()).toEqual({
      ranked: ["parasite", "arrival"],
      reactions: {},
      watchlist: ["past-lives"],
      notes: { parasite: "Keep this note" },
      likes: ["activity-1"],
      following: ["maya", "alex"],
    });
  });

  it("preserves deliberately empty collections", () => {
    expect(saveLibrary(emptyLibrary())).toBe(true);
    expect(readLibrary()).toEqual(emptyLibrary());
  });

  it("uses defaults for malformed individual fields while retaining valid edits", () => {
    data.set(LIBRARY_STORAGE_KEY, JSON.stringify({ ranked: [], watchlist: false, notes: [], likes: {}, following: ["maya"] }));
    expect(readLibrary()).toEqual(emptyLibrary({ watchlist: DEFAULT_LIBRARY.watchlist, following: ["maya"] }));
  });

  it("round-trips notes and social state without changing literal text", () => {
    const library = emptyLibrary({
      ranked: ["arrival"],
      watchlist: ["parasite"],
      notes: { arrival: "<b>Beautiful</b> — 王秀英\nA second thought" },
      likes: ["maya-arrival"],
      following: ["maya"],
    });
    expect(saveLibrary(library)).toBe(true);
    expect(readLibrary()).toEqual(library);
  });

  it("caps imported note length without discarding valid notes", () => {
    saveLibrary(emptyLibrary({ notes: { arrival: "A".repeat(4_001) } }));
    expect(readLibrary().notes.arrival).toHaveLength(4_000);
  });

  it("preserves viewing details for ranked films, independently of selected providers", () => {
    const library = emptyLibrary({
      ranked: ["arrival", "parasite"],
      services: ["netflix", "disney"],
      watchedOn: { arrival: "cinema", parasite: "mubi" },
    });
    expect(parseBackup(serializeLibrary(library))).toEqual(library);
    expect(unrankMovie(library, "arrival").watchedOn).toEqual({ parasite: "mubi" });
    expect(rankMovie(library, "parasite", "liked", 0).watchedOn).toEqual(library.watchedOn);
  });

  it("rejects unknown services in backups and drops invalid values from local storage", () => {
    const value = emptyLibrary({ ranked: ["arrival"] });
    const dataWithUnknown = JSON.stringify({
      ...value, services: ["other-service", "netflix", "netflix"],
      watchedOn: { arrival: "unsupported", parasite: "cinema" },
    });
    expect(() => parseBackup(dataWithUnknown)).toThrow();
    data.set(LIBRARY_STORAGE_KEY, dataWithUnknown);
    expect(readLibrary()).toEqual({ ...value, services: ["netflix"] });
  });

  it("handles unavailable storage and failed writes", () => {
    vi.stubGlobal("localStorage", undefined);
    expect(readLibrary()).toEqual(DEFAULT_LIBRARY);
    expect(saveLibrary(emptyLibrary())).toBe(false);
    vi.stubGlobal("localStorage", {
      getItem() { throw new Error("Storage blocked"); },
      setItem() { throw new Error("Quota exceeded"); },
    });
    expect(readLibrary()).toEqual(DEFAULT_LIBRARY);
    expect(saveLibrary(emptyLibrary())).toBe(false);
  });
});

describe("ranking", () => {
  it("undoes a removal after sync without replacing other history, notes or saved titles", () => {
    const before = emptyLibrary({
      ranked: ["arrival", "parasite"], reactions: { arrival: "liked", parasite: "okay" },
      watchedOn: { arrival: "cinema" },
    });
    const current = structuredClone(unrankMovie(before, "arrival"));
    current.notes.arrival = "Newer note";
    current.watchlist.push("whiplash");
    current.watchedOn!.parasite = "mubi";
    expect(undoUnrank(current, before, "arrival")).toEqual({
      ...before, watchedOn: { arrival: "cinema", parasite: "mubi" },
      notes: { arrival: "Newer note" }, watchlist: ["whiplash"],
    });
    expect(undoUnrank({ ...current, watchlist: ["arrival"] }, before, "arrival")).toBeNull();
    expect(undoUnrank({ ...current, reactions: { parasite: "liked" } }, before, "arrival")).toBeNull();
    expect(undoUnrank(before, before, "arrival")).toBeNull();
  });

  it("inserts a movie at its final index without mutating the original", () => {
    const ranked = ["a", "b", "c"];
    expect(insertRanking(ranked, "d", 1)).toEqual(["a", "d", "b", "c"]);
    expect(ranked).toEqual(["a", "b", "c"]);
  });

  it("moves existing movies and repairs duplicate rankings", () => {
    expect(insertRanking(["a", "b", "a", "c", "b"], "a", 2)).toEqual(["b", "c", "a"]);
    expect(insertRanking(["a", "b", "c"], "c", 0)).toEqual(["c", "a", "b"]);
  });

  it("handles empty lists and bounds invalid insertion indexes", () => {
    expect(insertRanking([], "a", 10)).toEqual(["a"]);
    expect(insertRanking(["a"], "b", -1)).toEqual(["b", "a"]);
    expect(insertRanking(["a"], "b", Infinity)).toEqual(["a", "b"]);
    expect(insertRanking(["a"], "b", NaN)).toEqual(["a", "b"]);
  });

  it("groups reactions and only compares peers, excluding the movie being revised", () => {
    const library = emptyLibrary({
      ranked: ["parasite", "arrival", "whiplash", "aftersun"],
      reactions: { parasite: "liked", arrival: "okay", whiplash: "okay", aftersun: "disliked" },
      watchlist: ["alien"],
    });
    expect(rankingRange(library, "alien", "liked")).toEqual({ low: 0, high: 1 });
    expect(rankingRange(library, "alien", "okay")).toEqual({ low: 1, high: 3 });
    expect(rankingRange(library, "aftersun", "disliked")).toEqual({ low: 3, high: 3 });
    const updated = rankMovie(library, "alien", "okay", 0);
    expect(updated.ranked).toEqual(["parasite", "alien", "arrival", "whiplash", "aftersun"]);
    expect(updated.watchlist).toEqual([]);
    expect(unrankMovie(updated, "alien").reactions).toEqual(library.reactions);
    expect(library.watchlist).toEqual(["alien"]);
  });

  it("leaves unreacted movies available to compare without fabricating a reaction", () => {
    const legacy = emptyLibrary({ ranked: ["arrival", "parasite", "whiplash"] });
    expect(rankingRange(legacy, "alien", "liked")).toEqual({ low: 0, high: 3 });
    expect(rankMovie(legacy, "parasite", "okay", 2).reactions).toEqual({ parasite: "okay" });
  });

  it.each([0, 1, 2, 3, 6, 7, 128])("finds every rank with a binary search among %i movies", (count) => {
    for (let target = 0; target <= count; target++) {
      let range = { low: 0, high: count };
      let steps = 0;
      while (range.low < range.high) {
        range = compareNext(range, target <= midpoint(range));
        steps++;
        expect(steps).toBeLessThanOrEqual(Math.ceil(Math.log2(count + 1)));
      }
      expect(range.low).toBe(target);
    }
  });

  it("validates backups, including exports made before reactions", () => {
    const library = emptyLibrary({ ranked: ["arrival"] });
    const legacy = { ...library, reactions: undefined };
    expect(parseBackup(JSON.stringify(legacy))).toEqual(library);
    const updated = rankMovie(library, "whiplash", "liked", 0);
    expect(parseBackup(JSON.stringify(updated))).toEqual(updated);
    for (const invalid of [
      {}, { ...updated, notes: null }, { ...updated, ranked: ["unknown"] },
      { ...updated, watchlist: ["whiplash"] }, { ...updated, reactions: { whiplash: "bad" } },
    ]) {
      expect(() => parseBackup(JSON.stringify(invalid))).toThrow();
    }
  });
});

describe("taste agreement", () => {
  it("requires at least two distinct shared movies", () => {
    expect(compareTaste([], [])).toBeNull();
    expect(compareTaste(["a"], ["b"])).toBeNull();
    expect(compareTaste(["a", "a"], ["a", "a"])).toBeNull();
  });

  it("measures shared pair order, including full agreement and disagreement", () => {
    expect(compareTaste(["a", "b", "c"], ["a", "b", "c"])).toBe(100);
    expect(compareTaste(["a", "b", "c"], ["c", "b", "a"])).toBe(0);
    expect(compareTaste(["a", "b", "c"], ["a", "c", "b"])).toBe(67);
  });

  it("ignores unshared movies and duplicates and is symmetric", () => {
    const own = ["x", "a", "a", "b", "c"];
    const other = ["a", "z", "c", "b", "b"];
    expect(compareTaste(own, other)).toBe(67);
    expect(compareTaste(own, other)).toBe(compareTaste(other, own));
    expect(compareTaste(["x", "a", "b"], ["a", "z", "b"])).toBe(100);
  });
});

describe("recommendations", () => {
  it("extends Discover with distinct unsaved releases and ranks them by the same preferences", () => {
    const library = emptyLibrary({ ranked: ["whiplash", "wd-Q2"], watchlist: ["arrival", "wd-Q3"],
      reactions: { whiplash: "liked", "wd-Q2": "okay" } });
    const release = { ...movies[1], id: "wd-Q1", title: "Fresh" };
    const catalog = discoverCatalog(library.watchlist, [
      release, { ...release, title: "Duplicate" }, { ...release, id: "wd-Q2" },
      { ...release, id: "wd-Q3" }, { ...movies[0], title: "Duplicate starter" },
    ]);
    const picks = getRecommendations(library, catalog);
    const ids = picks.map(({ id }) => id);
    expect(picks[0]).toBe(release);
    expect(recommendationReason(library, release)?.movie.id).toBe("whiplash");
    expect(picks).toContain(movies[0]);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => [...library.watchlist, ...library.ranked].includes(id))).toEqual([]);
    expect(picks).toHaveLength(movies.length - 1);
  });

  it("excludes ranked movies, returns each candidate once, and leaves state unchanged", () => {
    const library = emptyLibrary({ ranked: ["parasite", "arrival"], watchlist: ["past-lives"] });
    const before = JSON.stringify(library);
    const ids = getRecommendations(library).map((movie) => movie.id);
    expect(ids).not.toContain("parasite");
    expect(ids).not.toContain("arrival");
    expect(ids).toContain("past-lives");
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toHaveLength(movies.length - 2);
    expect(JSON.stringify(library)).toBe(before);
  });

  it("uses higher-ranked genres to prioritize recommendations", () => {
    expect(getRecommendations(emptyLibrary({ ranked: ["parasite", "arrival"], reactions: { parasite: "liked", arrival: "liked" } }))[0].id).toBe("alien");
    expect(getRecommendations(emptyLibrary({ ranked: ["arrival", "parasite"], reactions: { parasite: "liked", arrival: "liked" } }))[0].id).toBe("dune-part-two");
  });

  it("explains suggestions by a shared genre or director with a liked movie", () => {
    const library = emptyLibrary({
      ranked: ["whiplash", "arrival"], reactions: { whiplash: "liked", arrival: "disliked" },
    });
    const film = { ...movies[2], id: "la-la-land", director: "Damien Chazelle", genres: ["Romance"] };
    expect(getRecommendations(library, [...movies, film])[0]).toEqual(film);
    expect(recommendationReason(library, film)?.movie.id).toBe("whiplash");
    expect(recommendationReason(library, movies[4])?.genre).toBe("Drama");
    expect(recommendationReason(library, movies[8])).toBeUndefined();
    expect(getRecommendations(library)).not.toContain(movies[1]);
  });

  it("does not infer positive taste from a neutral or negative reaction", () => {
    const rated = emptyLibrary({
      ranked: ["whiplash", "arrival"], reactions: { whiplash: "okay", arrival: "disliked" },
    });
    const neutral = emptyLibrary({ ranked: rated.ranked });
    expect(getRecommendations(rated)).toEqual(getRecommendations(neutral));
    expect(recommendationReason(rated, movies[4])).toBeUndefined();
  });

  it("adds genre variety and remains deterministic with no ranking history", () => {
    const first = getRecommendations(emptyLibrary()).slice(0, 5).map((movie) => movie.genres[0]);
    expect(new Set(first).size).toBe(5);
    expect(getRecommendations(emptyLibrary())).toEqual(getRecommendations(emptyLibrary()));
  });

  it("handles unknown ranked ids, movies without genres, and a fully watched catalog", () => {
    expect(getRecommendations(emptyLibrary({ ranked: ["missing-film"] }))).toHaveLength(movies.length);
    expect(getRecommendations(emptyLibrary()).at(-1)?.id).toBe("untagged-film");
    expect(getRecommendations(emptyLibrary({ ranked: movies.map((movie) => movie.id) }))).toEqual([]);
  });
});
