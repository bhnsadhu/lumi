// Only collect public movie identifiers from Wikidata. No artwork or
// credentials are downloaded. Resume interrupted work with the same cache.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";
import { join } from "node:path";

const [mode, cache] = process.argv.slice(2);
if (!["--refresh", "--offline", "--partial"].includes(mode) || !cache) throw Error("Pass --refresh, --partial or --offline and a cache directory");
await mkdir(cache, { recursive: true });
const ids = new Map([...(await readFile("src/lib/movies.ts", "utf8")).matchAll(/\["wd-(Q\d+)", "(.*?)"\]/g)]
  .map(([, entity, slug]) => [entity, slug]));
for (const name of ["india", "world"]) {
  for (const { id } of JSON.parse(await readFile("src/data/" + name + ".json", "utf8"))) {
    if (!/^wd-Q[1-9]\d{0,10}$/.test(id)) throw new Error("Invalid movie identifier");
    ids.set(id.slice(3), id);
  }
}

const entities = [...ids.keys()];
const galleries = {};
for (let i = 0; i < entities.length; i += 350) {
  const batch = entities.slice(i, i + 350);
  const query = `SELECT DISTINCT ?film ?gallery WHERE {
    VALUES ?film { ${batch.map((id) => "wd:" + id).join(" ")} }
    ?film wdt:P4947 ?gallery.
  }`;
  const path = join(cache, createHash("sha256").update(query).digest("hex") + ".json");
  let rows;
  try {
    rows = JSON.parse(await readFile(path, "utf8"));
  } catch (error) {
    if (mode === "--partial" && error.code === "ENOENT") continue;
    if (mode === "--offline" || error.code !== "ENOENT") throw error;
    const url = new URL("https://query.wikidata.org/sparql");
    url.search = new URLSearchParams({ query, format: "json" }).toString();
    const reply = await fetch(url, { signal: AbortSignal.timeout(30000),
      headers: { "User-Agent": "Lumi-Catalog/1.0 (https://lumi.bhanusadhu.com/support.html)" } });
    if (!reply.ok) throw Error("Wikidata status " + reply.status + ". Retry-After " + reply.headers.get("Retry-After"));
    rows = (await reply.json()).results.bindings;
    if (!Array.isArray(rows)) throw Error("Invalid Wikidata result");
    await writeFile(path, JSON.stringify(rows));
    console.log(i + batch.length, "of", entities.length);
    if (i + batch.length < entities.length) await wait(4500);
  }
  const matches = new Map();
  for (const row of rows) {
    const film = row.film?.value?.split("/").pop();
    const gallery = row.gallery?.value;
    if (!batch.includes(film) || !/^[1-9]\d{0,8}$/.test(gallery)) continue;
    matches.set(film, matches.has(film) ? null : Number(gallery));
  }
  for (const film of batch) if (matches.get(film)) galleries[ids.get(film)] = matches.get(film);
}
console.log(Object.keys(galleries).length, "gallery IDs");
if (galleries.interstellar !== 157336 || galleries["wd-Q60424165"] !== 579974) throw Error("Check known films");
await writeFile("src/data/galleries.json", JSON.stringify(galleries, null, 2) + "\n");
