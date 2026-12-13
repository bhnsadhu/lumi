// Read-only check of the local Fastlane export. Never print signing metadata.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

const root = fileURLToPath(new URL("../", import.meta.url));
const ipa = join(root, "ios/build/Lumi.ipa");
const dist = join(root, "dist");
const identifier = "com.bhanusadhu.lumi";
let stage = "macOS environment";
let scratch;

function check(ok) {
  if (!ok) throw new Error();
}

function run(tool, args, input) {
  return execFileSync("/usr/bin/" + tool, args, { input, stdio: "pipe", timeout: 60_000 });
}

function plist(data) {
  return JSON.parse(run("plutil", ["-convert", "json", "-o", "-", "--", "-"], data));
}

function files(directory) {
  const result = new Map();
  for (const entry of readdirSync(directory, { recursive: true, withFileTypes: true })) {
    check(entry.isDirectory() || entry.isFile());
    const path = join(entry.parentPath, entry.name);
    const name = relative(directory, path);
    check(!/(^|\/)(posters?|backdrops?)(\/|$)|\.webp$/i.test(name));
    if (entry.isFile()) result.set(name, path);
  }
  return result;
}

function cleanup() {
  if (!scratch) return;
  try {
    rmSync(scratch, { recursive: true, force: true, maxRetries: 3 });
    scratch = undefined;
  } catch {
    console.error("Could not remove the temporary IPA inspection directory.");
    process.exitCode = 1;
  }
}

process.once("exit", cleanup);
for (const signal of ["SIGINT", "SIGHUP", "SIGTERM"]) {
  process.once(signal, () => process.exit(1));
}

try {
  check(process.platform === "darwin");
  stage = "extracting ios/build/Lumi.ipa";
  scratch = mkdtempSync(join(tmpdir(), "lumi-verify-ipa-"));
  run("bsdtar", ["-xf", ipa, "-C", scratch, "--no-same-owner", "--no-same-permissions"]);
  const payload = join(scratch, "Payload");
  const apps = readdirSync(payload, { withFileTypes: true }).filter((item) => item.name.endsWith(".app"));
  check(apps.length === 1 && apps[0].isDirectory());
  const app = join(payload, apps[0].name);

  stage = "strict Apple code signature and signed identifier";
  run("codesign", ["--verify", "--deep", "--strict", '-R=anchor apple generic and identifier "' + identifier + '"', app]);

  stage = "Lumi bundle identifier and iPhone-only device family";
  const info = plist(readFileSync(join(app, "Info.plist")));
  check(info.CFBundleIdentifier === identifier);
  check(isDeepStrictEqual(info.UIDeviceFamily, [1]));
  check(isDeepStrictEqual(info.CFBundleSupportedPlatforms, ["iPhoneOS"]));

  stage = "distribution entitlements";
  const entitlements = plist(run("codesign", ["--display", "--entitlements", "-", "--xml", app]));
  check(entitlements["application-identifier"]?.endsWith("." + identifier));
  check(!Object.hasOwn(entitlements, "get-task-allow") || entitlements["get-task-allow"] === false);

  stage = "matching the signed privacy manifest to source";
  const manifest = "PrivacyInfo.xcprivacy";
  check(isDeepStrictEqual(plist(readFileSync(join(root, "ios/App/App", manifest))),
    plist(readFileSync(join(app, manifest)))));

  stage = "checking for legacy artwork or unexpected file types";
  files(app);
  const expected = files(dist);
  const bundled = files(join(app, "public"));

  stage = "matching dist to the signed web bundle byte for byte";
  check(expected.has("index.html"));
  for (const [name, path] of expected) {
    check(bundled.has(name) && readFileSync(path).equals(readFileSync(bundled.get(name))));
    bundled.delete(name);
  }
  // Capacitor adds two empty Cordova compatibility files during sync.
  for (const [name, path] of bundled) {
    check(["cordova.js", "cordova_plugins.js"].includes(name) && readFileSync(path).length === 0);
  }
  console.log("Verified Apple signature, iPhone target, entitlements, privacy manifest, artwork and " + expected.size + " matching web files.");
} catch {
  console.error("IPA verification failed during " + stage + ".");
  process.exitCode = 1;
} finally {
  cleanup();
}
