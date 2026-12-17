import galleries from "../data/galleries.json";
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

// Open the provider's gallery only on explicit request. These public film
// numbers come from Wikidata, never from a saved library or an API key.
export function galleryId(id: string) {
  if (!Object.hasOwn(galleries, id)) return undefined;
  const gallery = galleries[id as keyof typeof galleries];
  if (!Number.isSafeInteger(gallery) || gallery < 1) return undefined;
  return gallery;
}

export function posterGallery(id: string) {
  const gallery = galleryId(id);
  if (gallery) return `https://www.themoviedb.org/movie/${gallery}/images/posters`;
}
