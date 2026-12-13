/**
 * Rebuild Lumi's offline world selection from CC0 Wikidata statements.
 * Run from the repository root with Node 24. See docs/research/world.md.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

const out = "src/data/world.json";
const featured = [
  "Q850159", "Q374172", "Q42947871", "Q115925811", "Q50413514", "Q5185168", "Q260635",
  "Q113444051", "Q57975276", "Q105102376", "Q7691317", "Q282456", "Q925587", "Q62770443", "Q4943167",
];
const userAgent = "Lumi-Catalog/1.0 (https://lumi.bhanusadhu.com/support.html)";
const mode = process.argv[2];
if (!["--refresh", "--offline", "--check"].includes(mode) || (mode !== "--check" && !process.argv[3])) {
  throw new Error("Use --refresh <scratch-folder>, --offline <scratch-folder> or --check");
}
const cache = resolve(process.argv[3] || ".");
let nextRequest = 0;
async function queryRows(query, project) {
  const name = resolve(cache, createHash("sha256").update(query).digest("hex") + ".json");
  try {
    return JSON.parse(await readFile(name, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT" || mode === "--offline") throw error;
  }
  // One request at a time. Stop on the first error, including rate limits.
  if (nextRequest > Date.now()) await wait(nextRequest - Date.now());
  const url = new URL("https://query.wikidata.org/sparql");
  url.search = new URLSearchParams({ query, format: "json" }).toString();
  const start = Date.now();
  const response = await fetch(url, {
    signal: AbortSignal.timeout(65_000), headers: { "User-Agent": userAgent }, credentials: "omit",
  });
  if (!response.ok) {
    const retry = response.headers.get("retry-after");
    throw new Error("Wikidata HTTP " + response.status + (retry ? " — retry after " + retry : ""));
  }
  const body = await response.json();
  const rows = body.results.bindings.map(project);
  if (!rows.length) throw new Error("No Wikidata results");
  nextRequest = Date.now() + Math.max(9500, 2 * (Date.now() - start));
  await writeFile(name, JSON.stringify(rows));
  return rows;
}

const poolQuery = `SELECT DISTINCT ?film ?sites ?language WHERE {
 ?film wikibase:sitelinks ?sites. hint:Prior hint:rangeSafe true. FILTER(?sites >= 15)
 ?film wdt:P31 wd:Q11424; wdt:P364 ?language.
 FILTER(?language != wd:Q1860 || ?sites >= 33)
 FILTER NOT EXISTS { ?film wdt:P495 wd:Q668 }
} ORDER BY DESC(?sites) ?film LIMIT 26000`;
const entity = (term) => term.value.split("/").at(-1);
const text = (value) => value.value.replace(/^https?:\/\/www.wikidata.org\/entity\//, "");
const ids = (items) => items.map((id) => {
  if (!/^Q[1-9]\d{0,10}$/.test(id)) throw new Error("Invalid Wikidata ID");
  return "wd:" + id;
}).join(" ");

async function collect() {
  await mkdir(cache, { recursive: true });
  const pool = await queryRows(poolQuery, ({ film, sites, language }) => [entity(film), Number(sites.value), entity(language)]);
  // A language-specific second pass includes films outside the globally
  // most-linked group. Counts are discovery limits, not audience rankings.
  const picks = new Set(pool.filter((row) => row[1] >= 38).map((row) => row[0]));
  const targets = {
    Q1860: 0, Q150: 130, Q7737: 110, Q188: 95, Q652: 65, Q1321: 115, Q5287: 160,
    Q9176: 55, Q9027: 55, Q13955: 65, Q9186: 82, Q809: 30, Q9192: 30,
    Q9035: 30, Q9168: 35, Q9288: 40,
  };
  for (const [lang, candidates] of Object.entries(Object.groupBy(pool, (row) => row[2]))) {
    const count = targets[lang] ?? (candidates.length >= 8 ? 18 : 3);
    for (const [id] of candidates.slice(0, count)) picks.add(id);
  }
  const candidates = [...picks];
  const english = new Set(pool.filter((row) => row[2] === "Q1860").map((row) => row[0]));
  const languages = candidates.filter((id) => !english.has(id));
  const selected = [...new Set([...candidates.slice(0, 360), ...featured, ...languages, ...candidates])].slice(0, 3500);
  const rows = [];
  for (let i = 0; i < selected.length; i += 180) {
    const slice = selected.slice(i, i + 180);
    const query = `SELECT ?film ?prop ?value ?label ?unit WHERE {
 VALUES ?film { ${ids(slice)} }
 VALUES ?prop { wdt:P364 wdt:P495 wdt:P57 wdt:P136 wdt:P1476 wdt:P577 rdfs:label p:P2047 }
 ?film ?prop ?item.
 FILTER(?prop != rdfs:label || LANG(?item) IN ("en","mul","es","fr"))
 OPTIONAL { ?item rdfs:label ?label. FILTER(LANG(?label) IN ("en","mul")) }
 OPTIONAL { ?item psv:P2047 ?d; a wikibase:BestRank. ?d wikibase:quantityAmount ?minutes; wikibase:quantityUnit ?unit. }
 FILTER(?prop != p:P2047 || BOUND(?minutes))
 BIND(COALESCE(?minutes, ?item) AS ?value)
}`;
    const facts = await queryRows(query, ({ film, prop, value, label, unit }) => [
      entity(film), prop.value.endsWith("#label") ? "title" : unit ? "runtime" : entity(prop),
      text(value), value["xml:lang"] || "", label?.value || "", unit ? entity(unit) : label?.["xml:lang"] || "",
    ]);
    if (new Set(facts.map((row) => row[0])).size !== slice.length) throw new Error("Incomplete data batch");
    rows.push(...facts);
    console.log("Film data", i + slice.length, "of", selected.length);
  }
  return { selected, rows };
}

// Lumi filters are broader than Wikidata's many subgenres. Only map
// recognizable matches. A missing genre never implies Drama.
const categories = [
  ["Animation", /\b(?:animation|animated|anime)\b/],
  ["Sci-Fi", /science fiction|sci-fi|cyberpunk|space opera|dystopian|time.travel/],
  ["Action", /\baction\b|superhero|martial arts/],
  ["Adventure", /adventure|swashbuckler/],
  ["Fantasy", /fantasy|fairy tale/],
  ["Thriller", /thriller|suspense/],
  ["Romance", /romance|romantic/],
  ["Music", /musical|music film|concert film/],
  ["Comedy", /comedy|slapstick|parody|satire|satirical/],
  ["Drama", /drama|tragedy/],
];
const supported = new Set(categories.map(([name]) => name));
// Prefer the familiar theatrical cut when several Wikidata P2047 statements
// have the same rank. Only select a duration present in the source.
const editions = {
  Q41483: 161, Q184768: 202, Q184843: 116, Q186341: 144, Q179215: 116,
  Q190643: 118, Q168154: 165, Q206388: 229, Q644987: 131, Q213081: 127,
};
const curatedGenres = {
  Q24871: ["Sci-Fi", "Action", "Adventure"],
  Q25188: ["Sci-Fi", "Action", "Thriller"],
  Q104123: ["Comedy", "Drama", "Thriller"],
  Q102448: ["Adventure", "Fantasy"],
  Q150804: ["Drama"],
  Q486239: ["Thriller"],
  Q114819: ["Sci-Fi", "Adventure"],
  Q925587: ["Animation", "Fantasy"], Q62770443: ["Animation", "Fantasy"],
};
const alternateNames = {
  Q102438: ["Harry Potter and the Sorcerer's Stone"],
  Q17738: ["Star Wars", "A New Hope"],
  Q181795: ["The Empire Strikes Back"],
  Q181803: ["Return of the Jedi"],
  Q766263: ["重慶森林", "重庆森林"],
};
const languageCodes = {
  Q1860: "en", Q7976: "en", Q150: "fr", Q188: "de", Q652: "it", Q7737: "ru",
  Q5287: "ja", Q13955: "ar", Q9176: "ko", Q397: "la", Q7850: "zh", Q727694: "zh",
  Q9192: "zh", Q1321: "es", Q9288: "he", Q34271: "bo", Q33973: "scn", Q5146: "pt",
  Q9168: "fa", Q13354: "yua", Q9027: "sv", Q9237: "ms", Q9199: "vi", Q14759: "ase",
  Q9186: "yue", Q7033959: "yue", Q809: "pl", Q9035: "da", Q256: "tr", Q9056: "cs",
  Q8641: "yi", Q9067: "hu", Q9301: "sh", Q34057: "tl", Q9240: "id", Q5218: "qu",
  Q9091: "be", Q35497: "grc", Q7913: "ro", Q44679: "en", Q22282939: "zxx", Q9246: "mn",
  Q25285: "tt", Q28602: "arc", Q7026: "ca", Q9307: "gl", Q9058: "sk", Q10179: "zu",
  Q6654: "hr", Q33655: "pcm", Q24841726: "zh", Q262828: "zh", Q34290: "wuu", Q36778: "nan",
};
const clean = (value) => value?.normalize("NFC").replace(/[\u0000-\u001f\u007f-\u009f\u200b\u202a-\u202e\u2066-\u2069]/gu, "").replace(/\s+/gu, " ").trim();
const key = (value) => value.normalize("NFKD").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const unique = (items) => [...new Set(items.filter(Boolean))];
const tag = (lang) => lang.toLowerCase().split("-")[0];
const label = (rows) => clean((rows.find((row) => row[5] === "en") || rows.find((row) => row[5] === "mul"))?.[4]);
const titleIn = (rows, lang) => clean(rows.find((row) => row[3] === lang)?.[2]);
const validId = /^wd-Q[1-9]\d{0,10}$/;
const now = new Date().getUTCFullYear();
const starterIds = new Set([...(await readFile("src/lib/movies.ts", "utf8")).matchAll(/\["(wd-Q\d+)",\s*"/g)].map((match) => match[1]));
if (starterIds.size < 20) throw new Error("Check the current starter ID aliases before an import.");

function filmRecord(id, rows) {
  // The distributor supplies these fields on the catalog page linked in the
  // source notes. Wikidata currently has an incomplete record for this title.
  if (id === "Q115925811") return {
    id: "wd-" + id, title: "Theaters of War", year: 2022, runtime: 87, director: "Roger Stahl",
    genres: [], languages: ["en"], aliases: [],
  };
  if (id === "Q105102376") return {
    id: "wd-" + id, title: "Help", year: 2021, runtime: 95, director: "Blake Ridder",
    genres: ["Thriller"], languages: ["en"], aliases: [],
  };
  const { P495: countries = [], P57: directors = [], P136: genres = [], P577: dates = [],
    P364: languages = [], P1476: originals = [], title: titles = [], runtime: durations = [] } =
    Object.groupBy(rows, (row) => row[1]);
  if (starterIds.has("wd-" + id) || countries.some((row) => ["Q668", "Q129286"].includes(row[2]))) return;
  const title = titleIn(titles, "en") || titleIn(titles, "mul") || clean(originals[0]?.[2]);
  const years = dates.filter((row) => Date.parse(row[2]) <= Date.now())
    .map((row) => Number(row[2].slice(0, 4))).filter((year) => year >= 1890 && year <= now);
  const year = Math.min(...years);
  const director = unique(Object.values(Object.groupBy(directors, (row) => row[2])).map(label)).sort().join(" & ");
  if (!title || !key(title) || !Number.isFinite(year) || !director || director.length > 160) return;
  const minutes = durations.map((row) => {
    const multiplier = { Q7727: 1, Q11574: 1 / 60, Q25235: 60 }[row[5]];
    return Math.round(Number(row[2]) * multiplier);
  }).filter((value) => value > 0 && value <= 600);
  const runtime = minutes.includes(editions[id]) ? editions[id] : minutes.length ? Math.min(...minutes) : 0;
  if (runtime && runtime < 40 && !featured.includes(id)) return;
  const spoken = unique(languages.map((row) => languageCodes[row[2]]));
  const native = unique(originals.map((row) => tag(row[3])).filter((lang) => /^[a-z]{2}$/.test(lang) || spoken.includes(lang)));
  const main = native.filter((lang) => spoken.includes(lang));
  const codes = (main.length ? main : spoken.length ? spoken : native).sort();
  if (!codes.length) return;
  const names = genres.map((row) => row[4].toLowerCase());
  if (names.some((name) => /pornograph/.test(name))) return;
  const matches = curatedGenres[id] ?? categories.filter(([, pattern]) => names.some((name) => pattern.test(name))).map(([name]) => name);
  const seen = new Set([key(title)]);
  const aliases = [];
  for (const name of [...originals.map((row) => clean(row[2])).sort(),
    ...(alternateNames[id] || []), titleIn(titles, "es"), titleIn(titles, "fr")]) {
    if (!name || !key(name) || seen.has(key(name))) continue;
    aliases.push(name);
    seen.add(key(name));
  }
  return { id: "wd-" + id, title, year, runtime, director, genres: matches, languages: codes, aliases };
}

function check(records) {
  const seen = new Set(), titles = new Set();
  for (const movie of records) {
    const { id, title, year, runtime, director, genres, languages, aliases } = movie;
    const signature = key(title) + ":" + year;
    if (!validId.test(id) || starterIds.has(id) || seen.has(id) || titles.has(signature) ||
      !Number.isInteger(year) || year < 1890 || year > now || !Number.isInteger(runtime) || runtime < 0 || runtime > 600 ||
      !title || !director || !languages.length || languages.some((lang) => !/^[a-z]{2,3}$/.test(lang)) ||
      genres.some((genre) => !supported.has(genre)) ||
      [title, director, ...aliases].some((value) => !value || value.length > 500 || clean(value) !== value || /^Q\d+$/.test(value))) {
      throw new Error("Check film " + id + " (" + title + ")");
    }
    seen.add(id);
    titles.add(signature);
  }
  console.log(records.length, "unique films", new Set(records.flatMap((movie) => movie.languages)).size, "language codes");
}
if (mode === "--check") {
  check(JSON.parse(await readFile(out, "utf8")));
} else {
  const { selected, rows } = await collect();
  const grouped = Object.groupBy(rows, (row) => row[0]);
  const catalog = selected.map((id) => filmRecord(id, grouped[id])).filter(Boolean);
  check(catalog);
  await writeFile(out, "[\n" + catalog.map((movie) => "  " + JSON.stringify(movie)).join(",\n") + "\n]\n");
}
