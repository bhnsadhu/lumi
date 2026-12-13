import type { Account, Operation } from "../../backend/contracts";
import { emptyLibrary, hydrateLibrary, insertRanking, parseBackup, serializeLibrary, type Library } from "./library";
import { getMovie, isRemoteMovie } from "./movies";

export function cleanLibrary(library: Library): Library {
  return parseBackup(serializeLibrary(library));
}

export function validateAccount(value: Account): Account {
  if (!Number.isSafeInteger(value?.revision) || value.revision < 0 ||
    !/^[a-f0-9]{16}$/.test(value.profile?.code)) throw new Error("Invalid account response");
  return { revision: value.revision, profile: { code: value.profile.code },
    library: parseBackup(JSON.stringify(value.library)) };
}

/** Capture explicit edits; a later device can merge unrelated changes safely. */
export function libraryChanges(before: Library, after: Library): Operation[] {
  const next = cleanLibrary(after);
  const operations: Operation[] = [];
  const metadata = (id: string) => isRemoteMovie(id)
    ? next.movies?.find((movie) => movie.id === id) ?? getMovie(id) : undefined;
  let order = before.ranked.filter((id) => next.ranked.includes(id));
  for (const id of before.ranked) {
    if (!next.ranked.includes(id)) operations.push({ kind: "unrank", id });
  }
  for (let index = next.ranked.length - 1; index >= 0; index--) {
    const id = next.ranked[index];
    const following = next.ranked[index + 1];
    const at = order.indexOf(id);
    if (at < 0 || order[at + 1] !== following || before.reactions[id] !== next.reactions[id]) {
      operations.push({ kind: "rank", id, reaction: next.reactions[id], before: following, movie: metadata(id) });
      order = order.filter((item) => item !== id);
      const position = following ? order.indexOf(following) : order.length;
      order.splice(position < 0 ? order.length : position, 0, id);
    }
  }
  for (const id of before.watchlist) {
    if (!next.watchlist.includes(id) && !next.ranked.includes(id)) operations.push({ kind: "save", id, saved: false });
  }
  // Preserve a restored watchlist's order, including deliberate reordering.
  const remaining = before.watchlist.filter((id) => next.watchlist.includes(id));
  const appended = [...remaining, ...next.watchlist.filter((id) => !remaining.includes(id))];
  const reorder = appended.join("\0") !== next.watchlist.join("\0");
  if (reorder) for (const id of remaining) operations.push({ kind: "save", id, saved: false });
  for (const id of next.watchlist) {
    if (reorder || !before.watchlist.includes(id)) operations.push({ kind: "save", id, saved: true, movie: metadata(id) });
  }
  for (const id of new Set([...Object.keys(before.notes), ...Object.keys(next.notes)])) {
    if ((before.notes[id] ?? "") !== (next.notes[id] ?? "")) {
      operations.push({ kind: "note", id, text: next.notes[id] ?? "", movie: metadata(id) });
    }
  }
  for (const id of new Set([...Object.keys(before.watchedOn ?? {}), ...Object.keys(next.watchedOn ?? {})])) {
    if ((before.watchedOn?.[id] ?? null) !== (next.watchedOn?.[id] ?? null) && next.ranked.includes(id)) {
      operations.push({ kind: "watchedOn", id, source: next.watchedOn?.[id] ?? null });
    }
  }
  if ((before.services ?? []).join("\0") !== (next.services ?? []).join("\0")) {
    operations.push({ kind: "services", services: next.services ?? [] });
  }
  return operations.length > 100 ? [{ kind: "replace", library: next }] : operations;
}

/** Overlay edits still awaiting acknowledgement on a newly received snapshot. */
export function applyChanges(input: Library, operations: Operation[]): Library {
  let library = structuredClone(input);
  const metadata = new Map(library.movies?.map((movie) => [movie.id, movie]));
  for (const operation of operations) {
    if (operation.kind === "replace") {
      library = structuredClone(operation.library);
      metadata.clear();
      library.movies?.forEach((movie) => metadata.set(movie.id, movie));
      continue;
    }
    if ("movie" in operation && operation.movie) metadata.set(operation.movie.id, operation.movie);
    if (operation.kind === "rank") {
      const order = library.ranked.filter((id) => id !== operation.id);
      const position = operation.before ? order.indexOf(operation.before) : order.length;
      library.ranked = insertRanking(order, operation.id, position < 0 ? order.length : position);
      if (operation.reaction) library.reactions[operation.id] = operation.reaction;
      else delete library.reactions[operation.id];
      library.watchlist = library.watchlist.filter((id) => id !== operation.id);
    } else if (operation.kind === "unrank") {
      library.ranked = library.ranked.filter((id) => id !== operation.id);
      delete library.reactions[operation.id];
      delete library.watchedOn?.[operation.id];
    } else if (operation.kind === "save") {
      library.watchlist = library.watchlist.filter((id) => id !== operation.id);
      if (operation.saved && !library.ranked.includes(operation.id)) library.watchlist.push(operation.id);
    } else if (operation.kind === "note") {
      if (operation.text) library.notes[operation.id] = operation.text;
      else delete library.notes[operation.id];
    } else if (operation.kind === "services") {
      library.services = operation.services;
    } else if (operation.kind === "watchedOn") {
      library.watchedOn ??= {};
      if (operation.source) library.watchedOn[operation.id] = operation.source;
      else delete library.watchedOn[operation.id];
    }
  }
  library.movies = [...metadata.values()];
  return hydrateLibrary(cleanLibrary(library));
}

export function blankAccount(code: string): Account {
  return { revision: 0, profile: { code }, library: emptyLibrary() };
}
