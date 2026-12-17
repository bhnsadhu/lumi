import india from "../data/india.json";
import world from "../data/world.json";
import { languageName, normalizeSearch, remoteLanguages } from "./film-languages";
import type { Movie } from "./movies";

interface RecordFacts {
  aliases: string[];
  languages: string[];
}
type FilmRecord = Pick<Movie, "id" | "title" | "year" | "director" | "runtime" | "genres"> & RecordFacts;

const starters: Record<string, RecordFacts> = {
  "past-lives": { languages: ["en", "ko"], aliases: ["패스트 라이브즈"] },
  "perfect-days": { languages: ["ja"], aliases: ["パーフェクトデイズ"] },
  "everything-everywhere-all-at-once": { languages: ["en", "zh", "yue"], aliases: ["瞬息全宇宙"] },
  parasite: { languages: ["ko"], aliases: ["기생충", "Parásitos"] },
  "in-the-mood-for-love": { languages: ["yue", "zh"], aliases: ["花樣年華", "花样年华"] },
  "spirited-away": { languages: ["ja"], aliases: ["千と千尋の神隠し", "El viaje de Chihiro", "Le Voyage de Chihiro"] },
  "portrait-of-a-lady-on-fire": { languages: ["fr"], aliases: ["Portrait de la jeune fille en feu"] },
  "the-worst-person-in-the-world": { languages: ["no"], aliases: ["Verdens verste menneske"] },
};

const facts = new Map<string, RecordFacts>(Object.entries(starters));
export const indianIds = new Set<string>();
export const filmIndex = new Map<string, Movie>();
// Avoid copying aliases and language arrays into every synced movie record.
// Public IDs remain portable to earlier app versions and shared lists.
function include(records: FilmRecord[], fromIndia: boolean) {
  for (const { id, title, year, runtime, director, genres, aliases, languages } of records) {
    if (fromIndia) indianIds.add(id);
    if (filmIndex.has(id)) continue;
    facts.set(id, { aliases, languages });
    filmIndex.set(id, { id, title, year, runtime, director, genres, description: "", poster: "",
      source: "https://www.wikidata.org/wiki/" + id.slice(3) });
  }
}
include(india, true);
include(world, false);

export function filmLanguages(id: string): string[] {
  return facts.get(id)?.languages ?? (/^(custom-|wd-|tmdb-)/.test(id) ? remoteLanguages(id) : ["en"]);
}

export function languageList(id: string, locale: string): string {
  return filmLanguages(id).map((code) => languageName(code, locale)).join(" · ");
}

// Interleave countries so the first page has a mix, even with no taste history.
export function browseFilms(starters: Movie[]): Movie[] {
  const indian: Movie[] = [];
  const other: Movie[] = [];
  for (const movie of filmIndex.values()) (indianIds.has(movie.id) ? indian : other).push(movie);
  const films: Movie[] = [];
  for (let i = 0; i < Math.max(indian.length, other.length, starters.length); i++) {
    if (starters[i]) films.push(starters[i]);
    if (indian[i]) films.push(indian[i]);
    if (other[i]) films.push(other[i]);
  }
  return films;
}

function compact(text: string) { return text.replace(/[\p{P}\p{Z}\s]+/gu, ""); }

const languageKeywords = new Map<string, string>();
function keywords(code: string) {
  if (!languageKeywords.has(code)) {
    const names = ["en", "es", "fr", code].map((locale) => languageName(code, locale));
    languageKeywords.set(code, normalizeSearch([...new Set(names)].join(" ")));
  }
  return languageKeywords.get(code)!;
}

// Only the public snapshot gets a reusable index. Personal records and notes
// never remain in this module after changing accounts.
function indexFilm(movie: Movie, genreName: (genre: string) => string) {
  const titles = [movie.title, ...facts.get(movie.id)?.aliases ?? []].map(normalizeSearch);
  const joined = [movie.title, movie.year || "", movie.director, ...movie.genres.map(genreName),
    ...filmLanguages(movie.id).map(keywords), indianIds.has(movie.id) ? "India Indian cinema" : ""];
  return { titles, compactTitles: titles.map(compact), metadata: normalizeSearch(joined.join(" ")) };
}
let language = "";
const index = new Map<string, ReturnType<typeof indexFilm>>();
export function matchFilms(pool: Movie[], query: string, locale: string, genreName: (genre: string) => string) {
  const term = normalizeSearch(query);
  if (!term) return pool;
  if (language !== locale) {
    language = locale;
    index.clear();
  }
  const tight = compact(term);
  const parts = term.split(/\s+/);
  const groups: Movie[][] = [[], [], [], [], []];
  for (const movie of pool) {
    const reusable = filmIndex.get(movie.id) === movie;
    let entry = reusable ? index.get(movie.id) : undefined;
    if (!entry) {
      entry = indexFilm(movie, genreName);
      if (reusable) index.set(movie.id, entry);
    }
    if (entry.titles.includes(term)) groups[0].push(movie);
    else if (tight && entry.compactTitles.includes(tight)) groups[1].push(movie);
    else if (entry.titles.some((title) => title.startsWith(term))) groups[2].push(movie);
    else if (entry.titles.some((title) => title.includes(term)) ||
      (tight.length > 2 && entry.compactTitles.some((title) => title.includes(tight)))) groups[3].push(movie);
    else if (parts.every((part) => entry.metadata.includes(part) ||
      entry.titles.some((title) => title.includes(part)))) groups[4].push(movie);
  }
  return groups.flat();
}
