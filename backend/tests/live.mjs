// Opt-in only. The in-process self-test has no network dependency.
import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const [mode, ...flags] = process.argv.slice(2);
const sendVerification = flags.includes("--send-verification");
const testReset = mode === "--self-test" || flags.includes("--send-reset");
if (!["--live", "--self-test"].includes(mode) || new Set(flags).size !== flags.length ||
    flags.some((flag) => mode !== "--live" || !["--send-verification", "--send-reset"].includes(flag))) {
  console.error("Choose --self-test (offline) or read docs/live-checks.md before using --live.");
  process.exit(2);
}

const website = "https://lumi.bhanusadhu.com";
const native = "capacitor://localhost";
let step = "configuration and operator consent";
const created = new Map();
const passwords = [0, 1].map(() => "T4!a" + randomBytes(24).toString("base64url"));

async function live() {
  const env = process.env;
  const api = new URL(env.VITE_LUMI_API_URL);
  const firebase = {
    apiKey: env.VITE_FIREBASE_API_KEY, appId: env.VITE_FIREBASE_APP_ID, projectId: env.VITE_FIREBASE_PROJECT_ID,
  };
  assert(process.stdin.isTTY && process.stdout.isTTY && !env.CI && !env.FIREBASE_AUTH_EMULATOR_HOST);
  assert(api.protocol === "https:" && !api.username && !api.password && !api.search && !api.hash);
  assert(firebase.apiKey && firebase.appId && firebase.projectId);
  const inputs = ["VIEWER", "PUBLISHER"].map((name) => ({
    email: env["LUMI_SMOKE_" + name + "_EMAIL"]?.trim().toLowerCase(),
  }));
  for (const { email } of inputs) {
    assert(/^[^+\s@]+\+lumi-smoke-[a-z0-9-]+@[^\s@]+\.[^\s@]+$/.test(email));
  }
  assert(inputs[0].email !== inputs[1].email);
  const { initializeApp, deleteApp } = await import("firebase/app");
  const sdk = await import("firebase/auth");
  const app = initializeApp(firebase, "lumi-smoke");
  const auth = sdk.initializeAuth(app, { persistence: sdk.inMemoryPersistence });
  // Keep terminal input out of both screen output and readline history.
  const rl = createInterface({ input: process.stdin, terminal: true, historySize: 0,
    output: new Writable({ write(_data, _encoding, done) { done(); } }) });
  const interrupt = new AbortController();
  rl.on("SIGINT", () => interrupt.abort());
  async function hidden(prompt) {
    process.stdout.write(prompt);
    try { return await rl.question("", { signal: interrupt.signal }); }
    finally { process.stdout.write("\n"); }
  }
  async function confirm(prompt, response) {
    assert(await hidden(prompt) === response);
  }
  async function login(index, uid, password = passwords[index]) {
    const { email } = inputs[index];
    await sdk.signOut(auth);
    const { user } = await sdk.signInWithEmailAndPassword(auth, email, password);
    assert(user.uid === uid && user.email?.toLowerCase() === email);
    const { token, claims } = await user.getIdTokenResult(true);
    assert(claims.aud === firebase.projectId && claims.sub === uid && claims.firebase.sign_in_provider === "password");
    return { token, verified: user.emailVerified && claims.email_verified === true };
  }
  return {
    url: api.href.replace(/\/$/, ""),
    send: (request) => fetch(request),
    consent() {
      console.log("Terminal input stays hidden at every prompt.");
      console.log(sendVerification ? "This run will send one verification email per new account." : "This run will not send verification emails.");
      if (testReset) console.log("This run will also send one password reset email to the new viewer.");
      return confirm("Confirm you own both disposable addresses. To create, report, block and delete them, type the Firebase project ID followed by @ and the API host: ",
        firebase.projectId + "@" + api.host);
    },
    async create(index) {
      interrupt.signal.throwIfAborted();
      const credential = await sdk.createUserWithEmailAndPassword(auth, inputs[index].email, passwords[index]);
      assert.equal(sdk.getAdditionalUserInfo(credential)?.isNewUser, true);
      return credential.user.uid;
    },
    async verify() {
      if (sendVerification) {
        assert(created.size === 2);
        for (const [index, uid] of created) {
          interrupt.signal.throwIfAborted();
          await login(index, uid);
          assert(auth.currentUser?.uid === uid);
          await sdk.sendEmailVerification(auth.currentUser);
        }
      }
      await confirm("Verify both disposable email addresses now. Type VERIFIED when complete or press Enter to cancel and clean up: ", "VERIFIED");
    },
    login,
    async requestReset(uid) {
      interrupt.signal.throwIfAborted();
      assert(created.get(0) === uid && auth.currentUser?.uid === uid);
      await sdk.sendPasswordResetEmail(auth, inputs[0].email);
      console.log("Open the viewer’s reset link in your browser and set a unique disposable password.");
      console.log("Never enter a link or verification code here. Press Enter to cancel.");
    },
    replacement: () => hidden("After the browser confirms success, enter only the new viewer password: "),
    async close() {
      rl.close();
      await deleteApp(app);
    },
  };
}

async function local() {
  const { PGlite } = await import("@electric-sql/pglite");
  const { createApi, allowedOrigins } = await import("../api.ts");
  const { Problem } = await import("../domain.ts");
  const db = new PGlite();
  await db.exec(await readFile(new URL("../schema.sql", import.meta.url), "utf8"));
  await db.exec("create role lumi_api");
  await db.exec(await readFile(new URL("../grants.sql", import.meta.url), "utf8"));
  await db.exec(await readFile(new URL("../erasure-retention.sql", import.meta.url), "utf8"));
  const users = new Map();
  const replacement = randomUUID();
  let verified = false;
  const api = createApi({
    transaction: (run) => db.transaction(async (tx) => {
      await tx.query("set local role lumi_api");
      return run(async (sql, args) => (await tx.query(sql, args)).rows);
    }),
  }, {
    async verify(token) {
      if (!users.has(token)) throw new Problem(401, "unauthorized");
      return { owner: createHash("sha256").update(token).digest("hex"), verified, signedInAt: Date.now() / 1000 };
    },
    async erase(token) { assert(users.delete(token)); },
  }, allowedOrigins());
  return {
    url: "https://api.invalid", send: api, consent() {},
    create(index) { const uid = randomUUID(); users.set(uid, passwords[index]); return uid; },
    verify() { verified = true; },
    async login(index, uid, password = passwords[index]) {
      assert.equal(created.get(index), uid);
      if (users.get(uid) !== password) throw Object.assign(new Error(), { code: "auth/invalid-credential" });
      return { token: uid, verified };
    },
    requestReset(uid) {
      assert(verified && users.has(uid) && uid === created.get(0));
      users.set(uid, replacement);
    },
    replacement() { return replacement; },
    async close() {
      try {
        assert.equal(users.size, 0);
        for (const table of ["accounts", "reports", "follows", "blocks", "friend_labels", "receipts"]) {
          assert.equal((await db.query("select 1 from lumi." + table)).rows.length, 0);
        }
      } finally { await db.close(); }
    },
  };
}

class RetryDeletion extends Error {}

function transport(target, token, origin) {
  return async (path, { method = "GET", body, status = 200, error } = {}) => {
    const headers = { Origin: origin };
    if (token) headers.Authorization = "Bearer " + token;
    if (body) headers["Content-Type"] = "application/json";
    const request = new Request(target.url + "/v1/" + path, {
      headers, method, signal: AbortSignal.timeout(20_000), redirect: "error", cache: "no-store",
      body: body ? JSON.stringify(body) : undefined,
    });
    let response;
    try { response = await target.send(request); }
    catch (error) {
      if (method === "DELETE") throw new RetryDeletion();
      throw error;
    }
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
    if (method === "DELETE" && response.status === 503 &&
      (await response.json()).error === "erasure_pending") throw new RetryDeletion();
    assert.equal(response.status, status);
    if (status === 204) return;
    const data = await response.json();
    if (error) assert.deepEqual(data, { error });
    return data;
  };
}

const passwordRejected = (error) =>
  ["auth/invalid-credential", "auth/wrong-password", "auth/user-not-found"].includes(error.code);

async function resetViewer(target) {
  const uid = created.get(0);
  assert(created.size === 2 && uid && (await target.login(0, uid)).verified);
  await target.requestReset(uid);
  const old = passwords[0];
  for (let attempt = 0; attempt < 3; attempt++) {
    const next = await target.replacement();
    assert(next);
    if (next.length < 6 || /:\/\/|oobCode=/i.test(next)) continue;
    try {
      const session = await target.login(0, uid, next);
      passwords[0] = next;
      assert(session.verified);
      break;
    } catch (error) {
      if (!passwordRejected(error)) throw error;
      console.error("Could not sign in with that password.");
    }
  }
  assert(passwords[0] !== old);
  await assert.rejects(target.login(0, uid, old), passwordRejected);
}

async function run(target, client) {
  const { cleanLibrary, libraryChanges, validateAccount } = await client.ssrLoadModule("/src/lib/library-sync.ts");
  const { emptyLibrary, rankMovie } = await client.ssrLoadModule("/src/lib/library.ts");
  const { registerMovie } = await client.ssrLoadModule("/src/lib/movies.ts");
  await target.consent();
  step = "unauthenticated API and origin checks";
  for (const origin of [website, native]) {
    await transport(target, null, origin)("me", { status: 401, error: "unauthorized" });
  }
  for (const index of [0, 1]) {
    step = "fresh disposable account creation " + (index + 1);
    const uid = await target.create(index);
    assert(uid && ![...created.values()].includes(uid));
    created.set(index, uid);
  }
  step = "owner verification";
  await target.verify();
  step = "fresh sign-in and verified identities";
  async function session(index, origin) {
    const { token, verified } = await target.login(index, created.get(index));
    assert(verified);
    return transport(target, token, origin);
  }
  let viewer = await session(0, native);
  const publisher = await session(1, website);
  step = "new empty libraries";
  const first = validateAccount(await viewer("me"));
  const second = validateAccount(await publisher("me"));
  for (const account of [first, second]) {
    assert.equal(account.revision, 0);
    assert.deepEqual(cleanLibrary(account.library), cleanLibrary(emptyLibrary()));
  }
  const a = first.profile.code, b = second.profile.code;
  assert.notEqual(a, b);
  if (testReset) {
    step = "viewer password reset and fresh sign-in";
    await resetViewer(target);
    viewer = await session(0, native);
    assert.deepEqual(validateAccount(await viewer("me")), first);
    console.log("Viewer reset, original password rejection and account continuity passed.");
  }
  step = "private library sync and fresh sign-in on the other origin";
  const manual = registerMovie({ id: "custom-" + randomUUID(), title: "Private sample" });
  let library = rankMovie(second.library, "arrival", "liked", 0);
  library = rankMovie(library, manual.id, "liked", 1);
  library = rankMovie(library, "whiplash", "okay", 2);
  library = { ...library, watchlist: ["interstellar"], notes: { arrival: "Private example" },
    services: ["mubi"], watchedOn: { arrival: "cinema" } };
  const body = { baseRevision: second.revision, requestId: randomUUID(), operations: libraryChanges(second.library, library) };
  const result = validateAccount(await publisher("sync", { method: "POST", body }));
  assert.equal(result.revision, second.revision + 1);
  assert.deepEqual(cleanLibrary(result.library), cleanLibrary(library));
  const otherDevice = await session(1, native);
  assert.deepEqual(validateAccount(await otherDevice("me")), result);
  assert.deepEqual(validateAccount(await viewer("me")), first);
  step = "follow request, consent and private ranking projection";
  const denied = { status: 404, error: "not_found" };
  const change = (send, action, code) => send("friends", { method: "POST", body: { action, code } });
  await viewer("friends/" + b, denied);
  assert.deepEqual((await change(viewer, "request", b)).outgoing, [b]);
  assert.deepEqual((await publisher("friends")).incoming, [a]);
  await viewer("friends/" + b, denied);
  assert.deepEqual((await change(publisher, "accept", a)).followers, [a]);
  assert.deepEqual((await viewer("friends")).following, [b]);
  assert.deepEqual(await viewer("friends/" + b), { code: b, ranked: ["arrival", "whiplash"] });
  await publisher("friends/" + a, denied);
  step = "report, block and revoked visibility";
  await viewer("reports", { method: "POST", body: { code: b, reason: "other" }, status: 204 });
  const blocked = await change(viewer, "block", b);
  assert.deepEqual(blocked.blocked, [b]);
  assert.deepEqual(blocked.following, []);
  assert.deepEqual((await publisher("friends")).followers, []);
  await viewer("friends/" + b, denied);
  await publisher("friends", { ...denied, method: "POST", body: { action: "request", code: a } });
}

async function cleanup(target) {
  for (const [index, uid] of created) {
    try {
      // The UID came only from this run's successful creation. A new sign-in
      // must match it before sending any deletion, even on a failed test.
      const { token } = await target.login(index, uid);
      const request = transport(target, token, native);
      const remove = () => request("me", { method: "DELETE", status: 204 });
      try { await remove(); }
      catch (error) {
        if (!(error instanceof RetryDeletion)) throw error;
        await remove();
      }
      await request("me", { status: 401, error: "unauthorized" });
      await assert.rejects(target.login(index, uid), passwordRejected);
      console.log("Disposable account " + (index + 1) + " deletion, old-token and old-password rejection passed.");
    } catch {
      process.exitCode = 1;
      console.error("Could not confirm deletion of disposable account " + (index + 1) + ". Check it manually.");
    }
  }
}

let target, client;
try {
  client = await createServer({
    root: fileURLToPath(new URL("../../", import.meta.url)), configFile: false, envDir: false,
    server: { middlewareMode: true, watch: null, hmr: false }, optimizeDeps: { noDiscovery: true },
  });
  target = await (mode === "--live" ? live() : local());
  await run(target, client);
} catch {
  // Never dump request bodies, access tokens, account identifiers or SDK errors.
  console.error("Check stopped during " + step + ".");
  process.exitCode = 1;
} finally {
  if (target) await cleanup(target);
  try { await target?.close(); } catch { console.error("Teardown failed."); process.exitCode = 1; }
  await client?.close();
}
if (!process.exitCode) console.log(mode === "--live" ? "Live account checks passed." : "Offline account harness passed.");
