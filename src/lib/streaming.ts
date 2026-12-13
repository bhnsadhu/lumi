import { wikidataId, type Movie } from "./movies";

const services = [
  { id: "netflix", name: "Netflix", newReleasesUrl: "https://www.netflix.com/latest" },
  { id: "prime", name: "Prime Video", newReleasesUrl: "https://www.primevideo.com/collection/newandupcoming" },
  { id: "disney", name: "Disney+" },
  { id: "apple", name: "Apple TV" },
  { id: "hulu", name: "Hulu", newReleasesUrl: "https://www.hulu.com/hub/home/collections/2878" },
  { id: "max", name: "HBO Max", newReleasesUrl: "https://www.hbomax.com/collections/whats-new" },
  { id: "paramount", name: "Paramount+" },
  { id: "tubi", name: "Tubi", newReleasesUrl: "https://tubitv.com/category/recently_added" },
  { id: "mubi", name: "MUBI", newReleasesUrl: "https://mubi.com/showing" },
] as const;

export type ProviderId = (typeof services)[number]["id"];
export const providers: readonly { id: ProviderId; name: string; newReleasesUrl?: string }[] = services;

// Public title identifiers from Wikidata (December 13, 2026). A listing can
// survive the end of a license. Only the provider can confirm local access.
type TitleIds = Partial<Record<ProviderId, string>>;
const titleIds: Record<string, TitleIds> = {
  "aftersun": { mubi: "340287", apple: "umc.cmc.5y4yb2dmuaubbfamqzja4pjry" },
  "arrival": { netflix: "80117799", hulu: "6ec67b11-b282-4383-85ac-38c4731b40e4", mubi: "133187", apple: "umc.cmc.20sgkdxqbvucopzt913joa0gr" },
  "dune-part-two": { netflix: "81602836", mubi: "391664", apple: "umc.cmc.363aycnv6vy9qgekvew6fveb9" },
  "eternal-sunshine": { netflix: "60034545", mubi: "92", apple: "umc.cmc.4sao10xsyfeqf1t185lhrvo65" },
  "everything-everywhere-all-at-once": { netflix: "81569721", mubi: "216139", tubi: "100039582", apple: "umc.cmc.5cxq4yswbsp3apykshwrcb890" },
  "in-the-mood-for-love": { netflix: "60004444", mubi: "198", apple: "umc.cmc.85nrk9pyw9t3yvl95oo5440" },
  "interstellar": { netflix: "70305903", mubi: "113049", prime: "B00TU9UFTS", apple: "umc.cmc.1vrwat5k1ucm5k42q97ioqyq3" },
  "la-la-land": { mubi: "133823", apple: "umc.cmc.2ls5rdvvy1t038my1urkcjt94" },
  "little-women": { netflix: "81140933", hulu: "677b6681-1eff-4b12-9bbe-24f52f40396d", mubi: "210045", prime: "B082WLKW5S", apple: "umc.cmc.2o0marx9k5sgfl9h30cvczea9" },
  "moonlight": { netflix: "80121348", mubi: "152823", apple: "umc.cmc.p9d5zx37x34vvepbrgtjtfm4" },
  "parasite": { netflix: "81221938", hulu: "2fd691a0-f66b-467f-8635-00d7f151f3d4", mubi: "172930", apple: "umc.cmc.5j8t2blurpxgpnxeqtm15n8i1", disney: "entity-e88b4d5e-15c3-4fc7-a90b-2a791cce371e" },
  "past-lives": { mubi: "255448", apple: "umc.cmc.tzz5x8oih45dccm7djuquugl" },
  "perfect-days": { netflix: "81716892", mubi: "343977", apple: "umc.cmc.4144icbf4p6lsxokikch0zfzq" },
  "portrait-of-a-lady-on-fire": { netflix: "81031057", mubi: "224497", apple: "umc.cmc.6vs2ly3786rfgnwhiymmdu8h2" },
  "spirited-away": { netflix: "60023642", mubi: "979", prime: "B081GJPV9P", apple: "umc.cmc.20eiqqikjqp0aibugjcx9s41p" },
  "the-grand-budapest-hotel": { netflix: "70295915", hulu: "6a6e4a89-b567-47af-9943-1b5230a2d6cd", mubi: "111139", apple: "umc.cmc.1yrchfyt6pyg3g827zdo6br38", disney: "entity-6a6e4a89-b567-47af-9943-1b5230a2d6cd" },
  "the-social-network": { netflix: "70132721", mubi: "29583", apple: "umc.cmc.36jj4rzu3eh9jk7uhicvr4vhb" },
  "the-truman-show": { netflix: "11819086", mubi: "3433", apple: "umc.cmc.3thpf98o5diknnctdycef69fu" },
  "the-worst-person-in-the-world": { mubi: "235851", apple: "umc.cmc.2hnkifuob5arwcg23hx1khztd" },
  "wd-Q124714245": { mubi: "408292" },
  "wd-Q126390739": { mubi: "440403" },
  "wd-Q134236545": { netflix: "82054606", mubi: "452007" },
  "wd-Q134520822": { mubi: "451321" },
  "wd-Q135713425": { mubi: "448791" },
  "wd-Q136410908": { netflix: "81481306" },
  "wd-Q136502675": { mubi: "457426" },
  "wd-Q136650058": { mubi: "462206" },
  "wd-Q136757568": { netflix: "81486332" },
  "wd-Q137826900": { netflix: "81661161" },
  "wd-Q140324214": { netflix: "81212809", mubi: "456270" },
  "wd-Q140673920": { mubi: "480788" },
  "wd-Q141189422": { netflix: "81749470" },
  "whiplash": { netflix: "70299275", mubi: "112787", apple: "umc.cmc.5enfz8k7msxo5wz2ufah31ch4" },
};

const titlePages: Partial<Record<ProviderId, string>> = {
  netflix: "https://www.netflix.com/title/",
  prime: "https://www.primevideo.com/detail/",
  disney: "https://www.disneyplus.com/browse/",
  apple: "https://tv.apple.com/movie/",
  hulu: "https://www.hulu.com/movie/",
  tubi: "https://tubitv.com/movies/",
  mubi: "https://mubi.com/films/",
};

// Accept only the title formats understood by the fixed destinations above.
// These records live alongside the temporary catalog, never in a Movie.
const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const titleRules = [
  ["P1874", "netflix", /^[1-9]\d{7}$/],
  ["P8055", "prime", /^B[A-Z0-9]{9}$/],
  ["P13902", "disney", new RegExp("^entity-" + uuid + "$")],
  ["P9586", "apple", /^umc\.cmc\.[a-z0-9]{22,25}$/],
  ["P6466", "hulu", new RegExp("^" + uuid + "$")],
  ["P7760", "tubi", /^[1-9]\d{0,8}$/],
  ["P7299", "mubi", /^[1-9]\d{0,6}$/],
] as const satisfies readonly (readonly [string, ProviderId, RegExp])[];
export const titleProperties = Object.freeze(titleRules.map(([property]) => property));
const temporaryIds = new Map<string, TitleIds>();

export function clearTitleIds() {
  temporaryIds.clear();
}

export function rememberTitleIds(film: string, values: (property: string) => unknown[]) {
  if (typeof film !== "string" || !wikidataId.test(film)) return;
  const ids: TitleIds = {};
  for (const [property, provider, format] of titleRules) {
    const candidates = new Set(values(property));
    if (candidates.size !== 1) continue;
    const [value] = candidates;
    if (typeof value === "string" && format.test(value)) ids[provider] = value;
  }
  temporaryIds.delete(film);
  if (!Object.keys(ids).length) return;
  if (temporaryIds.size >= 1000) temporaryIds.delete(temporaryIds.keys().next().value!);
  temporaryIds.set(film, ids);
}

export function providerLink(movie: Movie, provider: ProviderId): {
  url: string;
  kind: "title" | "search" | "open";
  direct: boolean;
} {
  const id = titleIds[movie.id]?.[provider] ?? temporaryIds.get(movie.id)?.[provider];
  const prefix = titlePages[provider];
  if (id && prefix) return { url: prefix + encodeURIComponent(id), direct: true, kind: "title" };

  // Search only on a user tap. Never transmit notes, rankings or preferences.
  if (provider === "tubi" && /^\.{1,2}$/.test(movie.title)) {
    return { url: "https://tubitv.com/", direct: false, kind: "open" };
  }
  const title = encodeURIComponent(movie.title.replace(/[\uD800-\uDFFF]/gu, "\uFFFD"));
  const search = {
    netflix: "https://www.netflix.com/search?q=",
    prime: "https://www.primevideo.com/search?phrase=",
    apple: "https://tv.apple.com/search?term=",
    tubi: "https://tubitv.com/search/",
    mubi: "https://mubi.com/search?query=",
  };
  if (provider === "disney" || provider === "hulu" || provider === "max" || provider === "paramount") {
    const pages = {
      disney: "https://www.disneyplus.com/",
      hulu: "https://www.hulu.com/",
      max: "https://www.hbomax.com/",
      paramount: "https://www.paramountplus.com/search/",
    };
    return { url: pages[provider], direct: false, kind: "open" };
  }
  return { url: search[provider] + title, direct: false, kind: "search" };
}
