import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./movies", () => ({
  movies: [
    { id: "parasite", genres: ["Thriller"] },
    { id: "whiplash", genres: ["Drama"] },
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
  getRecommendations,
  insertRanking,
  LIBRARY_STORAGE_KEY,
  rankScore,
  readLibrary,
  saveLibrary,
  type Library,
} from "./library";

function emptyLibrary(overrides: Partial<Library> = {}): Library {
  return { ranked: [], watchlist: [], notes: {}, likes: [], following: [], ...overrides };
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

  it("maps relative rank consistently onto 10.0 through 6.0", () => {
    expect([0, 1, 2].map((index) => rankScore(index, 3))).toEqual(["10.0", "8.0", "6.0"]);
    expect(rankScore(0, 1)).toBe("10.0");
    expect(rankScore(1, 6)).toBe("9.2");
    for (let total = 2; total < 100; total += 1) {
      const scores = Array.from({ length: total }, (_, index) => Number(rankScore(index, total)));
      expect(scores[0]).toBe(10);
      expect(scores.at(-1)).toBe(6);
      expect(scores.every((score, index) => index === 0 || score <= scores[index - 1])).toBe(true);
    }
  });

  it.each([[0, 0], [-1, 3], [3, 3], [NaN, 2], [0, Infinity], [0.5, 2]])("does not invent a score for invalid position %s of %s", (index, total) => {
    expect(rankScore(index, total)).toBe("—");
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
    expect(getRecommendations(emptyLibrary({ ranked: ["parasite", "arrival"] }))[0].id).toBe("alien");
    expect(getRecommendations(emptyLibrary({ ranked: ["arrival", "parasite"] }))[0].id).toBe("dune-part-two");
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
