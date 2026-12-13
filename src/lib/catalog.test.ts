import { describe, expect, it } from "vitest";
import { browseFilms, filmIndex, filmLanguages, indianIds, matchFilms } from "./catalog";
import { emptyLibrary, parseBackup, serializeLibrary } from "./library";
import { getMovie, movies, validateMovie } from "./movies";
import { getArt, posterGallery } from "./artwork";
import credits from "../art/credits.json";

const all = browseFilms(movies);
const search = (query: string) => matchFilms(all, query, "en", (name) => name);
describe("offline movie catalog", () => {
  it("keeps starter IDs unique and every public record valid for saves and backups", () => {
    expect(indianIds.size).toBeGreaterThan(1000);
    expect(all.length).toBe(movies.length + filmIndex.size);
    expect(new Set(all.map((m) => m.id)).size).toBe(all.length);
    expect(all.filter((film) => !validateMovie(film) || getMovie(film.id) !== film)).toEqual([]);
    const watchlist = ["wd-Q60424165", "wd-Q229633", "wd-Q83495"];
    const saved = parseBackup(serializeLibrary({ ...emptyLibrary(), watchlist }));
    expect(saved.watchlist).toEqual(watchlist);
    expect(saved.movies?.map((movie) => movie.title)).toEqual(["RRR", "3 Idiots", "The Matrix"]);
  });

  it.each([
    ["ఆర్ఆర్ఆర్", "RRR"], ["R R R", "RRR"], ["దంగల్", "Dangal"],
    ["दंगल", "Dangal"], ["பாகுபலி", "Baahubali: The Beginning"], ["KGF 2", "K.G.F: Chapter 2"],
    ["പ്രേമം", "Premam"], ["기생충", "Parasite"], ["千と千尋の神隠し", "Spirited Away"],
  ])("recognizes %s", (term, title) => {
    expect(search(term)[0]?.title).toBe(title);
  });

  it("supports language, director and year searches and multilingual movies", () => {
    expect(filmLanguages("wd-Q13897247")).toEqual(expect.arrayContaining(["te", "ta"]));
    for (const term of ["Telugu", "తెలుగు", "Rajamouli 2022"]) {
      expect(search(term).some(({ title }) => title === "RRR")).toBe(true);
    }
  });

  it("opens only known public galleries and ignores imported URLs", () => {
    expect(posterGallery("interstellar")).toBe("https://www.themoviedb.org/movie/157336/images/posters");
    expect(posterGallery("wd-Q60424165")).toBe("https://www.themoviedb.org/movie/579974/images/posters");
    expect(posterGallery("custom-12")).toBeUndefined();
    expect(posterGallery("https://example.com")).toBeUndefined();
  });

  it("links every printed poster to a movie and a credit", () => {
    for (const id of Object.keys(credits)) {
      expect(getMovie(id)).toBeDefined();
      expect(getArt(id)?.source).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    }
    expect(getArt("../art/indian-cinema")).toBeUndefined();
  });
});
