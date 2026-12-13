// Check the bundled rights records and content hashes without a network request.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const credits = json("src/art/credits.json");
const records = json("docs/research/artwork.json");
const jpg = readdirSync("src/art").filter((n) => n.startsWith("wd-") && n.endsWith(".jpg")).sort();
assert.deepEqual(jpg, Object.keys(credits).map((id) => id + ".jpg").sort());
assert.deepEqual(records.map(({ id }) => id).sort(), Object.keys(credits).sort());
for (const { id, sourceSha256, sha256, basis, revision } of records) {
  const file = readFileSync("src/art/" + id + ".jpg");
  const entry = credits[id];
  assert.match(sourceSha256, /^[a-f0-9]{64}$/);
  assert.equal(createHash("sha256").update(file).digest("hex"), sha256, "Changed artwork for " + id);
  assert.ok(entry.credit && entry.license && basis && revision);
  assert.match(entry.source, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
  assert.match(entry.licenseURL, /^https:\/\/(commons\.wikimedia\.org|creativecommons\.org)\//);
}
console.log("Verified", records.length, "poster files and provenance records.");
