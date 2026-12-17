import galleries from "../data/galleries.json";
import { tmdbId, wikidataId } from "./movies";
import credits from "../art/credits.json";

// The manifest and files ship together. A movie or backup cannot supply a URL.
const files = import.meta.glob<string>("../art/wd-*.{jpg,png}", { eager: true, import: "default" });
export function getArt(id: string) {
  if (!Object.hasOwn(credits, id)) return undefined;
  const src = files[`../art/${id}.jpg`] ?? files[`../art/${id}.png`];
  if (!src) return undefined;
  const credit = credits[id as keyof typeof credits];
  return { ...credit, src, resized: !("originalSize" in credit && credit.originalSize) };
}

// Six original illustrations share one texture. Each panel is 2:3.
const india = new Map([
  ["wd-Q60424165", "0% 0%"], ["wd-Q13897247", "50% 0%"], ["wd-Q229633", "100% 0%"],
  ["wd-Q67200663", "0% 100%"], ["wd-Q86751411", "50% 100%"], ["wd-Q20762668", "100% 100%"],
]);
export function illustratedCell(id: string) { return india.get(id); }

// Trust only film numbers from the bundled mapping or a fresh public
// Wikidata P4947 response. A library import cannot supply this mapping.
const bundledIds = new Map(Object.entries(galleries).map(([id, number]) => [number, id]));
const session = new Map<string, number>();

export function rememberGallery(id: string, values: unknown[]) {
  if (!wikidataId.test(id) || Object.hasOwn(galleries, id)) return;
  session.delete(id);
  const [value, ...other] = new Set(values);
  if (other.length || typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return;
  const number = Number(value);
  if (bundledIds.has(number)) return;
  if (session.size >= 1000) session.delete(session.keys().next().value!);
  session.set(id, number);
}

export function clearGalleries() { session.clear(); }

export function bundledId(number: number) { return bundledIds.get(number); }

export function galleryId(id: string) {
  if (!Object.hasOwn(galleries, id)) return session.get(id);
  const gallery = galleries[id as keyof typeof galleries];
  if (!Number.isSafeInteger(gallery) || gallery < 1) return undefined;
  return gallery;
}

// A shared link can contain a localized slug and tracking parameters. Only the
// numeric movie ID is useful to Lumi. Never load a pasted URL.
export function tmdbLinkId(text: string) {
  const match = /^https?:\/\/(?:www\.)?(?:themoviedb|tmdb)\.org\/movie\/([1-9]\d{0,9})(?=[-/?#]|$)/i.exec(text.trim());
  return match ? Number(match[1]) : undefined;
}

export function tmdbMoviePage(id: string) {
  const number = tmdbId.test(id) ? Number(id.slice(5)) : galleryId(id);
  if (number) return `https://www.themoviedb.org/movie/${number}`;
}

export function posterGallery(id: string) {
  const page = tmdbMoviePage(id);
  if (page) return page + "/images/posters";
}
