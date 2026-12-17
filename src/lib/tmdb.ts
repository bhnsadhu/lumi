import { useEffect, useSyncExternalStore } from "react";
import type { TmdbFilm } from "../../backend/contracts";
import galleries from "../data/galleries.json";
import { accountConfig } from "./account-config";
import { galleryId } from "./artwork";
import { rememberLanguages } from "./film-languages";
import { getMovie, isReleaseDate, tmdbId, validateMovie, type Movie } from "./movies";
import { clearTmdbTitles, rememberTmdbTitle } from "./tmdb-titles";

export type { TmdbFilm };
export const tmdbEnabled = !!accountConfig.api && import.meta.env.VITE_TMDB_ENABLED === "true";

const byNumber = new Map(Object.entries(galleries).map(([id, number]) => [number, id]));
const movieNumber = (id: string) => tmdbId.test(id) ? Number(id.slice(5)) : galleryId(id);
const languageOf = (locale: string) => {
  const base = locale.toLowerCase().split("-")[0];
  return base === "es" || base === "fr" ? base : "en";
};
const imagePath = /^\/[A-Za-z0-9_-]{1,100}\.jpg$/;
export function tmdbImage(path: string, size: "w342" | "w500" | "w780") {
  if (typeof path === "string" && imagePath.test(path)) return `https://image.tmdb.org/t/p/${size}${path}`;
}

type Query = { kind: "movies"; ids: number[] } | { kind: "search"; query: string; page: number } | { kind: "releases" };
type Entry = { film: TmdbFilm; full: boolean; expires: number };
const films = new Map<string, Entry>();
const listeners = new Set<() => void>();
const controllers = new Set<AbortController>();
const keyOf = (number: number, language: string) => language + ":" + number;
const current = (key: string) => {
  const item = films.get(key);
  return item && item.expires > Date.now() ? item : undefined;
};
function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
function notify() { for (const listener of listeners) listener(); }

function parseFilm(film: TmdbFilm): Movie | null {
  if (!Number.isSafeInteger(film?.id) || !tmdbId.test("tmdb-" + film.id) ||
      typeof film.poster !== "string" || typeof film.backdrop !== "string" || typeof film.trailer !== "string" ||
      typeof film.title !== "string" || typeof film.overview !== "string" ||
      typeof film.director !== "string" || typeof film.runtime !== "number" ||
      !Array.isArray(film.genres) || !Array.isArray(film.cast) || film.cast.length > 5 ||
      !film.cast.every((entry) => typeof entry === "string" && entry.length <= 160) ||
      typeof film.language !== "string" || (film.language && !/^[a-z]{2,3}$/.test(film.language)) ||
      (film.releaseDate !== "" && !isReleaseDate(film.releaseDate))) return null;
  return validateMovie({
    id: "tmdb-" + film.id, title: film.title, genres: film.genres, runtime: film.runtime,
    director: film.director, description: film.overview,
    year: Number(film.releaseDate.slice(0, 4)), releaseDate: film.releaseDate,
  });
}

// A known Wikidata film or starter keeps its own name, source and ID. Provider
// artwork and synopses are never copied into an existing library record.
function record(film: TmdbFilm, language: string, full: boolean, explicitId?: string): Movie | undefined {
  const key = keyOf(film.id, language);
  const previous = current(key);
  if (previous?.full && !full) film = previous.film;
  const movie = parseFilm(film);
  if (!movie) return;
  if (!previous?.full || full) {
    films.delete(key);
    if (films.size >= 400) films.delete(films.keys().next().value!);
    films.set(key, { film, full, expires: Date.now() + (full ? 3_600_000 : 600_000) });
  }
  const local = explicitId ?? byNumber.get(film.id);
  if (local && !tmdbId.test(local)) return getMovie(local);
  rememberLanguages(movie.id, [film.language]);
  if (!previous?.full || full) rememberTmdbTitle(movie, film.language);
  return movie;
}

let retryAt = 0;
async function request(query: Query, language: string, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!tmdbEnabled || Date.now() < retryAt) throw new Error("Catalog unavailable");
  const controller = new AbortController();
  controllers.add(controller);
  const abort = () => controller.abort();
  const timer = setTimeout(abort, 8000);
  signal?.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch(accountConfig.api + "/v1/catalog", {
      method: "POST", credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...query, language }),
      signal: controller.signal,
    });
    if (response.status === 429 || response.status === 503) {
      const seconds = Number(response.headers.get("Retry-After"));
      retryAt = Math.max(retryAt, Date.now() + (Number.isFinite(seconds) && seconds > 0 ? seconds : 30) * 1000);
    }
    if (!response.ok) throw new Error("Catalog unavailable");
    const data = await response.json();
    controller.signal.throwIfAborted();
    if (!Array.isArray(data?.results) || data.results.length > 20) throw new Error("Invalid catalog response");
    const found = new Map<number, Movie>();
    for (const film of data.results as TmdbFilm[]) {
      if (!film || found.has(film.id) || (query.kind === "movies" && !query.ids.includes(film.id))) continue;
      const item = record(film, language, query.kind === "movies",
        query.kind === "movies" ? "tmdb-" + film.id : undefined);
      if (item) found.set(film.id, item);
    }
    notify();
    return { movies: [...found.values()], more: data.more === true };
  } finally {
    clearTimeout(timer);
    controllers.delete(controller);
    signal?.removeEventListener("abort", abort);
  }
}

export async function searchTmdb(term: string, locale: string, page: number, signal: AbortSignal) {
  const query = term.trim().slice(0, 160);
  if (query.length < 2 || !Number.isInteger(page) || page < 1 || page > 10) {
    return { movies: [], more: false };
  }
  return request({ kind: "search", query, page }, languageOf(locale), signal);
}

export async function tmdbReleases(locale: string, signal: AbortSignal) {
  const language = languageOf(locale);
  const { movies } = await request({ kind: "releases" }, language, signal);
  return movies.map((movie) => {
    // Use the provider date for this view only, even for an offline catalog match.
    const number = movieNumber(movie.id);
    const date = number && current(keyOf(number, language))?.film.releaseDate;
    return date ? { ...movie, releaseDate: date } : movie;
  });
}

export async function lookupTmdb(ids: string[], locale: string, signal: AbortSignal) {
  const numbers = [...new Set(ids.filter((id) => tmdbId.test(id)).map((id) => Number(id.slice(5))))].slice(0, 25);
  const results: Movie[] = [];
  while (numbers.length) {
    const batch = await request({ kind: "movies", ids: numbers.splice(0, 12) }, languageOf(locale), signal);
    results.push(...batch.movies);
  }
  return results;
}

// Poster grids share one bounded queue. Short-lived rows can unsubscribe
// before a batch starts. A preview already supplies artwork for search results.
type Job = { id: number; language: string; users: number };
const queue = new Map<string, Job>();
let timer: ReturnType<typeof setTimeout> | undefined;
let running = false;
function schedule(delay: number) {
  if (running || timer || !queue.size) return;
  timer = setTimeout(flush, delay);
}
async function flush() {
  timer = undefined;
  const language = queue.values().next().value?.language;
  if (!language) return;
  const batch = [...queue].filter(([, job]) => job.language === language).slice(0, 12);
  running = true;
  try {
    await request({ kind: "movies", ids: batch.map(([, job]) => job.id) }, language);
  } catch {
    // Keep local covers and allow a new attempt on the next visit.
  } finally {
    for (const [key, job] of batch) if (queue.get(key) === job) queue.delete(key);
    running = false;
    schedule(250);
  }
}
export function useTmdbFilm(id: string, locale: string, visible: boolean, details = false) {
  const number = tmdbEnabled && visible ? movieNumber(id) : undefined;
  const language = languageOf(locale);
  const key = number && keyOf(number, language);
  const item = useSyncExternalStore(subscribe, () => key ? current(key) : undefined);
  useEffect(() => {
    if (!number || !key || (item && (!details || item.full))) return;
    const job = queue.get(key) ?? { id: number, language, users: 0 };
    job.users++;
    queue.set(key, job);
    schedule(40);
    return () => {
      if (--job.users === 0 && queue.get(key) === job) queue.delete(key);
    };
  }, [key, number, language, details, item]);
  return item?.film;
}

export function clearTmdbCache() {
  for (const controller of controllers) controller.abort();
  clearTimeout(timer);
  timer = undefined;
  queue.clear();
  films.clear();
  clearTmdbTitles();
  notify();
}
