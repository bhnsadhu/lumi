import { describe, expect, it, vi } from "vitest";
import { normalizeSearch, remoteLanguages, searchIndex } from "./film-languages";
import { clearMovieSearchCache, searchMovies } from "./movie-search";

describe("movie languages", () => {
  it("preserves vowel signs and handles composed titles", () => {
    expect(normalizeSearch("Céline")).toBe("celine");
    expect(normalizeSearch("సీత")).not.toBe(normalizeSearch("సత"));
    expect(normalizeSearch("దేవర".normalize("NFD"))).toBe("దేవర");
    expect(normalizeSearch("कला")).not.toBe(normalizeSearch("कल"));
  });

  it.each([
    ["దేవర", "te"], ["தளபதி", "ta"], ["ബാംഗ്ലൂർ", "ml"], ["ಕಾಂತಾರ", "kn"],
    ["दंगल", "hi"], ["পথের পাঁচালী", "bn"], ["기생충", "ko"], ["千と千尋の神隠し", "ja"],
    ["RRR", "fr"],
  ])("chooses the text index for %s", (term, expected) => {
    expect(searchIndex(term, "fr")).toBe(expected);
  });

  it("looks up a native title once and reads original languages independently of the interface", async () => {
    const fetch = vi.fn().mockResolvedValueOnce(Response.json({ results: [{ id: "Q100000109" }] }))
      .mockResolvedValueOnce(Response.json({ results: { bindings: ["te", "te", "en", "invalid"].map((value) => ({
        film: { value: "http://www.wikidata.org/entity/Q100000109" }, filmLabel: { value: "A film" },
        languageCode: { value },
      })) } }));
    vi.stubGlobal("fetch", fetch);
    try {
      const [film] = await searchMovies("దేవర", "es");
      expect(fetch.mock.calls[0][0].searchParams.get("language")).toBe("te");
      expect(fetch.mock.calls[1][0].searchParams.get("query")).toContain('"es,en,mul"');
      expect(fetch).toHaveBeenCalledTimes(2);
      expect(remoteLanguages(film.id)).toEqual(["te", "en"]);
      clearMovieSearchCache();
      expect(remoteLanguages(film.id)).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
