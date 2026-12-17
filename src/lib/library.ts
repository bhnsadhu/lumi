import { providers, type ProviderId } from "./streaming";
import { getMovie, isRemoteMovie, movies, registerMovie, tmdbId, validateMovie, type Movie } from "./movies";

export const reactions = ["liked", "okay", "disliked"] as const;
export type Reaction = typeof reactions[number];

export type WatchSource = ProviderId | "cinema" | "other";
export type Library = {
  ranked: string[];
  reactions: Record<string, Reaction>;
  watchlist: string[];
  notes: Record<string, string>;
  likes: string[];
  following: string[];
  movies?: Movie[];
  services?: ProviderId[];
  watchedOn?: Record<string, WatchSource>;
};

export const LIBRARY_STORAGE_KEY = "lumi-library-v1";

export function emptyLibrary(): Library {
  return { ranked: [], reactions: {}, watchlist: [], notes: {}, likes: [], following: [] };
}

export const DEFAULT_LIBRARY = emptyLibrary();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function uniqueStrings(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.filter((item): item is string =>
    typeof item === "string" && item.length > 0 && item.length <= 200,
  ))];
}

const staticIds = new Set(movies.map((movie) => movie.id));

function sanitizeLibrary(value: unknown): Library {
  if (!isRecord(value)) return emptyLibrary();
  const extra = new Map<string, Movie>();
  if (Array.isArray(value.movies)) {
    for (const entry of value.movies) {
      const movie = validateMovie(entry);
      if (movie && isRemoteMovie(movie)) extra.set(movie.id, movie);
    }
  }
  const knownMovie = (id: string) => staticIds.has(id) || tmdbId.test(id) || extra.has(id);
  const ranked = uniqueStrings(value.ranked).filter(knownMovie);
  const rankedIds = new Set(ranked);
  const watchlist = uniqueStrings(value.watchlist)
    .filter((id) => knownMovie(id) && !rankedIds.has(id));
  const notes = Object.fromEntries(
    Object.entries(isRecord(value.notes) ? value.notes : {})
      .filter(([id, note]) => knownMovie(id) && typeof note === "string")
      .map(([id, note]) => [id, (note as string).slice(0, 4_000)]),
  );

  // Preserve old positions without assigning anyone a reaction they didn't choose.
  const savedReactions = isRecord(value.reactions) ? value.reactions : {};
  const validReactions: Library["reactions"] = {};
  let previous = 0;
  for (const id of ranked) {
    const index = reactions.indexOf(savedReactions[id] as Reaction);
    if (index < previous) continue;
    validReactions[id] = reactions[index];
    previous = index;
  }

  const serviceIds = new Set<string>(providers.map(({ id }) => id));
  const services = uniqueStrings(value.services).filter((id): id is ProviderId => serviceIds.has(id));
  const watchedOn = Object.fromEntries(
    Object.entries(isRecord(value.watchedOn) ? value.watchedOn : {})
      .filter(([id, source]) => rankedIds.has(id) && typeof source === "string" &&
        (serviceIds.has(source) || source === "cinema" || source === "other")),
  ) as Record<string, WatchSource>;
  const referenced = new Set([...ranked, ...watchlist, ...Object.keys(notes)]);
  const metadata = [...extra.values()].filter((movie) => referenced.has(movie.id));
  return {
    ranked,
    reactions: validReactions,
    watchlist,
    notes,
    likes: uniqueStrings(value.likes),
    following: uniqueStrings(value.following),
    ...(services.length ? { services } : {}),
    ...(Object.keys(watchedOn).length ? { watchedOn } : {}),
    ...(metadata.length ? { movies: metadata } : {}),
  };
}

export function serializeLibrary(library: Library): string {
  const ids = new Set([...library.ranked, ...library.watchlist, ...Object.keys(library.notes)]);
  // Confirmed backups supply their own metadata before the registry is hydrated.
  const imported = new Map(library.movies?.map((movie) => [movie.id, movie]));
  const metadata = [...ids].filter((id) => isRemoteMovie(id)).map((id) => imported.get(id) ?? getMovie(id))
    .filter((movie): movie is Movie => !!movie);
  return JSON.stringify(sanitizeLibrary({ ...library, movies: metadata }));
}

/** Register imported metadata only after the user confirms replacement. */
export function hydrateLibrary(library: Library): Library {
  library.movies?.forEach((movie) => registerMovie(movie));
  // Keep the person's list intact even on a new device without a catalog connection.
  for (const id of [...library.watchlist, ...library.ranked, ...Object.keys(library.notes)]) {
    if (tmdbId.test(id) && !getMovie(id)) {
      registerMovie({ id, title: "TMDB #" + id.slice(5), director: "", runtime: 0,
        year: 0, genres: [], description: "", poster: "" });
    }
  }
  return library;
}

/** Reject incomplete backups instead of replacing an existing library with partial data. */
export function parseBackup(json: string): Library {
  const value: unknown = JSON.parse(json);
  if (!isRecord(value) || !isRecord(value.notes)) throw new Error("Invalid backup");
  const parsed = sanitizeLibrary(value);
  for (const field of ["ranked", "watchlist", "likes", "following"] as const) {
    if (!Array.isArray(value[field]) || parsed[field].length !== value[field].length) {
      throw new Error("Invalid " + field);
    }
  }
  if (value.services !== undefined &&
    (!Array.isArray(value.services) || value.services.length !== (parsed.services?.length || 0))) {
    throw new Error("Invalid services");
  }
  if (value.watchedOn !== undefined && (!isRecord(value.watchedOn) ||
    Object.entries(value.watchedOn).some(([id, source]) => parsed.watchedOn?.[id] !== source))) {
    throw new Error("Invalid watch history");
  }
  for (const field of ["notes", "reactions"] as const) {
    const input = field === "reactions" && value.reactions === undefined ? {} : value[field];
    if (!isRecord(input) || Object.entries(input).some(([id, entry]) => parsed[field][id] !== entry)) {
      throw new Error("Invalid " + field);
    }
  }
  return parsed;
}

/** Storage can be blocked, unavailable during rendering, or contain older data. */
export function readLibrary(registerMetadata = true): Library {
  try {
    const stored = globalThis.localStorage?.getItem(LIBRARY_STORAGE_KEY);
    const library = stored ? sanitizeLibrary(JSON.parse(stored)) : emptyLibrary();
    return registerMetadata ? hydrateLibrary(library) : library;
  } catch {
    return emptyLibrary();
  }
}

/** Returns false when persistence is unavailable; the in-memory session still works. */
export function saveLibrary(library: Library): boolean {
  try {
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(
      LIBRARY_STORAGE_KEY,
      serializeLibrary(library),
    );
    return true;
  } catch {
    return false;
  }
}

/** Index is the final position after removing previous occurrences of the movie. */
export function insertRanking(ranked: string[], movieId: string, index: number): string[] {
  const next = [...new Set(ranked)].filter((id) => id !== movieId);
  const position = Number.isFinite(index)
    ? Math.max(0, Math.min(next.length, Math.floor(index)))
    : next.length;
  next.splice(position, 0, movieId);
  return next;
}

export interface Range {
  low: number;
  high: number;
}

/** A half-open range of opponents. Older movies without reactions keep their order. */
export function rankingRange(library: Library, id: string, reaction: Reaction): Range {
  const other = library.ranked.filter((movie) => movie !== id);
  const bucket = reactions.indexOf(reaction);
  let low = 0;
  let high = other.length;
  for (const [index, movie] of other.entries()) {
    const otherBucket = reactions.indexOf(library.reactions[movie]);
    if (otherBucket < 0) continue;
    if (otherBucket < bucket) low = index + 1;
    if (otherBucket > bucket) {
      high = index;
      break;
    }
  }
  return { low, high };
}

export function midpoint(range: Range): number {
  return Math.floor((range.low + range.high) / 2);
}

export function compareNext(range: Range, preferNew: boolean): Range {
  const middle = midpoint(range);
  return preferNew ? { ...range, high: middle } : { ...range, low: middle + 1 };
}

export function rankMovie(library: Library, id: string, reaction: Reaction, index: number): Library {
  const range = rankingRange(library, id, reaction);
  const position = Math.min(range.high, Math.max(range.low, index));
  return {
    ...library,
    ranked: insertRanking(library.ranked, id, position),
    reactions: { ...library.reactions, [id]: reaction },
    watchlist: library.watchlist.filter((movie) => movie !== id),
  };
}

export function unrankMovie(library: Library, id: string): Library {
  const reactions = { ...library.reactions };
  delete reactions[id];
  const watchedOn = { ...library.watchedOn };
  delete watchedOn[id];
  return {
    ...library, reactions, watchedOn, ranked: library.ranked.filter((movie) => movie !== id),
  };
}

/** Undo just the removal, preserving edits that arrived while the toast was open. */
export function undoUnrank(current: Library, before: Library, id: string): Library | null {
  const remaining = before.ranked.filter((key) => key !== id);
  if (remaining.length === before.ranked.length || current.watchlist.includes(id) ||
    current.ranked.length !== remaining.length || current.ranked.some((key, index) =>
      key !== remaining[index] || current.reactions[key] !== before.reactions[key])) return null;
  const source = before.watchedOn?.[id];
  const metadata = before.movies?.find((movie) => movie.id === id);
  return {
    ...current, ranked: before.ranked, reactions: before.reactions,
    ...(source && { watchedOn: { ...current.watchedOn, [id]: source } }),
    ...(metadata && !current.movies?.some((movie) => movie.id === id) && { movies: [...current.movies ?? [], metadata] }),
  };
}

/** Percentage of shared movie pairs whose relative order agrees in both lists. */
export function compareTaste(own: string[], other: string[]): number | null {
  const otherPositions = new Map([...new Set(other)].map((id, index) => [id, index]));
  const shared = [...new Set(own)].filter((id) => otherPositions.has(id));
  if (shared.length < 2) return null;

  let agreed = 0;
  let pairs = 0;
  for (let first = 0; first < shared.length; first += 1) {
    for (let second = first + 1; second < shared.length; second += 1) {
      pairs += 1;
      if (otherPositions.get(shared[first])! < otherPositions.get(shared[second])!) agreed += 1;
    }
  }
  return Math.round((agreed / pairs) * 100);
}

/** The strongest specific link to a film the viewer actually liked. */
export function recommendationReason(library: Library, movie: Movie) {
  let genreMatch: { movie: Movie; genre: string } | undefined;
  for (const id of library.ranked) {
    if (library.reactions[id] !== "liked") continue;
    const liked = getMovie(id);
    if (!liked) continue;
    if (movie.director && liked.director === movie.director) return { movie: liked, genre: "" };
    const shared = movie.genres.find((genre) => liked.genres.includes(genre));
    if (shared && !genreMatch) genreMatch = { movie: liked, genre: shared };
  }
  return genreMatch;
}

/** Take one set of unsaved candidates per Discover visit. Starter metadata wins ties. */
export function discoverCatalog(watchlist: string[], releases: Movie[], catalog: Movie[] = movies): Movie[] {
  const seen = new Set(watchlist);
  return [...releases.filter(({ id }) => !staticIds.has(id)), ...catalog].filter(({ id }) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** Prioritize liked directors and genres, then reduce repeated genres for variety. */
export function getRecommendations(library: Library, catalog: Movie[] = movies): Movie[] {
  const rankedIds = new Set(library.ranked);
  const genres = new Map<string, number>();
  const directors = new Map<string, number>();
  library.ranked.forEach((id, index) => {
    if (library.reactions[id] !== "liked") return;
    const movie = getMovie(id);
    if (!movie) return;
    const weight = 1 + 2 * (1 - index / Math.max(1, library.ranked.length - 1));
    if (movie.director) directors.set(movie.director, (directors.get(movie.director) || 0) + weight);
    for (const genre of movie.genres) {
      genres.set(genre, (genres.get(genre) ?? 0) + weight / movie.genres.length);
    }
  });

  const remaining = catalog.filter((movie) => !rankedIds.has(movie.id));
  const recommendations: Movie[] = [];
  const selectedGenres = new Map<string, number>();

  // Diversify the first screenfuls. A greedy pass over the entire expanded
  // catalog would rescore millions of pairs on every watchlist change.
  function score(movie: Movie) {
    return 1.5 * (directors.get(movie.director) || 0) + movie.genres.reduce((sum, genre) => {
      const preference = 1 + (genres.get(genre) ?? 0);
      return sum + preference / (1 + (selectedGenres.get(genre) ?? 0) * 0.5);
    }, 0) / Math.max(1, movie.genres.length);
  }

  while (remaining.length > 0 && recommendations.length < 24) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    remaining.forEach((movie, index) => {
      const value = score(movie);
      if (value > bestScore) {
        bestScore = value;
        bestIndex = index;
      }
    });
    const [selected] = remaining.splice(bestIndex, 1);
    recommendations.push(selected);
    for (const genre of selected.genres) {
      selectedGenres.set(genre, (selectedGenres.get(genre) ?? 0) + 1);
    }
  }

  const tail = remaining.map((movie) => ({ movie, score: score(movie) }));
  tail.sort((a, b) => b.score - a.score);
  return recommendations.concat(tail.map(({ movie }) => movie));
}
