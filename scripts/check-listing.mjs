import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../fastlane/", import.meta.url));
const locales = ["en-US", "es-ES", "fr-FR"];
const urls = {
  support_url: "https://lumi.bhanusadhu.com/support.html",
  privacy_url: "https://lumi.bhanusadhu.com/privacy.html",
  marketing_url: "https://lumi.bhanusadhu.com/",
};
const hidden = (name) => name.startsWith(".");
for (const locale of locales) {
  const metadata = join(root, "metadata", locale);
  const field = (name) => {
    const value = readFileSync(join(metadata, name + ".txt"), "utf8").trim();
    assert(value, locale + " missing " + name);
    return value;
  };
  const count = (name) => Array.from(field(name)).length;
  assert(count("name") >= 2 && count("name") <= 30, locale + " name length");
  assert(count("subtitle") <= 30, locale + " subtitle length");
  assert(count("description") <= 4000, locale + " description length");
  const keywords = field("keywords");
  assert(Buffer.byteLength(keywords, "utf8") <= 100, locale + " keyword byte limit");
  assert(keywords.split(",").every((word) => Array.from(word.trim()).length > 2), locale + " short keyword");
  for (const [name, url] of Object.entries(urls)) assert.equal(field(name), url, locale + " " + name);
  assert(!readdirSync(metadata).includes("release_notes.txt"), "Version 1.0 has no What's New field");

  const screens = join(root, "screenshots", locale);
  const expected = new Set();
  for (const [model, width, height] of [["iPhone-17-Pro", 1206, 2622], ["iPhone-17-Pro-Max", 1320, 2868]]) {
    for (const shot of ["01-discover", "02-compare", "03-recommendation"]) {
      const name = model + "-" + shot + ".png";
      expected.add(name);
      const png = readFileSync(join(screens, name));
      assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a", name);
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], [width, height, 2], locale + " " + name);
    }
  }
  assert.deepEqual(new Set(readdirSync(screens).filter((name) => !hidden(name))), expected, locale + " unexpected screenshot");
  console.log(locale + " listing and both sets of iPhone screenshots passed.");
}
