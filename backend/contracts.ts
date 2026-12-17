// Only types cross the browser/server boundary. No database or authentication imports here.
export type Reaction = "liked" | "okay" | "disliked";
export type ProviderId = "netflix" | "prime" | "disney" | "apple" | "hulu" | "max" | "paramount" | "tubi" | "mubi";
export type WatchSource = ProviderId | "cinema" | "other";
export type TmdbFilm = {
  id: number;
  title: string;
  releaseDate: string;
  runtime: number;
  director: string;
  genres: string[];
  overview: string;
  language: string;
  poster: string;
  backdrop: string;
  cast: string[];
  trailer: string;
};
export type CloudMovie = {
  id: string;
  title: string;
  year: number;
  runtime: number;
  director: string;
  genres: string[];
  poster: string;
  description: string;
  releaseDate?: string;
  source?: string;
};
export type CloudLibrary = {
  ranked: string[];
  reactions: Record<string, Reaction>;
  watchlist: string[];
  notes: Record<string, string>;
  movies?: CloudMovie[];
  services?: ProviderId[];
  watchedOn?: Record<string, WatchSource>;
  // Sample interactions never become real follows.
  likes: string[];
  following: string[];
};
export type Account = { revision: number; library: CloudLibrary; profile: { code: string } };
export type Operation =
  | { kind: "replace"; library: CloudLibrary }
  | { kind: "rank"; id: string; reaction?: Reaction; before?: string; movie?: CloudMovie }
  | { kind: "unrank"; id: string }
  | { kind: "save"; id: string; saved: boolean; movie?: CloudMovie }
  | { kind: "note"; id: string; text: string; movie?: CloudMovie }
  | { kind: "watchedOn"; id: string; source: WatchSource | null }
  | { kind: "services"; services: ProviderId[] };
export type SyncRequest = { requestId: string; baseRevision: number; operations: Operation[] };
export type Friends = {
  incoming: string[];
  outgoing: string[];
  following: string[];
  followers: string[];
  blocked: string[];
  nicknames?: Record<string, string>;
};
export type FriendAction =
  | { action: "request" | "accept" | "decline" | "unfollow" | "remove" | "block" | "unblock"; code: string }
  | { action: "nickname"; code: string; name: string };
export type FriendRanking = { code: string; ranked: string[] };
export type Report = { code: string; reason: "spam" | "abuse" | "other" };
export type Failure = {
  error: "unauthorized" | "verify_email" | "reauthenticate" | "invalid" | "conflict" | "not_found"
    | "forbidden" | "too_large" | "rate_limited" | "unavailable" | "erasure_pending";
};
