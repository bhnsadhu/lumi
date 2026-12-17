import { rememberLanguages } from "./film-languages";
import type { Library } from "./library";
import { getMovie, registerMovie, tmdbId, validateMovie, type Movie } from "./movies";

type Title = Pick<Movie, "id" | "title" | "year" | "runtime" | "director" | "genres"> & {
  language: string;
  fetched: number;
};
const lifetime = 30 * 86_400_000;
const storageKey = (uid?: string) => "lumi-tmdb-titles-v1:" + (uid ? "user:" + uid : "guest");
const previews = new Map<string, Title>();
const saved = new Map<string, Title>();
let referenced = new Set<string>();
let scope = "";
let previous: string | null = null;
let refresh: (() => void) | undefined;

function basic(movie: Movie, language: string, fetched: number): Title {
  const { id, title, year, runtime, director, genres } = movie;
  return { id, title, year, runtime, director, genres, language, fetched };
}

function validDate(fetched: number) {
  const age = Date.now() - fetched;
  return Number.isSafeInteger(fetched) && age >= 0 && age < lifetime;
}

function keep(records: Map<string, Title>, item: Title, limit: number) {
  records.delete(item.id);
  if (records.size >= limit) records.delete(records.keys().next().value!);
  records.set(item.id, item);
}

// Rebuild the allowlisted fields even for records read from this device.
function restore() {
  try {
    previous = localStorage.getItem(scope);
    if (!previous || previous.length > 1_500_000) return;
    const rows = JSON.parse(previous);
    if (!Array.isArray(rows) || rows.length > 1000) return;
    for (const row of rows) {
      const movie = validateMovie(row);
      if (!movie || !tmdbId.test(movie.id) || !validDate(row.fetched) || !referenced.has(movie.id) ||
        typeof row.language !== "string" || (row.language && !/^[a-z]{2,3}$/.test(row.language))) continue;
      saved.set(movie.id, basic(movie, row.language, row.fetched));
    }
  } catch { /* The library IDs are usable even if the optional cache is missing. */ }
}

function persist() {
  if (!scope) return;
  const value = saved.size ? JSON.stringify([...saved.values()]) : null;
  if (value === previous) return;
  try {
    if (value) localStorage.setItem(scope, value);
    else localStorage.removeItem(scope);
    previous = value;
  } catch { /* Never interfere with saving the library itself. */ }
}

// Search previews stay in memory until a library edit references their ID.
export function rememberTmdbTitle(movie: Movie, language: string): void {
  if (!tmdbId.test(movie.id) || (language && !/^[a-z]{2,3}$/.test(language))) return;
  const validated = validateMovie(movie);
  if (!validated) return;
  const item = basic(validated, language, Date.now());
  if (referenced.has(item.id)) {
    keep(saved, item, 1000);
    persist();
  } else keep(previews, item, 400);
  if (getMovie(item.id)) {
    registerMovie(validated);
    rememberLanguages(item.id, [language]);
    refresh?.();
  }
}

// Bind only after the account controller has hydrated this session's IDs.
// Restoring a title never restarts its lifetime.
export function watchTmdbTitles(uid: string | undefined, library: Library, onChange: () => void) {
  const key = storageKey(uid);
  if (scope && scope !== key) clearTmdbTitles();
  referenced = new Set([...library.ranked, ...library.watchlist, ...Object.keys(library.notes)]
    .filter((id) => tmdbId.test(id)));
  if (!scope) {
    scope = key;
    restore();
  }
  for (const [id, item] of saved) {
    if (!validDate(item.fetched)) saved.delete(id);
    else if (!referenced.has(id)) {
      saved.delete(id);
      keep(previews, item, 400);
    }
  }
  let changed = false;
  for (const id of referenced) {
    const preview = previews.get(id);
    if (preview && validDate(preview.fetched)) keep(saved, preview, 1000);
    previews.delete(id);
    const item = saved.get(id);
    const current = getMovie(id);
    if (item && (!current || current.title === "TMDB #" + id.slice(5))) {
      registerMovie({ ...item, description: "", poster: "" });
      rememberLanguages(id, [item.language]);
      changed = true;
    }
  }
  persist();
  refresh = onChange;
  if (changed) onChange();
  return () => { if (refresh === onChange) refresh = undefined; };
}

export function clearTmdbTitles(): void {
  scope = "";
  previous = null;
  refresh = undefined;
  saved.clear();
  previews.clear();
  referenced.clear();
}

export function purgeTmdbTitles(uid: string): void {
  const key = storageKey(uid);
  if (scope === key) clearTmdbTitles();
  try { localStorage.removeItem(key); }
  catch {
    try { localStorage.setItem(key, ""); } catch { /* Storage access is blocked. */ }
  }
}
