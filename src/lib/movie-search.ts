import { getMovie, registerMovie, validateMovie, wikidataId, type Movie } from "./movies";

export const onlineSearchEnabled = true;
const candidateLimit = 25;
const cache = new Map<string, { expires: number; movies: Movie[] }>();
let retryAt = 0;

const genreLabels: Record<string, string> = {
  Q188473: "Action", Q319221: "Adventure", Q202866: "Animation",
  Q20650540: "Animation", Q29168811: "Animation", Q157443: "Comedy",
  Q130232: "Drama", Q157394: "Fantasy", Q842256: "Music", Q1054574: "Romance",
  Q860626: "Romance", Q471839: "Sci-Fi", Q2484376: "Thriller", Q182015: "Thriller",
};

function languageCode(locale: string): string {
  const base = locale.toLowerCase().split("-")[0];
  return /^[a-z]{2,3}$/.test(base) ? base : "en";
}

export async function requestWikidata(url: URL, signal: AbortSignal) {
  signal.throwIfAborted();
  if (Date.now() < retryAt) throw new Error("Movie search is temporarily limited");
  const response = await fetch(url, {
    signal,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    headers: { "Api-User-Agent": "Lumi/0.1 (https://lumi.bhanusadhu.com/support.html)" },
  });
  if (response.status === 429 || response.status === 503) {
    const delay = response.headers.get("Retry-After") ?? "";
    const now = Date.now();
    const until = /^\d+$/.test(delay) ? now + Number(delay) * 1000 : Date.parse(delay);
    retryAt = Number.isFinite(until) && until > now ? until : now + 60_000;
  }
  if (!response.ok) throw new Error(`Movie search returned ${response.status}`);
  return response.json();
}

type Row = Record<string, { value?: string } | undefined>;
function entity(row: Row, name: string): string {
  return row[name]?.value?.split("/").at(-1) ?? "";
}

function toMovie(id: string, rows: Row[]): Movie | null {
  const title = rows[0]?.filmLabel?.value;
  if (!title || title === id.slice(3)) return null;
  const directors = new Set<string>();
  const genres = new Set<string>();
  let year = 0;
  let runtime = 0;
  for (const row of rows) {
    const date = Number(row.date?.value?.slice(0, 4));
    if (date >= 1800 && date <= 2200 && (!year || date < year)) year = date;
    const director = row.directorLabel?.value;
    if (director && !/^Q\d+$/.test(director)) directors.add(director);
    const genre = genreLabels[entity(row, "genre")];
    if (genre) genres.add(genre);
    const format = genreLabels[entity(row, "type")];
    if (format) genres.add(format);
    const unit = entity(row, "unit");
    const amount = Number(row.runtime?.value);
    const minutes = unit === "Q7727" ? amount : unit === "Q11574" ? amount / 60 :
      unit === "Q25235" ? amount * 60 : 0;
    if (minutes > 0 && minutes <= 100_000 && (!runtime || minutes < runtime)) {
      runtime = Math.round(minutes);
    }
  }
  return validateMovie({
    id, title, year, runtime, genres: [...genres],
    director: [...directors].sort().join(" & ").slice(0, 500),
    description: rows[0].filmDescription?.value ?? "",
  });
}

// The REST index handles free text. Only validated entity IDs enter the graph
// query. Separate branches avoid multiplying release dates by genres and credits.
export async function fetchMovieDetails(
  ids: string[], locale: string, signal: AbortSignal, firstDates?: ReadonlyMap<string, string>,
): Promise<Movie[]> {
  const language = languageCode(locale);
  const requested = ids.filter((id) => wikidataId.test(id)).slice(0, candidateLimit);
  const values = requested.map((id) => "wd:" + id.slice(3));
  if (!values.length) return [];
  const languages = language === "en" ? "en,mul" : `${language},en,mul`;
  // Wikidata stores imprecise years and months at the start of the period.
  // Only a day-precision statement may supply an exact premiere date.
  const dated = firstDates
    ? "?film p:P577 ?publication. ?publication a wikibase:BestRank; psv:P577 ?value. ?value wikibase:timeValue ?date; wikibase:timePrecision ?precision. FILTER(?precision = 11)"
    : "?film wdt:P577 ?date.";
  const query = `SELECT DISTINCT ?film ?type ?filmLabel ?filmDescription ?date ?runtime ?unit ?directorLabel ?genre WHERE {
    VALUES ?film { ${values.join(" ")} }
    ?film wdt:P31 ?type.
    FILTER(?type IN (wd:Q11424,wd:Q20650540,wd:Q24869,wd:Q93204,wd:Q506240,wd:Q24862,wd:Q12912091,wd:Q202866,wd:Q29168811))
    { ${dated} } UNION
    { ?film p:P2047 ?s. ?s a wikibase:BestRank; psv:P2047 ?d.
      ?d wikibase:quantityUnit ?unit; wikibase:quantityAmount ?runtime. } UNION
    { ?film wdt:P57 ?director. } UNION
    { ?film wdt:P136 ?genre. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${languages}". }
  } LIMIT 800`;
  const endpoint = new URL("https://query.wikidata.org/sparql");
  endpoint.search = new URLSearchParams({ query, format: "json" }).toString();
  const data = await requestWikidata(endpoint, signal);
  const rows: Row[] = data?.results?.bindings;
  if (!Array.isArray(rows)) throw new Error("Invalid movie details");
  const matches = new Map<string, Row[]>();
  for (const row of rows) {
    const key = "wd-" + entity(row, "film");
    if (!matches.has(key)) matches.set(key, []);
    matches.get(key)!.push(row);
  }
  return requested.flatMap((id) => {
    const rows = matches.get(id) ?? [];
    const movie = toMovie(id, rows);
    if (!movie) return [];
    if (!firstDates) return [movie];
    const releaseDate = firstDates.get(id);
    if (!releaseDate || !rows.some((row) => row.date?.value?.slice(0, 10) === releaseDate)) return [];
    return [{ ...movie, releaseDate }];
  });
}

export async function cachedMovieRequest(
  key: string, signal: AbortSignal | undefined, load: (signal: AbortSignal) => Promise<Movie[]>,
  timeoutMs = 10_000,
): Promise<Movie[]> {
  signal?.throwIfAborted();
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.movies;
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, timeoutMs);
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const results = await load(controller.signal);
    controller.signal.throwIfAborted();
    if (cache.size >= 40) cache.delete(cache.keys().next().value!);
    cache.set(key, { expires: Date.now() + 600_000, movies: results });
    return results;
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

/** Search previews stay temporary until the user chooses a film. */
export async function searchMovies(query: string, locale: string, signal?: AbortSignal): Promise<Movie[]> {
  const term = query.trim().slice(0, 160);
  if (term.length < 2) return [];
  const language = languageCode(locale);
  return cachedMovieRequest(`search:${language}:${term}`, signal, async (requestSignal) => {
    const endpoint = new URL("https://www.wikidata.org/w/rest.php/wikibase/v1/search/items");
    endpoint.search = new URLSearchParams({ q: term, language, limit: String(candidateLimit) }).toString();
    const data = await requestWikidata(endpoint, requestSignal);
    if (!Array.isArray(data?.results)) throw new Error("Invalid movie search results");
    const ids = new Set<string>();
    for (const entry of data.results.slice(0, candidateLimit)) {
      const id = "wd-" + entry?.id;
      if (wikidataId.test(id)) ids.add(id);
    }
    return fetchMovieDetails([...ids], language, requestSignal);
  });
}

/** Resolve shared public IDs in list order, reusing saved metadata offline. */
export async function lookupMovies(ids: string[], locale: string, signal?: AbortSignal): Promise<Movie[]> {
  signal?.throwIfAborted();
  const requested = [...new Set(ids.slice(0, candidateLimit))].filter((id) =>
    typeof id === "string" && (wikidataId.test(id) || (!id.startsWith("custom-") && getMovie(id))));
  const missing = requested.filter((id) => !getMovie(id));
  if (missing.length) {
    const language = languageCode(locale);
    const found = await cachedMovieRequest(`lookup:${language}:${missing.join(",")}`, signal,
      (requestSignal) => fetchMovieDetails(missing, language, requestSignal));
    signal?.throwIfAborted();
    found.forEach(registerMovie);
  }
  const results = requested.map(getMovie).filter((movie): movie is Movie => !!movie);
  return [...new Map(results.map((movie) => [movie.id, movie])).values()];
}
