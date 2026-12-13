import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

const root = fileURLToPath(new URL("../", import.meta.url));
const { values: { check, dist } } = parseArgs({
  options: { check: { type: "boolean" }, dist: { type: "string" } },
});
const read = (file) => readFileSync(resolve(root, file), "utf8");
const json = (file) => JSON.parse(read(file));
const sha = (text) => createHash("sha256").update(text).digest("hex");
const clean = (text) => text.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trimEnd();
const locked = json("package-lock.json").packages;
assert.deepEqual(locked[""].dependencies, json("package.json").dependencies, "Update package-lock.json first");

// Keep native and font dependencies even if their JS disappears during bundling.
const packages = new Set(Object.keys(locked[""].dependencies).map((name) => "node_modules/" + name));
const firebaseHeaders = new Set();
const helpers = new Set();
const result = await build({
  root,
  logLevel: "error",
  build: { write: false, license: { fileName: "licenses.json" } },
});
const output = [result].flat().flatMap((item) => item.output);
for (const chunk of output) {
  if (chunk.type !== "chunk") continue;
  for (const [id, module] of Object.entries(chunk.modules)) {
    if (!module.renderedLength) continue;
    const helper = id.match(/^\0(vite|rolldown)\//);
    if (helper) helpers.add("node_modules/" + helper[1]);
    const file = relative(root, id.replace(/^\0/, "").split("?")[0]).split(sep).join("/");
    const key = file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)?.[0];
    if (!key) continue;
    packages.add(key);
    if (/^node_modules\/(?:@firebase\/|firebase$)/.test(key)) {
      for (const [header] of read(file).matchAll(/\/\*\*[\s\S]*?\*\//g)) {
        if (!header.includes("@license")) continue;
        assert(header.includes("Apache License, Version 2.0"), "Review Firebase notice in " + file);
        firebaseHeaders.add(header.match(/Copyright [^\n\r*]+/)?.[0].trim());
      }
    }
  }
}
assert(firebaseHeaders.size && !firebaseHeaders.has(undefined), "Missing Firebase copyright notices");

const groups = new Map();
function add(label, license, content) {
  const body = clean(content);
  assert(body.length > 300 && license, "Missing license for " + label);
  const key = license + "\n" + body;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(label);
}

// Firebase publishes the SPDX identifier and per-module headers. Use an installed
// copy of the unmodified Apache 2.0 text, checked independently of its package.
const apache = read("node_modules/@opentelemetry/api/LICENSE");
assert.equal(sha(apache), "c71d239df91726fc519c6eb72d318ec65820627232b2f796219e87dcf35d0ab4");
for (const key of [...packages, ...helpers].sort()) {
  const pkg = json(key + "/package.json");
  assert.equal(locked[key]?.version, pkg.version, "Lockfile version mismatch for " + key);
  assert(!locked[key].dev || helpers.has(key), "Unexpected dev dependency in bundle " + key);
  const name = pkg.name + "@" + pkg.version;
  const files = readdirSync(resolve(root, key)).filter((file) => /^(?:license|(?:copyright)?notice)(?:\.\w+)?$/i.test(file)).sort();
  if (pkg.name === "firebase" || pkg.name.startsWith("@firebase/")) {
    assert.equal(pkg.license, "Apache-2.0");
    assert.equal(files.length, 0, "Review new Firebase notice files");
    add(name, pkg.license, [...firebaseHeaders].sort().join("\n") + "\n\n" + apache);
    continue;
  }
  assert(files.some((file) => /^license/i.test(file)), "Missing installed license for " + name);
  const copies = files.map((file) => read(key + "/" + file));
  // Vite's second section describes its own CLI dependency bundle.
  if (pkg.name === "vite") copies[0] = copies[0].split("# Licenses of bundled dependencies")[0];
  add(name + (helpers.has(key) ? " (runtime helpers)" : ""), pkg.license, copies.join("\n"));
}

const swift = read("ios/App/CapApp-SPM/Package.swift");
for (const [, path] of swift.matchAll(/\.package\(name: "[^"]+", path: "([^"]+)"/g)) {
  const key = path === "symlinks/capacitor-ios" ? "node_modules/@capacitor/ios" : path.replace(/^\.\.\/\.\.\/\.\.\//, "");
  assert(packages.has(key), "Review local Swift license for " + path);
}
const { pins } = json("ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved");
assert.deepEqual(pins.map(({ identity, location, state }) => ({ identity, location, state })), [{
  identity: "ion-ios-filesystem",
  location: "https://github.com/ionic-team/ion-ios-filesystem.git",
  state: { version: "2.0.1", revision: "549c18ad9d9bb70d05df37cc3f6f7aa7f5d0ee52" },
}], "Review changed Swift package licenses");
// This file and the LICENSE at the resolved Swift revision have identical bytes.
const ionic = read("node_modules/@capacitor/filesystem/LICENSE");
assert.equal(sha(ionic), "de884404585ed20280150b0768082b6004d3548aaa0d6e596d6bfa0538ab331d");
add("ion-ios-filesystem@" + pins[0].state.version + " (Swift)", "MIT", ionic);

const sections = ["Lumi · Open-source licenses", "Packages with identical notices are listed together."];
for (const [content, names] of groups) {
  const [license, ...lines] = content.split("\n");
  sections.push("=".repeat(64) + "\n" + names.sort().join("\n") + "\n\n" + license + "\n\n" + lines.join("\n"));
}
const notices = sections.join("\n\n") + "\n";
// Cross-check Vite's own inventory, including asset dependencies without JS.
const inventory = JSON.parse(output.find((asset) => asset.fileName === "licenses.json").source);
assert(inventory.length, "Missing Vite production dependency graph");
for (const { name, version } of inventory) {
  const label = name + "@" + version;
  assert(notices.includes("\n" + label + "\n"), "Missing bundled package " + label);
}
if (!check) writeFileSync(resolve(root, "public/licenses.txt"), notices);

for (const dir of dist ? ["public", dist] : ["public"]) {
  assert(read(dir + "/licenses.txt") === notices, "Stale notices in " + dir + ". Run node scripts/build-licenses.mjs and rebuild.");
  assert.equal(read(dir + "/support.html").match(/href="\/licenses.html"/g)?.length, 3);
  assert(read(dir + "/licenses.html").includes("/licenses.txt"));
}
if (dist) {
  const fonts = output.filter((asset) => asset.fileName.endsWith(".woff2"));
  for (const family of ["onest", "inter"]) {
    assert(fonts.some(({ fileName }) => fileName.includes("/" + family + "-")));
  }
  for (const { fileName, source } of fonts) {
    assert.equal(sha(readFileSync(resolve(root, dist, fileName))), sha(source), "Font mismatch " + fileName);
  }
}
console.log(packages.size + " client dependencies, " + helpers.size + " helpers, " + pins.length + " Swift pin. SHA-256 " + sha(notices));
