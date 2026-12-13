import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [source, model, locale, root] = process.argv.slice(2);
const displays = { "iPhone-17-Pro": [1206, 2622], "iPhone-17-Pro-Max": [1320, 2868] };
const captures = ["01-discover", "02-compare", "03-recommendation"];
const manifest = JSON.parse(readFileSync(join(source, "manifest.json"), "utf8"));
const attachments = manifest.flatMap(test => test.attachments);
const destination = join(root, locale);
mkdirSync(destination, { recursive: true });

for (const name of captures) {
  const matches = attachments.filter(item => item.suggestedHumanReadableName.startsWith("Lumi-" + locale + "-" + name));
  assert.equal(matches.length, 1, "Missing or duplicate screenshot " + name);
  const file = join(source, matches[0].exportedFileName);
  const png = readFileSync(file);
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a", "Expected a PNG screenshot");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], displays[model], "Unexpected display size");
  assert.equal(png[25], 2, "Expected opaque RGB");
  copyFileSync(file, join(destination, model + "-" + name + ".png"));
}
