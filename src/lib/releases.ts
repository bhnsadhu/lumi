import { tmdbEnabled, tmdbReleases } from "./tmdb";
import { cachedMovieRequest, fetchMovieDetails, requestWikidata } from "./movie-search";
import { getMovie, isReleaseDate, registerMovie, tmdbId, validateMovie, wikidataId, type Movie } from "./movies";

const day = 86_400_000;
function releaseWindow() {
  const today = Math.floor(Date.now() / day) * day;
  return Array.from({ length: 60 }, (_, index) =>
    new Date(today - index * day).toISOString().slice(0, 10));
}

// A dated CC0 snapshot of the same query, collected December 13, 2026.
// Keep only facts needed for offline discovery. IDs link to the source records.
type ReleaseFacts = [id: string, date: string, title: string, director: string, runtime: number, genres: string[]];
const snapshot: ReleaseFacts[] = [
  ["wd-Q124714245", "2026-12-02", "Dune: Part Three", "Denis Villeneuve", 150, ["Sci-Fi"]],
  ["wd-Q126390739", "2026-10-28", "The Hunger Games: Sunrise on the Reaping", "Francis Lawrence", 158, ["Drama", "Action", "Adventure", "Sci-Fi"]],
  ["wd-Q135713425", "2026-11-25", "Focker-in-Law", "John Hamburg", 105, ["Comedy"]],
  ["wd-Q136650058", "2026-11-01", "Ebenezer", "Ti West", 116, ["Fantasy"]],
  ["wd-Q134236545", "2026-11-25", "The Further Mis-Adventures of Cliff Booth", "David Fincher", 140, []],
  ["wd-Q124409386", "2026-10-15", "Klara and the Sun", "Taika Waititi", 116, ["Drama", "Sci-Fi"]],
  ["wd-Q135196186", "2026-11-08", "Ramayana: Rise of a Legend", "Nitesh Tiwari", 195, []],
  ["wd-Q136108814", "2026-12-03", "Violent Night 2", "Tommy Wirkola", 0, []],
  ["wd-Q137826900", "2026-10-22", "The Mosquito Bowl", "Peter Berg", 0, ["Action"]],
  ["wd-Q129913280", "2026-11-18", "Madden", "David O. Russell", 0, []],
  ["wd-Q134520822", "2026-11-12", "How to Rob a Bank", "David Leitch", 122, []],
  ["wd-Q140324214", "2026-11-20", "Steps", "Alyce Tzue & John Ripa", 102, ["Fantasy", "Comedy", "Adventure", "Music"]],
  ["wd-Q129998561", "2026-12-02", "The Man with the Bag", "Adam Shankman", 0, []],
  ["wd-Q136757568", "2026-11-13", "Heartland", "Shana Feste", 0, ["Thriller"]],
  ["wd-Q141189422", "2026-11-18", "Guarding Stars", "Elizabeth Allen Rosenbaum", 0, []],
  ["wd-Q140673920", "2026-10-23", "Ali G: Who Iz I?", "Sacha Baron Cohen", 89, ["Comedy"]],
  ["wd-Q136410908", "2026-12-11", "Bad Day", "Jake Szymanski", 0, []],
  ["wd-Q131144618", "2026-12-01", "Zero A.D.: The Birth of Christ", "Alejandro Monteverde", 0, ["Drama"]],
  ["wd-Q136502675", "2026-11-04", "Ghost Soldier", "William Eubank", 0, ["Action"]],
  ["wd-Q141052811", "2026-11-12", "Beware Boiúna", "Mike P. Nelson", 104, []],
];

function newestFirst(a: Movie, b: Movie) {
  return (b.releaseDate ?? "").localeCompare(a.releaseDate ?? "");
}

function releaseLanguage(locale: string) {
  const language = locale.split("-")[0].toLowerCase();
  return language === "fr" || language === "es" ? language : "en";
}

const storageKey = (language: string) => "lumi-releases-v1:" + language;
const maxSnapshotLength = 32_768;
const unsafeLabel = /(?:[a-z][\w+.-]*:\/\/|www\.|(?:javascript|data|mailto):|[\u0000-\u001f])/i;

export function currentReleases(movies: Movie[]): Movie[] {
  const dates = new Set(releaseWindow());
  return movies.filter((movie) => movie.releaseDate && dates.has(movie.releaseDate));
}

// Project only public query results. Never serialize the registry, recommendations or library.
function saveSnapshot(language: string, movies: Movie[]) {
  const rows: ReleaseFacts[] = [];
  for (const { id, releaseDate, title, director, runtime, genres } of movies) {
    if ((wikidataId.test(id) || tmdbId.test(id)) && releaseDate && !unsafeLabel.test(title) && !unsafeLabel.test(director)) {
      rows.push([id, releaseDate, title, director, runtime, genres]);
    }
  }
  try {
    const json = JSON.stringify(rows);
    if (json.length <= maxSnapshotLength) localStorage.setItem(storageKey(language), json);
  } catch {
    // A full or unavailable store must not discard the live results.
  }
}

function readFacts(row: unknown): Movie | null {
  if (!Array.isArray(row) || row.length !== 6) return null;
  const [id, releaseDate, title, director, runtime, genres] = row;
  if (typeof id !== "string" || (!wikidataId.test(id) && !tmdbId.test(id)) || !isReleaseDate(releaseDate) ||
      typeof title !== "string" || unsafeLabel.test(title) ||
      typeof director !== "string" || unsafeLabel.test(director)) return null;
  const movie = validateMovie({ id, releaseDate, title, director, runtime, genres, year: Number(releaseDate.slice(0, 4)) });
  return movie?.id === id ? movie : null;
}

function savedSnapshot(language: string): Movie[] | null {
  try {
    const json = localStorage.getItem(storageKey(language));
    if (!json || json.length > maxSnapshotLength) return null;
    const rows: unknown = JSON.parse(json);
    if (!Array.isArray(rows) || rows.length > 20) return null;
    const movies = rows.map(readFacts);
    if (!movies.every((movie): movie is Movie => movie !== null)) return null;
    const valid = currentReleases(movies);
    if (new Set(valid.map((movie) => movie.id)).size !== valid.length) return null;
    if (valid.length < rows.length) saveSnapshot(language, valid);
    // A successful empty result takes precedence over the bundled selection.
    return valid;
  } catch {
    return null;
  }
}

function registerReleases(movies: Movie[]): Movie[] {
  for (const movie of movies) {
    if (!getMovie(movie.id)) registerMovie(movie);
  }
  return movies.sort(newestFirst);
}

/** Discover only uses the public, localized selection already loaded on this device. */
export function savedReleases(locale: string): Movie[] {
  return registerReleases(savedSnapshot(releaseLanguage(locale)) ?? []);
}

export function recentReleaseFallback(locale = "en"): Movie[] {
  return registerReleases(savedSnapshot(releaseLanguage(locale)) ??
    currentReleases(snapshot.map(readFacts).filter((movie): movie is Movie => !!movie)));
}

type Release = { film?: { value?: string }; first?: { value?: string } };

/** Worldwide first recorded release, including premieres. Streaming dates vary. */
export async function recentMovies(locale: string, signal?: AbortSignal): Promise<Movie[]> {
  const language = releaseLanguage(locale);
  const dates = releaseWindow();
  return cachedMovieRequest(`releases:${language}:${dates[0]}`, signal, async (requestSignal) => {
    if (tmdbEnabled) {
      // Avoid copying transient details into the bundled or synced Wikidata facts.
      const batch = await tmdbReleases(language, requestSignal).catch(() => null);
      requestSignal.throwIfAborted();
      if (batch) {
        const recent = currentReleases(batch).sort(newestFirst);
        saveSnapshot(language, recent);
        for (const movie of recent) if (tmdbId.test(movie.id)) registerMovie(movie);
        return recent;
      }
    }
    // An explicit date set bounds the index lookup. Sitelinks measure how many
    // Wikimedia pages cover a film and favor records with translated titles.
    const query = `SELECT ?film (MIN(?date) AS ?first) ?links WHERE {
      VALUES ?date { ${dates.map((date) => `"${date}T00:00:00Z"^^xsd:dateTime`).join(" ")} }
      ?film wdt:P577 ?date; wdt:P31 wd:Q11424; wikibase:sitelinks ?links .
      FILTER(?links >= 5)
      FILTER NOT EXISTS { ?film wdt:P577 ?earlier. FILTER(?earlier < "${dates.at(-1)}T00:00:00Z"^^xsd:dateTime) }
    } GROUP BY ?film ?links ORDER BY DESC(?links) LIMIT 20`;
    const url = new URL("https://query.wikidata.org/sparql");
    url.search = new URLSearchParams({ query, format: "json" }).toString();
    const data = await requestWikidata(url, requestSignal);
    const rows: Release[] = data?.results?.bindings;
    if (!Array.isArray(rows)) throw new Error("Invalid release data");
    const firstDates = new Map<string, string>();
    for (const row of rows.slice(0, 20)) {
      if (typeof row?.film?.value !== "string" || typeof row?.first?.value !== "string") continue;
      const id = "wd-" + row.film.value.split("/").at(-1);
      const date = row.first.value.slice(0, 10);
      if (wikidataId.test(id) && isReleaseDate(date) && dates.includes(date)) firstDates.set(id, date);
    }
    if (rows.length && !firstDates.size) throw new Error("Invalid release dates");
    // Fetch fresh labels even when the offline snapshot populated the registry.
    const movies = await fetchMovieDetails([...firstDates.keys()], language, requestSignal, firstDates);
    requestSignal.throwIfAborted();
    const current = currentReleases(movies).sort(newestFirst);
    saveSnapshot(language, current);
    return current.map(registerMovie);
  }, 20_000);
}
