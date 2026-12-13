import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as wait } from "node:timers/promises";

// The source and selection criteria are documented in docs/research/india.md.
const output = "src/data/india.json";
const mode = process.argv[2];
if (mode === "--check") {
  check(JSON.parse(readFileSync(output, "utf8")));
  process.exit(0);
}
if (!["--refresh", "--offline"].includes(mode) || !process.argv[3]) {
  throw new Error("Use --refresh <scratch-folder>, --offline <scratch-folder> or --check");
}
const cache = resolve(process.argv[3]);
mkdirSync(cache, { recursive: true });
let pause = 4000;
async function query(sparql) {
  const hash = createHash("sha256").update(sparql).digest("hex");
  const file = join(cache, hash + ".json");
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  if (mode === "--offline") throw new Error("Missing cached data for " + hash);
  await wait(pause);
  const start = Date.now();
  const url = new URL("https://query.wikidata.org/sparql");
  url.search = new URLSearchParams({ query: sparql, format: "json" }).toString();
  const response = await fetch(url, {
    headers: { "User-Agent": "LumiIndianCatalog/1.0 (https://lumi.bhanusadhu.com/support.html)" }, credentials: "omit",
    signal: AbortSignal.timeout(55000),
  });
  if (!response.ok) throw new Error("Wikidata returned " + response.status + ". Retry later. Retry-After " +
    (response.headers.get("Retry-After") ?? "unspecified"));
  const result = (await response.json()).results.bindings.map(row => {
    const record = Object.fromEntries(Object.entries(row).map(([key, entry]) => [
      key, entry.type === "uri" ? entry.value.split("/").at(-1) : entry.value,
    ]));
    if (row.value?.["xml:lang"]) record.locale = row.value["xml:lang"];
    if (row.label?.["xml:lang"]) record.labelLocale = row.label["xml:lang"];
    return record;
  });
  pause = Math.max(8200, Date.now() - start);
  writeFileSync(file, JSON.stringify(result));
  return result;
}

const pool = await query(`SELECT DISTINCT ?film ?sites ?language WHERE {
 ?film wdt:P495 wd:Q668; wdt:P31 wd:Q11424; wdt:P364 ?language; wikibase:sitelinks ?sites.
 FILTER(?sites >= 3)
} ORDER BY DESC(?sites) ?film LIMIT 12000`);
// Manually selected catalog records, grouped by original language.
const picks = [
  // te
  "Q60424165", "Q13897247", "Q21001674", "Q112430183", "Q86751411", "Q112083510", "Q3234794", "Q109701344", "Q65057760",
  "Q60738016", "Q113455828", "Q39048745", "Q29832413", "Q28419404", "Q26963071", "Q55639773", "Q65050780", "Q29344610",
  "Q61995937", "Q107007176", "Q108816194", "Q123169099", "Q116965297", "Q111427163", "Q106298596", "Q117842634", "Q120653125",
  "Q125453590", "Q118502010", "Q123207140", "Q130210850", "Q131548050", "Q110917109", "Q130323320", "Q136765333", "Q121031985",
  "Q1134677", "Q6781058", "Q7929598", "Q7660264", "Q7517709", "Q3630260", "Q3568217", "Q3524809", "Q3764560",
  "Q3766013", "Q5001753", "Q38805191", "Q7635909", "Q3424087", "Q6447927", "Q5515292", "Q15286542", "Q16251228",
  "Q7278904", "Q18395078", "Q16254994", "Q4802580", "Q4802586", "Q21647252", "Q56063323", "Q3986296", "Q5223903",
  "Q7916121", "Q19899083", "Q19627365", "Q3536183", "Q4751233", "Q5576183", "Q5652625", "Q3595528", "Q6750638",
  "Q13637926", "Q7532265", "Q2817329", "Q6440774", "Q6899087", "Q13008263", "Q3422446", "Q3595536", "Q3418150",
  "Q10999439",
  // hi
  "Q229633", "Q20762668", "Q113493289", "Q114620212", "Q122921105", "Q115947372", "Q122341144", "Q108392396", "Q124714626",
  "Q124254266", "Q114889877", "Q126954881", "Q124656178", "Q124325961", "Q126086642", "Q127012906", "Q135393743", "Q135230927",
  "Q125637377", "Q85762670", "Q112665700", "Q105671795", "Q65065643", "Q85785582", "Q79947747", "Q55648020", "Q48671143",
  "Q64390886", "Q62073524", "Q59725641", "Q58411760", "Q58411644", "Q44612834", "Q48734430", "Q56279881", "Q56274037",
  "Q39057768", "Q27959891", "Q28127548", "Q27957931", "Q27959486", "Q19824742", "Q23647131", "Q24807410", "Q18603021",
  "Q18703891", "Q19824662", "Q18387836", "Q16837125", "Q7117022", "Q15907466", "Q15726236", "Q15747101", "Q8051196",
  "Q13423399", "Q2962658", "Q4900468", "Q4662712", "Q2558109", "Q219396", "Q3054309", "Q2690472", "Q3067642",
  "Q3438002", "Q3021587", "Q330663", "Q2402889", "Q3565236", "Q1520721", "Q1029548", "Q1043614", "Q330468",
  "Q924135", "Q980677", "Q517398", "Q662436", "Q515416", "Q1759650", "Q106819", "Q1503700", "Q507490",
  "Q262778", "Q247854", "Q370313", "Q843949", "Q5732486", "Q1326725", "Q623336", "Q944356", "Q7426859",
  "Q905417", "Q3292215", "Q849343", "Q283481", "Q1497594", "Q603082", "Q1166556", "Q3235297", "Q1798105",
  "Q777296", "Q4296485", "Q3071387", "Q3427511", "Q586061", "Q5578243", "Q1238847", "Q454674", "Q949228",
  "Q787034", "Q485676", "Q624722", "Q848664", "Q1367294", "Q1719471", "Q1411238", "Q2066234", "Q1196288",
  "Q858681",
  // ta
  "Q102147287", "Q116536092", "Q113625011", "Q126595889", "Q123119123", "Q122921080", "Q126126903", "Q127118132", "Q125806341",
  "Q126327867", "Q125876210", "Q117810920", "Q108940413", "Q110413161", "Q108376991", "Q83490910", "Q105474747", "Q104879220",
  "Q63135778", "Q65081848", "Q60738331", "Q59725832", "Q24904692", "Q29467816", "Q21095433", "Q27963176", "Q30612603",
  "Q20900127", "Q12975794", "Q18210077", "Q16254742", "Q15720528", "Q15912574", "Q7562638", "Q7285533", "Q3473399",
  "Q654372", "Q3471920", "Q283490", "Q1861290", "Q3471929", "Q2907058", "Q763144", "Q2851751", "Q2737320",
  "Q1193810", "Q3104859", "Q3418126", "Q2829497", "Q3411599", "Q3111799", "Q3424327", "Q891821", "Q2739153",
  "Q3536743", "Q3536854", "Q6832432", "Q3534607", "Q1001777", "Q4552081", "Q1146558",
  // ml
  "Q19895421", "Q124636001", "Q15401703", "Q102036246", "Q60737728", "Q43639467", "Q125372922", "Q121842080", "Q124467044",
  "Q125422662", "Q114585733", "Q131315558", "Q134972728", "Q115878911", "Q109975355", "Q109300018", "Q85922245", "Q95432716",
  "Q106363196", "Q104884250", "Q85744478", "Q55621418", "Q60738253", "Q28952116", "Q28127585", "Q23681158", "Q21034397",
  "Q7902166", "Q4631308", "Q7832440", "Q4904962", "Q7710602", "Q5620328", "Q7572787", "Q3530081", "Q4901186",
  "Q6408256", "Q13111257", "Q7105147", "Q5102231", "Q6957926", "Q7796009", "Q4751457", "Q8050230", "Q2614341",
  "Q7654086", "Q3595616",
  // kn
  "Q21646605", "Q67200663", "Q114322727", "Q104877116", "Q113614040", "Q109237296", "Q63364174", "Q25217692", "Q19895762",
  "Q15126572", "Q6935994", "Q7089327", "Q16246989", "Q7410347",
  // bn
  "Q622380", "Q622382", "Q622376", "Q639597", "Q177438", "Q1199763", "Q22260787", "Q717365", "Q1637583",
  "Q4848679", "Q112054511", "Q120805174",
  // mr
  "Q23647145", "Q15716241", "Q19891224", "Q3595079", "Q21646776", "Q115669537", "Q7505812", "Q5657943", "Q2985396",
  // pa
  "Q6164693", "Q126689062", "Q17078935", "Q20751310", "Q64768664", "Q56290414",
  // gu
  "Q107259079", "Q17486221", "Q116257433",
  // or
  "Q115551490", "Q27590875",
  // as
  "Q47040481", "Q56281788", "Q66116860", "Q58192286",
  // Additional Indian short films
  "Q115818885", "Q125543965",
];

// Sitelinks help surface widely documented films. Give each language a
// separate allocation so one large industry cannot fill every slot.
const slots = {
  Q8097: 680, Q1568: 950, Q5885: 500, Q36236: 420, Q33673: 300, Q9610: 205,
  Q1571: 115, Q58635: 96, Q29401: 60, Q33810: 50, Q5137: 30, Q33868: 15,
  Q33410: 10, Q34271: 8, Q34239: 8,
};
const selected = new Set(picks);
for (const { language, film } of pool) {
  if (slots[language] > 0) {
    slots[language]--;
    selected.add(film);
  }
}

const facts = new Map();
const ids = [...selected];
for (let i = 0; i < ids.length; i += 220) {
  const batch = ids.slice(i, i + 220);
  if (!batch.every(id => /^Q[1-9][0-9]{0,10}$/.test(id))) throw new Error("Invalid item ID");
  const rows = await query(`SELECT ?film ?prop ?value ?label ?unit WHERE {
    VALUES ?film { ${batch.map(id => "wd:" + id).join(" ")} }
    { VALUES ?prop { wdt:P57 }
      ?film ?prop ?value.
      OPTIONAL { ?value rdfs:label ?label. FILTER(LANG(?label) IN ("en","mul")) } }
    UNION { VALUES ?prop { wdt:P31 wdt:P495 wdt:P1476 wdt:P577 wdt:P136 wdt:P364 }
      ?film ?prop ?value. }
    UNION { ?film rdfs:label ?value.
      FILTER(LANG(?value) IN ("en","mul","te","hi","ta","ml","kn","bn","mr","pa","or","as","gu","ur","bho","ne","mni","tcy"))
      BIND("title" AS ?prop) }
    UNION { ?film schema:description ?value. FILTER(LANG(?value)="en") BIND("summary" AS ?prop) }
    UNION { ?film p:P2047 ?st. ?st a wikibase:BestRank; psv:P2047 ?d.
      ?d wikibase:quantityAmount ?value; wikibase:quantityUnit ?unit. BIND("runtime" AS ?prop) }
  } LIMIT 18000`);
  if (!rows.length || rows.length >= 18000) throw new Error("Incomplete film details");
  for (const { film, ...row } of rows) {
    if (!facts.has(film)) facts.set(film, []);
    facts.get(film).push(row);
  }
  console.log(facts.size + " of " + ids.length + " film records checked");
}

const languages = {
  Q8097: "te", Q1568: "hi", Q5885: "ta", Q36236: "ml", Q33673: "kn", Q9610: "bn",
  Q1571: "mr", Q58635: "pa", Q29401: "as", Q33810: "or", Q5137: "gu", Q1617: "ur",
  Q1860: "en", Q34271: "bo", Q11059: "sa",
  Q33868: "mni", Q33410: "bgc", Q34239: "kok", Q33823: "ne", Q33552: "ks", Q33268: "bho",
};
const categories = {
  Action: ["Q188473", "Q3990883", "Q20656232", "Q2678111"],
  Adventure: ["Q319221"],
  Animation: ["Q202866", "Q20650540", "Q29168811"],
  Comedy: ["Q157443", "Q859369", "Q118612349", "Q5778924", "Q2678111", "Q860626", "Q224700"],
  Drama: ["Q130232", "Q859369", "Q113485322", "Q63214877", "Q1919632", "Q116514801", "Q542475"],
  Fantasy: ["Q157394"], Music: ["Q842256"],
  Romance: ["Q1054574", "Q118612349", "Q860626"], "Sci-Fi": ["Q471839", "Q20656232"],
  Thriller: ["Q2484376", "Q19367312", "Q109733304", "Q3990883", "Q109733333", "Q182015"],
};

// Common alternate spellings, dubbed release titles and search abbreviations.
// Keep every version of a single production under one canonical Wikidata ID.
const spellings = {
  Q60424165: ["R R R", "Rise Roar Revolt", "రౌద్రం రణం రుధిరం", "ఆర్ఆర్ఆర్"],
  Q13897247: ["Baahubali 1", "Bahubali", "Bahubali 1", "బాహుబలి", "பாகுபலி"],
  Q21001674: ["Baahubali 2", "Bahubali 2", "బాహుబలి 2", "பாகுபலி 2"],
  Q112430183: ["Kalki", "Project K", "కల్కి 2898 ఏడీ"],
  Q86751411: ["Pushpa 1", "పుష్ప"],
  Q112083510: ["Pushpa 2", "పుష్ప 2"],
  Q3234794: ["Makkhi", "Naan Ee", "ఈగ", "நான் ஈ"],
  Q109701344: ["Guntur Karam", "గుంటూరు కారం"],
  Q65057760: ["AVPL", "Ala Vaikunthapuramulo", "Ala Vaikunthapurramloo", "అల వైకుంఠపురములో"],
  Q229633: ["Three Idiots", "थ्री इडियट्स"],
  Q20762668: ["दंगल", "దంగల్"], Q113493289: ["जवान"], Q114620212: ["Pathan", "पठान"],
  Q849343: ["DDLJ"], Q1043614: ["Like Stars on Earth"],
  Q102147287: ["விக்ரம்"], Q116536092: ["லியோ"],
  Q19895421: ["പ്രേമം"], Q124636001: ["മഞ്ഞുമ്മൽ ബോയ്സ്"],
  Q21646605: ["KGF", "KGF 1", "KGF Chapter 1", "ಕೆಜಿಎಫ್"],
  Q67200663: ["KGF 2", "KGF Chapter 2", "ಕೆಜಿಎಫ್ 2"],
  Q114322727: ["ಕಾಂತಾರ"], Q622380: ["পথের পাঁচালী"], Q23647145: ["सैराट"],
  Q125543965: ["Eina Khankhiba Natte"],
};
const unique = values => [...new Set(values)];
const plain = value => value.normalize().replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/gu, "")
  .replace(/\s+/g, " ").trim();

// Selected cuts, original languages, and broad genre tags for featured films.
// See the individual source notes for details absent from Wikidata.
const edits = {
  Q60424165: { runtime: 187, genres: ["Action", "Drama"] },
  Q13897247: { languages: ["te", "ta"], runtime: 159, genres: ["Action", "Drama", "Fantasy"] },
  Q21001674: { languages: ["te", "ta"] },
  Q112430183: { languages: ["te", "hi"], genres: ["Sci-Fi", "Action", "Fantasy"] },
  Q86751411: { runtime: 178, genres: ["Action", "Drama", "Thriller"] },
  Q112083510: { runtime: 198, genres: ["Action", "Drama", "Thriller"] },
  Q3234794: { languages: ["te", "ta"], genres: ["Action", "Fantasy", "Comedy"] },
  Q109701344: { runtime: 159 },
  Q65057760: { title: "Ala Vaikunthapurramuloo", languages: ["te"], genres: ["Action", "Comedy", "Drama"] },
  Q118502010: { languages: ["te"] },
  Q3418150: { languages: ["te", "ta"] }, Q10999439: { languages: ["te", "ta"] },
  Q19899083: { languages: ["te", "ta"] },
  Q20762668: { languages: ["hi", "bgc"] },
  Q849343: { runtime: 190 },
  Q114322727: { genres: ["Action", "Drama", "Fantasy"] },
  Q125422662: { languages: ["ml", "hi", "mr"] },
  Q19891224: { languages: ["mr", "hi", "gu", "en"] },
  Q27590875: { languages: ["or"], runtime: 85 },
  Q2985396: { languages: ["mr"] },
  Q115818885: { languages: ["hi"], director: "Shubham Singh", genres: ["Drama"], runtime: 26 },
  Q125543965: { year: 2015, runtime: 14 },
};

function toFilm(key, rows) {
  const edit = edits[key] ?? {};
  const values = prop => rows.filter(row => row.prop === prop).map(row => row.value);
  const types = values("P31");
  if (!types.some(type => ["Q11424", "Q24869", "Q202866", "Q20650540", "Q29168811"].includes(type))) return;
  if (!values("P495").includes("Q668") && !["Q2985396", "Q115818885", "Q125543965"].includes(key)) return;
  const labels = rows.filter(row => row.prop === "title" || row.prop === "P1476");
  const title = plain(labels.find(row => row.prop === "title" && row.locale === "en")?.value
    ?? labels.find(row => row.locale === "mul")?.value ?? labels.find(row => row.locale === "en")?.value ?? "");
  const langs = edit.languages ?? unique(values("P364").map(id => languages[id]).filter(Boolean)).sort();
  const dates = values("P577").map(date => Number(date.slice(0,4))).filter(year => year >= 1910);
  const year = edit.year || (dates.length ? Math.min(...dates) : Number(values("summary")[0]?.match(/^(19\d\d|20\d\d)\b/)?.[1]));
  if (!title || title.length > 180 || !langs.length || !year || year > 2026) return;
  const directorLabels = new Map();
  for (const row of rows.filter(row => row.prop === "P57" && row.label)) {
    if (!directorLabels.has(row.value) || row.labelLocale === "en") directorLabels.set(row.value, plain(row.label));
  }
  const director = unique([...directorLabels.values()]).sort().join(" & ");
  const genres = Object.entries(categories).filter(([, ids]) => [...types, ...values("P136")].some(id => ids.includes(id)))
    .map(([category]) => category);
  const lengths = rows.filter(row => row.prop === "runtime")
    .map(row => Math.round(Number(row.value) * ({ Q7727: 1, Q11574: 1/60, Q25235: 60 }[row.unit] ?? 0)))
    .filter(minutes => minutes >= 35 && minutes <= 235);
  const runtime = lengths.length ? Math.min(...lengths) : 0;
  const names = labels.filter(row => langs.includes(row.locale) || ["en","mul"].includes(row.locale))
    .map(row => row.value);
  const aliases = unique([...names, ...(spellings[key] ?? [])].map(plain))
    .filter(value => value && value.toLowerCase() !== (edit.title ?? title).toLowerCase() && value.length <= 180).sort();
  return { id: "wd-" + key, title, year, runtime, director, genres, languages: langs, aliases, ...edit };
}

// Give the first screen a mix of original languages before the long tail.
function sequence(items) {
  const leads = [
    "Q60424165", "Q229633", "Q13897247", "Q102147287", "Q19895421", "Q67200663", "Q20762668",
    "Q86751411", "Q622380", "Q23647145", "Q6164693", "Q124636001", "Q112430183", "Q116536092",
    "Q114322727", "Q113493289", "Q3234794", "Q107259079", "Q21001674", "Q114620212",
    "Q109701344", "Q21646605", "Q112083510", "Q65057760", "Q27590875", "Q2985396",
  ];
  const weights = { te: 7, hi: 8, ta: 5, ml: 4, kn: 3, bn: 2 };
  const offset = new Map();
  const ordered = items.map(film => {
    const index = leads.indexOf(film.id.slice(3));
    if (index !== -1) return { film, position: index - leads.length };
    const language = film.languages[0];
    const count = (offset.get(language) ?? 0) + 1;
    offset.set(language, count);
    return { film, position: count / (weights[language] ?? 1) };
  });
  return ordered.sort((a, b) => a.position - b.position).map(row => row.film);
}

const films = sequence(ids.map(id => toFilm(id, facts.get(id) ?? [])).filter(Boolean));
check(films);
writeFileSync(output, "[\n" + films.map(film => "  " + JSON.stringify(film)).join(",\n") + "\n]\n");

function check(items) {
  if (!Array.isArray(items) || items.length < 500) throw new Error("Insufficient film coverage");
  const byId = new Map(items.map(item => [item.id, item]));
  if (byId.size !== items.length) throw new Error("Duplicate IDs");
  for (const id of ["Q60424165","Q13897247","Q21001674","Q112430183","Q86751411","Q112083510",
    "Q3234794","Q109701344","Q65057760","Q229633","Q20762668","Q113493289","Q114620212",
    "Q102147287","Q116536092","Q19895421","Q124636001","Q21646605","Q67200663","Q114322727","Q27590875","Q2985396","Q115818885","Q125543965"]) {
    if (!byId.has("wd-" + id)) throw new Error("Missing featured title " + id);
  }
  for (const item of items) {
    if (!/^wd-Q[1-9]\d{0,10}$/.test(item.id) || !item.title || !Number.isInteger(item.year) ||
      item.year < 1910 || item.year > 2026 || !Number.isInteger(item.runtime) || item.runtime < 0 ||
      item.runtime > 360 || typeof item.director !== "string" || !item.languages.length ||
      !item.languages.every(lang => /^[a-z]{2,3}$/.test(lang)) || !Array.isArray(item.aliases) ||
      !item.genres.every(genre => ["Action","Adventure","Animation","Comedy","Drama","Fantasy","Music",
        "Romance","Sci-Fi","Thriller"].includes(genre))) throw new Error("Invalid record " + item.id);
  }
  console.log(items.length + " unique films checked");
}
