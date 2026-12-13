// Query public file references for a rights review. This never publishes a file.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { join } from "node:path";

const [mode, cache] = process.argv.slice(2);
if (!["--refresh", "--offline"].includes(mode) || !cache) throw Error("Pass --refresh or --offline and a scratch directory");
await mkdir(cache, { recursive: true });
const movies = await readFile("src/lib/movies.ts", "utf8");
const ids = new Map([...movies.matchAll(/\["wd-(Q\d+)", "(.*?)"\]/g)].map(([, qid, id]) => [qid, { id }]));
if (ids.get("Q13417189")?.id !== "interstellar") throw Error("Check the starter movie aliases");
for (const name of ["world", "india"]) {
  for (const { id, title, year } of JSON.parse(await readFile("src/data/" + name + ".json", "utf8"))) {
    if (!/^wd-Q[1-9]\d{0,10}$/.test(id)) throw Error("Invalid movie identifier");
    ids.set(id.slice(3), { id, title, year, collection: name });
  }
}
const entities = [...ids.keys()];
const results = new Map();
let lastRequest = 0;
for (let i = 0; i < entities.length; i += 340) {
  const batch = entities.slice(i, i + 340);
  const query = `SELECT DISTINCT ?film ?poster WHERE {
    VALUES ?film { ${batch.map((id) => "wd:" + id).join(" ")} }
    ?film wdt:P3383 ?poster.
  }`;
  const path = join(cache, createHash("sha256").update(query).digest("hex") + ".json");
  let rows;
  try {
    rows = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (mode === "--offline" || error.code !== "ENOENT") throw error;
    const url = new URL("https://query.wikidata.org/sparql");
    url.search = new URLSearchParams({ query, format: "json" }).toString();
    await wait(Math.max(0, lastRequest + 4500 - Date.now()));
    const reply = await fetch(url, { signal: AbortSignal.timeout(30000),
      headers: { "User-Agent": "Lumi-Catalog/1.0 (https://lumi.bhanusadhu.com/support.html)" } });
    if (!reply.ok) throw Error("Wikidata status " + reply.status + ". Retry-After " + reply.headers.get("Retry-After"));
    rows = (await reply.json()).results.bindings;
    if (!Array.isArray(rows)) throw Error("Invalid Wikidata response");
    await writeFile(path, JSON.stringify(rows));
    lastRequest = Date.now();
  }
  for (const row of rows) {
    const qid = row.film?.value?.match(/^https?:\/\/www\.wikidata\.org\/entity\/(Q[1-9]\d*)$/)?.[1];
    // Wikidata can record that a poster exists without linking a file.
    if (/^https?:\/\/www\.wikidata\.org\/\.well-known\/genid\//.test(row.poster?.value)) continue;
    const raw = row.poster?.value?.match(/^https?:\/\/commons\.wikimedia\.org\/wiki\/Special:FilePath\/(.+)$/)?.[1];
    if (!raw || !batch.includes(qid)) throw Error("Unexpected poster reference");
    const file = decodeURIComponent(raw).replaceAll("_", " ");
    if (!results.has(qid)) results.set(qid, { ...ids.get(qid), files: [] });
    results.get(qid).files.push(file);
  }
  console.log(i + batch.length, "of", entities.length, "films checked,", results.size, "matches so far");
}
const candidates = [...results.values()].sort((a, b) => a.id.localeCompare(b.id, "en"));
for (const { files } of candidates) files.sort();
await writeFile(join(cache, "candidates.json"), JSON.stringify(candidates, null, 2) + "\n");
