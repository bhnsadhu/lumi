import { bundledId, clearGalleries, galleryId, rememberGallery, tmdbLinkId } from "./artwork";
import { clearTmdbCache, lookupTmdb } from "./tmdb";
import { clearLanguageCache, rememberLanguages, searchIndex } from "./film-languages";
import { getMovie, registerMovie, tmdbId, validateMovie, wikidataId, type Movie } from "./movies";
import { clearTitleIds, rememberTitleIds, titleProperties } from "./streaming";

export const onlineSearchEnabled = true;
export const linkPattern = /^(?:[a-z][a-z\d+.-]*:\/\/|\/\/|(?:https?|mailto|javascript|file|data):|www\.)/i;
const candidateLimit = 25;
const bindingLimit = 800;
const filmTypes = ["Q11424", "Q20650540", "Q24869", "Q93204", "Q506240", "Q24862", "Q12912091", "Q202866", "Q29168811"];
const cache = new Map<string, { expires: number; movies: Movie[] }>();
const pending = new Set<AbortController>();
let retryAt = 0;

export function clearMovieSearchCache(): void {
  // A response from the previous session must not refill the cleared caches.
  for (const request of pending) request.abort();
  cache.clear();
  clearTitleIds();
  clearGalleries();
  clearTmdbCache();
  clearLanguageCache();
}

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
  const query = `SELECT DISTINCT ?film ?type ?filmLabel ?filmDescription ?date ?runtime ?unit ?directorLabel ?genre ?languageCode ?titleProperty ?titleId WHERE {
    VALUES ?film { ${values.join(" ")} }
    ?film wdt:P31 ?type.
    FILTER(?type IN (${filmTypes.map((id) => "wd:" + id).join(",")}))
    { ${dated} } UNION
    { ?film p:P2047 ?s. ?s a wikibase:BestRank; psv:P2047 ?d.
      ?d wikibase:quantityUnit ?unit; wikibase:quantityAmount ?runtime. } UNION
    { ?film wdt:P57 ?director. } UNION
    { ?film wdt:P136 ?genre. } UNION
    { ?film wdt:P364/wdt:P218 ?languageCode. } UNION
    { VALUES ?titleProperty { ${[...titleProperties, "P4947"].map((property) => "wdt:" + property).join(" ")} }
      ?film ?titleProperty ?titleId. }
    SERVICE wikibase:label { bd:serviceParam wikibase:language "${languages}". }
  } LIMIT ${bindingLimit}`;
  const endpoint = new URL("https://query.wikidata.org/sparql");
  endpoint.search = new URLSearchParams({ query, format: "json" }).toString();
  const data = await requestWikidata(endpoint, signal);
  signal.throwIfAborted();
  const rows: Row[] = data?.results?.bindings;
  if (!Array.isArray(rows)) throw new Error("Invalid movie details");
  const matches = new Map<string, Row[]>();
  for (const row of rows) {
    const film = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d{0,10})$/.exec(row.film?.value ?? "");
    if (!film) continue;
    const key = "wd-" + film[1];
    if (!matches.has(key)) matches.set(key, []);
    matches.get(key)!.push(row);
  }
  return requested.flatMap((id) => {
    const records = matches.get(id) ?? [];
    const movie = toMovie(id, records);
    if (!movie) return [];
    const releaseDate = firstDates?.get(id);
    if (firstDates && (!releaseDate || !records.some((row) => row.date?.value?.slice(0, 10) === releaseDate))) return [];
    rememberLanguages(movie.id, records.map((row) => row.languageCode?.value ?? ""));
    // A truncated batch may hide a second, conflicting title ID.
    const identifiers = (property: string) => rows.length >= bindingLimit ? [] : records
      .filter((row) => row.titleProperty?.value === "http://www.wikidata.org/prop/direct/" + property)
      .map((row) => row.titleId?.value);
    rememberTitleIds(movie.id, identifiers);
    rememberGallery(movie.id, identifiers("P4947"));
    return [releaseDate ? { ...movie, releaseDate } : movie];
  });
}

type Statement = { rank?: string; value?: { type?: string; content?: unknown } };
type Item = {
  id?: string;
  labels?: Record<string, string>;
  descriptions?: Record<string, string>;
  statements?: Record<string, Statement[]>;
};

function localized(values: Record<string, string> | undefined, language: string): string {
  const label = values?.[language] ?? values?.en ?? values?.mul;
  return typeof label === "string" ? label : "";
}

function facts(item: Item, property: string): unknown[] {
  const entries = item.statements?.[property];
  if (!Array.isArray(entries)) return [];
  const rank = entries.some((entry) => entry?.rank === "preferred") ? "preferred" : "normal";
  return entries.filter((entry) => entry?.rank === rank && entry.value?.type === "value")
    .map((entry) => entry.value?.content);
}

function itemIds(item: Item, property: string): string[] {
  return facts(item, property).filter((value): value is string =>
    typeof value === "string" && wikidataId.test("wd-" + value));
}

function movieFromItem(item: Item, id: string, language: string): Movie | null {
  const types = itemIds(item, "P31");
  if (item.id !== id.slice(3) || !types.some((type) => filmTypes.includes(type))) return null;
  const rows: Row[] = [{
    filmLabel: { value: localized(item.labels, language) },
    filmDescription: { value: localized(item.descriptions, language) },
  }];
  for (const type of types) rows.push({ type: { value: type } });
  for (const genre of itemIds(item, "P136")) rows.push({ genre: { value: genre } });
  for (const value of facts(item, "P577")) {
    if (value && typeof value === "object" && "time" in value && typeof value.time === "string" &&
      "precision" in value && Number(value.precision) >= 9 && /^\+\d{4}-/.test(value.time)) {
      rows.push({ date: { value: value.time.slice(1, 5) } });
    }
  }
  for (const value of facts(item, "P2047")) {
    if (value && typeof value === "object" && "unit" in value && typeof value.unit === "string" &&
      "amount" in value && typeof value.amount === "string") {
      rows.push({ unit: { value: value.unit }, runtime: { value: value.amount } });
    }
  }
  return toMovie(id, rows);
}

// Search is still useful when the graph service stalls. Try at most three
// official item records in series and stop at the first confirmed film.
async function firstFilm(ids: string[], language: string, signal: AbortSignal, started: number) {
  const base = "https://www.wikidata.org/w/rest.php/wikibase/v1/entities/items/";
  for (const id of ids.slice(0, 3)) {
    signal.throwIfAborted();
    const local = getMovie(id);
    if (local) return local;
    if (Date.now() < retryAt) break;
    const url = new URL(base + id.slice(3));
    const item: Item | null = await withDeadline(signal, 1800, (child) => requestWikidata(url, child))
      .catch(() => null);
    signal.throwIfAborted();
    if (!item) continue;
    const movie = movieFromItem(item, id, language);
    if (!movie) continue;
    const names = new Set<string>();
    const directors = itemIds(item, "P57");
    for (const director of directors.slice(0, 2)) {
      // Leave room for the outer request to return a usable result even if
      // the optional director credit cannot be resolved in time.
      if (Date.now() - started >= 9000 || Date.now() < retryAt) break;
      const url = new URL(base + director + "/labels");
      const labels = await withDeadline(signal, 750, (child) => requestWikidata(url, child))
        .catch(() => null);
      signal.throwIfAborted();
      const name = localized(labels, language);
      if (name) names.add(name);
    }
    rememberTitleIds(movie.id, (property) => facts(item, property));
    rememberGallery(movie.id, facts(item, "P4947"));
    if (names.size !== directors.length) return movie;
    return { ...movie, director: [...names].sort().join(" & ").slice(0, 500) };
  }
  return null;
}

async function withDeadline<T>(
  signal: AbortSignal | undefined, timeoutMs: number, load: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  signal?.throwIfAborted();
  const controller = new AbortController();
  pending.add(controller);
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, timeoutMs);
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    const results = await load(controller.signal);
    controller.signal.throwIfAborted();
    return results;
  } finally {
    pending.delete(controller);
    clearTimeout(timeout);
    signal?.removeEventListener("abort", cancel);
  }
}

export async function cachedMovieRequest(
  key: string, signal: AbortSignal | undefined, load: (signal: AbortSignal) => Promise<Movie[]>,
  timeoutMs = 10_000,
): Promise<Movie[]> {
  signal?.throwIfAborted();
  const existing = cache.get(key);
  if (existing && existing.expires > Date.now()) return existing.movies;
  const results = await withDeadline(signal, timeoutMs, load);
  if (cache.size >= 40) cache.delete(cache.keys().next().value!);
  cache.set(key, { expires: Date.now() + 600_000, movies: results });
  return results;
}

/** Search previews stay temporary until the user chooses a film. */
export async function searchMovies(query: string, locale: string, signal?: AbortSignal): Promise<Movie[]> {
  const term = query.trim().slice(0, 160);
  if (term.length < 2) return [];
  const language = languageCode(locale);
  const number = tmdbLinkId(term);
  if (number) {
    const local = getMovie(bundledId(number));
    if (local) return [local];
    return cachedMovieRequest(`P4947:${language}:${number}`, signal, async (requestSignal) => {
      const endpoint = new URL("https://query.wikidata.org/sparql");
      const query = `SELECT DISTINCT ?film WHERE { ?film wdt:P4947 "${number}". } LIMIT 2`;
      endpoint.search = new URLSearchParams({ query, format: "json" }).toString();
      const data = await requestWikidata(endpoint, requestSignal);
      const rows = data?.results?.bindings;
      if (!Array.isArray(rows)) throw new Error("Invalid movie identifiers");
      if (rows.length !== 1) return [];
      const match = /^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d{0,10})$/.exec(rows[0]?.film?.value ?? "");
      if (!match) return [];
      const films = await fetchMovieDetails(["wd-" + match[1]], language, requestSignal);
      // The reverse match must also be unique on the film's current record.
      return films.filter((movie) => galleryId(movie.id) === number);
    });
  }
  if (linkPattern.test(term)) return [];
  return cachedMovieRequest(`search:${language}:${term}`, signal, async (requestSignal) => {
    const started = Date.now();
    const endpoint = new URL("https://www.wikidata.org/w/rest.php/wikibase/v1/search/items");
    endpoint.search = new URLSearchParams({ q: term, language: searchIndex(term, language), limit: String(candidateLimit) }).toString();
    const data = await requestWikidata(endpoint, requestSignal);
    if (!Array.isArray(data?.results)) throw new Error("Invalid movie search results");
    const ids = new Set<string>();
    const likelyFilms = new Set<string>();
    for (const entry of data.results.slice(0, candidateLimit)) {
      const id = "wd-" + entry?.id;
      if (!wikidataId.test(id)) continue;
      ids.add(id);
      // Descriptions only prioritize fallback requests. P31 decides eligibility.
      const description = entry?.description?.value;
      if (typeof description === "string" && /^(?:\d{4} )?(?:film|movie|película)\b/iu.test(description)) {
        likelyFilms.add(id);
      }
    }
    try {
      return await withDeadline(requestSignal, 4000, (child) => fetchMovieDetails([...ids], language, child));
    } catch (error) {
      requestSignal.throwIfAborted();
      if (Date.now() < retryAt) throw error;
      const candidates = [...new Set([...likelyFilms, ...ids])];
      const movie = await firstFilm(candidates, language, requestSignal, started);
      if (!movie) throw error;
      return [movie];
    }
  });
}

/** Resolve shared public IDs in list order, reusing saved metadata offline. */
export async function lookupMovies(ids: string[], locale: string, signal?: AbortSignal): Promise<Movie[]> {
  signal?.throwIfAborted();
  const requested = [...new Set(ids.slice(0, candidateLimit))].filter((id) =>
    typeof id === "string" && (wikidataId.test(id) || tmdbId.test(id) || (!id.startsWith("custom-") && getMovie(id))));
  const missing = requested.filter((id) => {
    const movie = getMovie(id);
    return !movie || (tmdbId.test(id) && movie.title === "TMDB #" + id.slice(5));
  });
  if (missing.length) {
    const language = languageCode(locale);
    const found = await cachedMovieRequest(`lookup:${language}:${missing.join(",")}`, signal,
      async (requestSignal) => {
        const [wiki, tmdb] = await Promise.all([
          fetchMovieDetails(missing, language, requestSignal),
          lookupTmdb(missing, language, requestSignal),
        ]);
        return [...wiki, ...tmdb];
      });
    signal?.throwIfAborted();
    found.forEach(registerMovie);
  }
  const results = requested.map(getMovie).filter((movie): movie is Movie => !!movie);
  return [...new Map(results.map((movie) => [movie.id, movie])).values()];
}
