import credits from "../art/credits.json";

// The manifest and files ship together. A movie or backup cannot supply a URL.
const files = import.meta.glob<string>("../art/wd-*.jpg", { eager: true, import: "default" });
export function getArt(id: string) {
  const src = files[`../art/${id}.jpg`];
  if (!src || !Object.hasOwn(credits, id)) return undefined;
  return { ...credits[id as keyof typeof credits], src };
}

// Six original illustrations share one texture. Each panel is 2:3.
const india = new Map([
  ["wd-Q60424165", "0% 0%"], ["wd-Q13897247", "50% 0%"], ["wd-Q229633", "100% 0%"],
  ["wd-Q67200663", "0% 100%"], ["wd-Q86751411", "50% 100%"], ["wd-Q20762668", "100% 100%"],
]);
export function illustratedCell(id: string) { return india.get(id); }
