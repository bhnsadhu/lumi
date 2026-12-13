import { movies, type Movie } from "./movies";

export type Library = {
  ranked: string[];
  watchlist: string[];
  notes: Record<string, string>;
  likes: string[];
  following: string[];
};

export const LIBRARY_STORAGE_KEY = "lumi-library-v1";

export const DEFAULT_LIBRARY: Library = {
  ranked: [
    "parasite",
    "whiplash",
    "arrival",
    "the-grand-budapest-hotel",
    "aftersun",
    "the-truman-show",
  ],
  watchlist: ["past-lives", "perfect-days", "dune-part-two"],
  notes: {},
  likes: [],
  following: ["maya", "alex", "sophie"],
};

const movieIds = new Set(movies.map((movie) => movie.id));

function copyDefaultLibrary(): Library {
  return {
    ranked: [...DEFAULT_LIBRARY.ranked],
    watchlist: [...DEFAULT_LIBRARY.watchlist],
    notes: { ...DEFAULT_LIBRARY.notes },
    likes: [...DEFAULT_LIBRARY.likes],
    following: [...DEFAULT_LIBRARY.following],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function uniqueStrings(value: unknown, fallback: string[]): string[] {
  if (!Array.isArray(value)) return [...fallback];
  return [...new Set(value.filter((item): item is string =>
    typeof item === "string" && item.length > 0 && item.length <= 200,
  ))];
}

function sanitizeLibrary(value: unknown): Library {
  if (!isRecord(value)) return copyDefaultLibrary();

  const ranked = uniqueStrings(value.ranked, DEFAULT_LIBRARY.ranked)
    .filter((id) => movieIds.has(id));
  const rankedIds = new Set(ranked);
  const watchlist = uniqueStrings(value.watchlist, DEFAULT_LIBRARY.watchlist)
    .filter((id) => movieIds.has(id) && !rankedIds.has(id));
  const notes = Object.fromEntries(
    Object.entries(isRecord(value.notes) ? value.notes : {})
      .filter(([id, note]) => movieIds.has(id) && typeof note === "string")
      .map(([id, note]) => [id, (note as string).slice(0, 4_000)]),
  );

  return {
    ranked,
    watchlist,
    notes,
    likes: uniqueStrings(value.likes, DEFAULT_LIBRARY.likes),
    following: uniqueStrings(value.following, DEFAULT_LIBRARY.following),
  };
}

/** Storage can be blocked, unavailable during rendering, or contain older data. */
export function readLibrary(): Library {
  try {
    const stored = globalThis.localStorage?.getItem(LIBRARY_STORAGE_KEY);
    return stored ? sanitizeLibrary(JSON.parse(stored)) : copyDefaultLibrary();
  } catch {
    return copyDefaultLibrary();
  }
}

/** Returns false when persistence is unavailable; the in-memory session still works. */
export function saveLibrary(library: Library): boolean {
  try {
    if (!globalThis.localStorage) return false;
    globalThis.localStorage.setItem(
      LIBRARY_STORAGE_KEY,
      JSON.stringify(sanitizeLibrary(library)),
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

/** A relative position from 10.0 to 6.0, not an independently assigned movie rating. */
export function rankScore(index: number, total: number): string {
  if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 0 || index >= total) {
    return "—";
  }
  return (total === 1 ? 10 : 10 - (index / (total - 1)) * 4).toFixed(1);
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

/** Uses ranked genres, then reduces repeated genres to leave room for discovery. */
export function getRecommendations(library: Library): Movie[] {
  const rankedIds = new Set(library.ranked);
  const genres = new Map<string, number>();
  library.ranked.forEach((id, index) => {
    const movie = movies.find((item) => item.id === id);
    if (!movie || movie.genres.length === 0) return;
    const weight = 1 + 2 * (1 - index / Math.max(1, library.ranked.length - 1));
    for (const genre of movie.genres) {
      genres.set(genre, (genres.get(genre) ?? 0) + weight / movie.genres.length);
    }
  });

  const remaining = movies.filter((movie) => !rankedIds.has(movie.id));
  const recommendations: Movie[] = [];
  const selectedGenres = new Map<string, number>();

  while (remaining.length > 0) {
    let bestIndex = 0;
    let bestScore = -Infinity;
    remaining.forEach((movie, index) => {
      const score = movie.genres.reduce((sum, genre) => {
        const preference = 1 + (genres.get(genre) ?? 0);
        return sum + preference / (1 + (selectedGenres.get(genre) ?? 0) * 0.5);
      }, 0) / Math.max(1, movie.genres.length);
      if (score > bestScore) {
        bestScore = score;
        bestIndex = index;
      }
    });
    const [selected] = remaining.splice(bestIndex, 1);
    recommendations.push(selected);
    for (const genre of selected.genres) {
      selectedGenres.set(genre, (selectedGenres.get(genre) ?? 0) + 1);
    }
  }

  return recommendations;
}
