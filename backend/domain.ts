import { z } from "zod";
import type { CloudLibrary, Failure, Operation, SyncRequest } from "./contracts.ts";

export class Problem extends Error {
  readonly status: number;
  readonly code: Failure["error"];
  readonly retryAfter?: number;
  constructor(status: number, code: Failure["error"], retryAfter?: number) {
    super(code);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}
const conflict = () => new Problem(409, "conflict");
const invalid = () => new Problem(400, "invalid");

const starter = new Set([
  "interstellar", "dune-part-two", "past-lives", "perfect-days", "aftersun", "the-grand-budapest-hotel",
  "the-truman-show", "everything-everywhere-all-at-once", "parasite", "arrival", "in-the-mood-for-love",
  "whiplash", "the-social-network", "la-la-land", "eternal-sunshine", "portrait-of-a-lady-on-fire",
  "the-worst-person-in-the-world", "spirited-away", "moonlight", "little-women",
]);
const wikidataId = /^wd-Q[1-9]\d{0,10}$/;
const tmdbId = /^tmdb-[1-9]\d{0,9}$/;
function publicSource(id: string) {
  if (wikidataId.test(id)) return "https://www.wikidata.org/wiki/" + id.slice(3);
  if (tmdbId.test(id)) return "https://www.themoviedb.org/movie/" + id.slice(5);
}
const publicId = (value: string) => starter.has(value) || wikidataId.test(value) || tmdbId.test(value);
const manualId = /^custom-[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const id = z.string().max(50).refine((value) => publicId(value) || manualId.test(value));
const reaction = z.enum(["liked", "okay", "disliked"]);
const services = z.enum(["netflix", "prime", "disney", "apple", "hulu", "max", "paramount", "tubi", "mubi"]);
const genres = z.enum(["Drama", "Action", "Animation", "Adventure", "Comedy", "Fantasy", "Music", "Romance", "Sci-Fi", "Thriller"]);
const text = (length: number) => z.string().max(length).refine((value) =>
  !value.includes("\0") && !/[\uD800-\uDFFF]/u.test(value));
const movie = z.strictObject({
  id, title: text(500).refine((title) => !!title.trim()), year: z.union([z.literal(0), z.int().min(1800).max(2200)]),
  runtime: z.int().min(0).max(100000), director: text(500), description: text(1000),
  genres: z.array(genres).max(20), poster: z.literal(""), releaseDate: z.iso.date().optional(),
  source: z.string().max(128).optional(),
}).transform(({ source: _ignored, ...data }) => {
  const source = publicSource(data.id);
  return source ? { ...data, source } : data;
});
const source = z.union([services, z.enum(["cinema", "other"])]);
const snapshot = z.strictObject({
  ranked: z.array(id).max(2000), watchlist: z.array(id).max(2000),
  reactions: z.record(id, reaction), notes: z.record(id, text(4000)),
  movies: z.array(movie).max(2000).optional(),
  services: z.array(services).max(9).optional(), watchedOn: z.record(id, source).optional(),
  likes: z.array(text(200)).max(2000).transform(() => []),
  following: z.array(text(200)).max(2000).transform(() => []),
});
const operations = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("replace"), library: snapshot }),
  z.strictObject({ kind: z.literal("rank"), id, reaction: reaction.optional(), before: id.optional(), movie: movie.optional() }),
  z.strictObject({ kind: z.literal("unrank"), id }),
  z.strictObject({ kind: z.literal("save"), id, saved: z.boolean(), movie: movie.optional() }),
  z.strictObject({ kind: z.literal("note"), id, text: text(4000), movie: movie.optional() }),
  z.strictObject({ kind: z.literal("watchedOn"), id, source: source.nullable() }),
  z.strictObject({ kind: z.literal("services"), services: z.array(services).max(9) }),
]);
export const syncBody = z.strictObject({
  requestId: z.uuid(), baseRevision: z.int().min(0), operations: z.array(operations).min(1).max(100),
});
export const code = z.string().regex(/^[a-f0-9]{16}$/);
// Count Unicode code points after trimming and composition. Preserve joiners
// inside names and emoji while rejecting line breaks and bidi control characters.
const nickname = z.string().trim().normalize().refine((value) => [...value].length <= 32 &&
  !/[\p{Cc}\p{Cs}\p{Bidi_Control}\p{Zl}\p{Zp}\u200B\u2060]/u.test(value) &&
  (!value || /[\p{L}\p{N}\p{P}\p{S}]/u.test(value)));
export const friendBody = z.discriminatedUnion("action", [
  z.strictObject({ code, action: z.enum(["request", "accept", "decline", "unfollow", "remove", "block", "unblock"]) }),
  z.strictObject({ code, action: z.literal("nickname"), name: nickname }),
]);
export const reportBody = z.strictObject({ code, reason: z.enum(["spam", "abuse", "other"]) });

export type State = { revision: number; library: CloudLibrary; clocks: Record<string, number> };
export const historyLength = 64;

// A reorder depends on the entire comparison sequence. Notes and watch
// history on different films can be edited independently, even offline.
function fields(op: Exclude<Operation, { kind: "replace" }>): string[] {
  switch (op.kind) {
    case "rank": return ["ranked", "entry:" + op.id];
    case "unrank": return ["ranked", "entry:" + op.id, "view:" + op.id];
    case "save": return ["entry:" + op.id];
    case "note": return ["note:" + op.id];
    case "watchedOn": return ["view:" + op.id];
    case "services": return ["services"];
  }
}

export function applyChanges(state: State, patch: SyncRequest): State {
  const { baseRevision, operations } = patch;
  if (baseRevision > state.revision || baseRevision < state.revision - historyLength) throw conflict();
  const revision = state.revision + 1;
  const replacement = operations.find((op) => op.kind === "replace");
  if (replacement && operations.length !== 1) throw invalid();
  if ((replacement && baseRevision !== state.revision) || (state.clocks.all ?? 0) > baseRevision) throw conflict();
  const clocks: Record<string, number> = replacement ? { all: revision }
    : Object.fromEntries(Object.entries(state.clocks).filter(([, v]) => v > revision - historyLength));
  const library = structuredClone(replacement?.library ?? state.library);
  const metadata = new Map(library.movies?.map((m) => [m.id, m]));
  if (replacement) {
    const ranked = new Set(library.ranked);
    const saved = new Set(library.watchlist);
    if (ranked.size !== library.ranked.length || saved.size !== library.watchlist.length ||
      library.watchlist.some((key) => ranked.has(key)) ||
      Object.keys(library.reactions).some((key) => !ranked.has(key)) ||
      Object.keys(library.watchedOn ?? {}).some((key) => !ranked.has(key)) ||
      new Set(library.services).size !== (library.services?.length ?? 0) ||
      metadata.size !== (library.movies?.length ?? 0) ||
      [...metadata.keys()].some((key) => starter.has(key) ||
        (!ranked.has(key) && !saved.has(key) && !Object.hasOwn(library.notes, key)))) throw invalid();
  }
  for (const op of operations) {
    if (op.kind === "replace") continue;
    for (const field of fields(op)) {
      if ((state.clocks[field] ?? 0) > baseRevision) throw conflict();
      clocks[field] = revision;
    }
    if (op.kind === "services") {
      library.services = [...new Set(op.services)];
      continue;
    }
    const { id } = op;
    if ("movie" in op && op.movie) {
      if (id !== op.movie.id || starter.has(id)) throw invalid();
      if (!metadata.has(id)) metadata.set(id, op.movie);
    }
    switch (op.kind) {
      case "rank": {
        library.ranked = library.ranked.filter((key) => key !== id);
        const position = op.before ? library.ranked.indexOf(op.before) : library.ranked.length;
        if (position < 0) throw conflict();
        library.ranked.splice(position, 0, id);
        library.watchlist = library.watchlist.filter((key) => key !== id);
        if (op.reaction) library.reactions[id] = op.reaction;
        else delete library.reactions[id];
        break;
      }
      case "unrank":
        library.ranked = library.ranked.filter((key) => key !== id);
        delete library.reactions[id];
        if (library.watchedOn) delete library.watchedOn[id];
        break;
      case "save":
        if (op.saved && library.ranked.includes(id)) throw conflict();
        if (op.saved && !library.watchlist.includes(id)) library.watchlist.push(id);
        if (!op.saved) library.watchlist = library.watchlist.filter((key) => key !== id);
        break;
      case "note":
        if (op.text) library.notes[id] = op.text;
        else delete library.notes[id];
        break;
      case "watchedOn":
        if (op.source && !library.ranked.includes(id)) throw conflict();
        if (op.source) (library.watchedOn ??= {})[id] = op.source;
        else if (library.watchedOn) delete library.watchedOn[id];
        break;
    }
  }
  const referenced = new Set([...library.ranked, ...library.watchlist, ...Object.keys(library.notes)]);
  if (referenced.size > 2000) throw new Problem(413, "too_large");
  library.movies = [];
  for (const key of referenced) {
    // Clients resolve these IDs at display time. Keep provider metadata out of account storage.
    if (starter.has(key) || tmdbId.test(key)) continue;
    const movie = metadata.get(key);
    if (!movie) throw invalid();
    library.movies.push(movie);
  }
  let prior = 0;
  for (const key of library.ranked) {
    const choice = library.reactions[key];
    if (!choice) continue;
    const current = reaction.options.indexOf(choice);
    if (current < prior) throw invalid();
    prior = current;
  }
  if (Buffer.byteLength(JSON.stringify(library)) > 1024 * 1024) throw new Problem(413, "too_large");
  return { revision, library, clocks };
}

// Only canonical IDs cross the social boundary. A manual title, note, watch
// history, local profile or an imported title string can never reach this list.
export function visibleRanking(library: CloudLibrary): string[] {
  return library.ranked.filter(publicId).slice(0, 25);
}
