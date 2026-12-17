import { createHash } from "node:crypto";
import { z } from "zod";
import type { TmdbFilm } from "./contracts.ts";
import { Problem } from "./domain.ts";
import { readJson } from "./json.ts";

const language = z.enum(["en", "es", "fr"]);
const locale = { en: "en-US", es: "es-ES", fr: "fr-FR" };
const filmNumber = z.int().min(1).max(9_999_999_999);
const label = (max: number) => z.string().trim().min(1).max(max).regex(/^[^\p{Cc}\p{Cs}\p{Bidi_Control}]+$/u);
export const catalogBody = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("search"), language, query: label(160).min(2),
    page: z.int().min(1).max(10).default(1),
  }),
  z.strictObject({ kind: z.literal("movies"), language, ids: z.array(filmNumber).min(1).max(12) }),
  z.strictObject({ kind: z.literal("releases"), language }),
]);
type CatalogRequest = z.infer<typeof catalogBody>;
type Result = { results: TmdbFilm[]; more?: boolean };

const genres = new Map([
  [28, "Action"], [12, "Adventure"], [16, "Animation"], [35, "Comedy"], [18, "Drama"],
  [14, "Fantasy"], [10402, "Music"], [10749, "Romance"], [878, "Sci-Fi"], [53, "Thriller"],
]);
const image = z.string().regex(/^\/[a-zA-Z0-9_-]{1,100}\.jpg$/).catch("");
const person = z.object({ name: label(160), job: z.string().optional(), order: z.int().optional() });
const trailer = z.object({
  site: z.literal("YouTube"), type: z.literal("Trailer"), official: z.literal(true),
  key: z.string().regex(/^[\w-]{11}$/),
});
const movie = z.object({
  id: filmNumber, adult: z.literal(false), title: label(500),
  release_date: z.union([z.literal(""), z.iso.date().refine((date) =>
    date >= "1800-01-01" && date <= "2200-12-31")]).nullish(),
  runtime: z.int().min(0).max(100_000).nullish(),
  original_language: z.string().regex(/^[a-z]{2,3}$/).catch(""),
  overview: z.string().nullish(),
  poster_path: image, backdrop_path: image,
  genres: z.array(z.object({ id: z.int() })).max(50).optional(),
  genre_ids: z.array(z.int()).max(50).optional(),
  credits: z.object({
    cast: z.array(person).max(1000).catch([]), crew: z.array(person).max(3000).catch([]),
  }).optional(),
  videos: z.object({ results: z.array(z.unknown()).max(500) }).optional(),
});
const list = z.object({ results: z.array(z.unknown()).max(20), total_pages: z.int().nonnegative().optional() });

function film(raw: unknown): TmdbFilm | undefined {
  const data = movie.safeParse(raw).data;
  // The provider must explicitly mark each film non-adult, including direct ID lookups.
  if (!data) return;
  const ids = data.genre_ids ?? data.genres?.map(({ id }) => id) ?? [];
  const cast = data.credits?.cast.sort((a, b) => (a.order ?? Infinity) - (b.order ?? Infinity));
  const directors = data.credits?.crew.filter(({ job }) => job === "Director").map(({ name }) => name);
  const video = data.videos?.results.map((entry) => trailer.safeParse(entry).data).find(Boolean);
  return {
    id: data.id, title: data.title, releaseDate: data.release_date ?? "", runtime: data.runtime ?? 0,
    genres: [...new Set(ids.flatMap((id) => genres.get(id) ?? []))],
    overview: (data.overview ?? "").replace(/[\p{Cc}\p{Cs}\p{Bidi_Control}]/gu, " ").trim()
      .slice(0, 1000).replace(/[\uD800-\uDBFF]$/, ""),
    language: data.original_language, poster: data.poster_path, backdrop: data.backdrop_path,
    director: [...new Set(directors)].slice(0, 3).join(" & "),
    cast: cast?.slice(0, 5).map(({ name }) => name) ?? [], trailer: video?.key ?? "",
  };
}

function recentWindow() {
  const now = Date.now();
  const date = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString().slice(0, 10);
  return { "primary_release_date.gte": date(59), "primary_release_date.lte": date(0) };
}

function providerDelay(response: Response) {
  const value = response.headers.get("retry-after")?.trim();
  if (value) {
    const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now();
    if (Number.isFinite(ms) && ms > 0) return ms;
  }
  if (response.status === 429) return 30_000;
  if (response.status === 401 || response.status === 403) return 60_000;
  return 0;
}

// All state is per warm instance. Independent origins share the same provider budget.
// Keep only the small public projection in memory, keyed by a digest so search text
// is not retained in a cache key. No database or account information is used.
export function tmdbCatalog(token: string, send: typeof fetch = fetch) {
  const cache = new Map<string, { until: number; result: Result }>();
  const pending = new Map<string, Promise<Result>>();
  const waiting: Array<() => void> = [];
  let active = 0;
  let credits = 24;
  let refilled = Date.now();
  let pausedUntil = 0;
  let pausedStatus = 429;

  function checkPause() {
    const seconds = Math.ceil((pausedUntil - Date.now()) / 1000);
    if (seconds > 0) throw new Problem(pausedStatus, pausedStatus === 429 ? "rate_limited" : "unavailable", seconds);
  }

  async function load(url: URL, signal: AbortSignal, parse: (raw: unknown) => Result): Promise<Result> {
    if (active < 4) active++;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      signal.throwIfAborted();
      checkPause();
      const now = Date.now();
      credits = Math.min(24, credits + (now - refilled) / 100);
      refilled = now;
      if (credits < 1) throw new Problem(429, "rate_limited", 1);
      credits--;
      const response = await send(url, {
        headers: { Authorization: "Bearer " + token, Accept: "application/json" },
        signal, cache: "no-store", credentials: "omit", redirect: "error",
      });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 404 && url.pathname.startsWith("/3/movie/")) return { results: [] };
        const delay = providerDelay(response);
        if (delay && Date.now() + delay > pausedUntil) {
          pausedUntil = Date.now() + delay;
          pausedStatus = response.status === 429 ? 429 : 503;
        }
        checkPause();
        throw new Problem(503, "unavailable");
      }
      const { raw } = await readJson(response, 1024 * 1024).catch(() => { throw new Problem(503, "unavailable"); });
      return parse(raw);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  }

  function lookup(url: URL, signal: AbortSignal, ttl: number, parse: (raw: unknown) => Result) {
    const key = createHash("sha256").update(url.href).digest("hex");
    const hit = cache.get(key);
    if (hit && hit.until > Date.now()) return Promise.resolve(hit.result);
    const running = pending.get(key);
    if (running) return running;
    if (pending.size >= 24) throw new Problem(429, "rate_limited", 1);
    const work = load(url, signal, parse).then((result) => {
      cache.delete(key);
      if (cache.size >= 256) cache.delete(cache.keys().next().value!);
      cache.set(key, { until: Date.now() + ttl, result });
      return result;
    }).finally(() => pending.delete(key));
    pending.set(key, work);
    return work;
  }

  return async (request: CatalogRequest): Promise<Result> => {
    if (!token) throw new Problem(503, "unavailable");
    const now = Date.now();
    for (const [key, hit] of cache) if (hit.until <= now) cache.delete(key);
    // Each batch shares one deadline, including time spent waiting for a slot.
    const signal = AbortSignal.timeout(6000);
    function endpoint(path: string, parameters: Record<string, string>) {
      const url = new URL("https://api.themoviedb.org/3/" + path);
      url.search = new URLSearchParams({ language: locale[request.language], ...parameters }).toString();
      return url;
    }
    if (request.kind === "movies") {
      const records = await Promise.allSettled([...new Set(request.ids)].map(async (id) => {
        const url = endpoint("movie/" + id, { append_to_response: "credits,videos" });
        return lookup(url, signal, 3_600_000, (raw) => {
          const item = film(raw);
          return { results: item?.id === id ? [item] : [] };
        });
      }));
      // A single unavailable image or slow detail response should not discard
      // every other cover. Still report rate limits so the client can back off.
      const results = records.flatMap((record) => record.status === "fulfilled" ? record.value.results : []);
      for (const record of records) {
        if (record.status === "rejected" && (!results.length ||
            (record.reason instanceof Problem && record.reason.retryAfter))) throw record.reason;
      }
      return { results };
    }

    const window = recentWindow();
    const url = request.kind === "search"
      ? endpoint("search/movie", { include_adult: "false", query: request.query, page: String(request.page) })
      : endpoint("discover/movie", { include_adult: "false", include_video: "false", sort_by: "popularity.desc", ...window });
    return lookup(url, signal, 300_000, (raw) => {
      const data = list.parse(raw);
      const results = new Map<number, TmdbFilm>();
      for (const row of data.results) {
        const item = film(row);
        if (!item || results.has(item.id)) continue;
        if (request.kind === "releases" && (item.releaseDate < window["primary_release_date.gte"] ||
          item.releaseDate > window["primary_release_date.lte"])) continue;
        results.set(item.id, item);
      }
      const more = request.kind === "search" && request.page < Math.min(10, data.total_pages ?? 1);
      return { results: [...results.values()], more };
    });
  };
}
