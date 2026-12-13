// Check the bundled rights records and content hashes without a network request.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const credits = json("src/art/credits.json");
const records = json("docs/research/artwork.json");
const films = new Map(["india", "world"].flatMap((name) => json("src/data/" + name + ".json")).map((film) => [film.id, film]));
const files = readdirSync("src/art").filter((n) => n.startsWith("wd-"));
const names = files.map((name) => {
  assert.match(name, /^wd-Q[1-9]\d*\.(jpg|png)$/);
  return [name.split(".")[0], name];
});
assert.deepEqual(names.map(([id]) => id).sort(), Object.keys(credits).sort());
const images = new Map(names);
assert.deepEqual(records.map(({ id }) => id).sort(), Object.keys(credits).sort());
for (const { id, title, year, sourceSha256, sha256, basis, revision, download, commonsOriginalSha1 } of records) {
  assert.equal(films.get(id)?.title.toLowerCase(), title.toLowerCase(), id);
  assert.equal(films.get(id)?.year, year, id);
  const name = images.get(id);
  const file = readFileSync("src/art/" + name);
  const magic = name.endsWith(".png") ? "89504e470d0a1a0a" : "ffd8ff";
  assert.equal(file.toString("hex", 0, magic.length / 2), magic, name);
  const entry = credits[id];
  assert.match(sourceSha256, /^[a-f0-9]{64}$/);
  assert.equal(createHash("sha256").update(file).digest("hex"), sha256, "Changed artwork for " + id);
  if (download) {
    assert.ok(["original", "500px"].includes(download));
    assert.match(commonsOriginalSha1, /^[a-f0-9]{40}$/);
    assert.equal(sourceSha256, sha256, "Changed Commons copy for " + id);
    if (download === "original") assert.equal(createHash("sha1").update(file).digest("hex"), commonsOriginalSha1);
  }
  assert.equal(!!entry.originalSize, download === "original");
  assert.ok(entry.credit && entry.license && basis && revision);
  assert.match(revision, /^https:\/\/commons\.wikimedia\.org\/wiki\/Special:PermanentLink\/\d+$/);
  assert.match(entry.source, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  if (entry.license === "Public domain") assert.equal(entry.licenseURL, entry.source + "#Licensing");
  else if (entry.license === "CC0") assert.equal(entry.licenseURL, "https://creativecommons.org/publicdomain/zero/1.0/");
  else {
    assert.match(entry.license, /^CC BY(-SA)? [234]\.[05]$/);
    const path = entry.license.slice(3).toLowerCase().replace(" ", "/");
    assert.equal(entry.licenseURL.replace(/\/$/, ""), "https://creativecommons.org/licenses/" + path);
  }
}
console.log("Verified", records.length, "poster files and provenance records.");
