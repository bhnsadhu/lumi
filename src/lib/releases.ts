import { cachedMovieRequest, fetchMovieDetails, requestWikidata } from "./movie-search";
import { getMovie, isReleaseDate, registerMovie, wikidataId, type Movie } from "./movies";

const day = 86_400_000;
function releaseWindow() {
  const today = Math.floor(Date.now() / day) * day;
  return Array.from({ length: 60 }, (_, index) =>
    new Date(today - index * day).toISOString().slice(0, 10));
}

// A dated CC0 snapshot of the same query, collected December 13, 2026.
// Keep only facts needed for offline discovery. IDs link to the source records.
const snapshot: [id: string, releaseDate: string, title: string, director: string, runtime: number, genres: string[]][] = [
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

export function recentReleaseFallback(): Movie[] {
  const dates = new Set(releaseWindow());
  return snapshot.filter(([, date]) => dates.has(date))
    .map(([id, releaseDate, title, director, runtime, genres]) => {
      const existing = getMovie(id);
      if (existing) return { ...existing, releaseDate: existing.releaseDate ?? releaseDate };
      return registerMovie({
        id, title, releaseDate, director, runtime, genres,
        year: Number(releaseDate.slice(0, 4)), description: "", poster: "",
      });
    }).filter((movie) => dates.has(movie.releaseDate!)).sort(newestFirst);
}

type Release = { film?: { value?: string }; first?: { value?: string } };

/** Worldwide first recorded release, including premieres. Streaming dates vary. */
export async function recentMovies(locale: string, signal?: AbortSignal): Promise<Movie[]> {
  const dates = releaseWindow();
  return cachedMovieRequest(`releases:${locale}:${dates[0]}`, signal, async (requestSignal) => {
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
    // Fetch fresh labels even when the offline snapshot populated the registry.
    const movies = await fetchMovieDetails([...firstDates.keys()], locale, requestSignal, firstDates);
    requestSignal.throwIfAborted();
    return movies.map(registerMovie).sort(newestFirst);
  }, 20_000);
}
