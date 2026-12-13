import assert from "node:assert/strict";
import { test } from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import { firebaseIdentity } from "../identity.ts";

const keys = await generateKeyPair("RS256");
const now = Math.floor(Date.now() / 1000);
const sign = (changes = {}, key = keys.privateKey) => new SignJWT({
  iss: "https://securetoken.google.com/lumi-tests", aud: "lumi-tests", sub: "sample-account",
  auth_time: now - 20, iat: now, exp: now + 3600, email_verified: true,
  firebase: { sign_in_provider: "password" }, ...changes,
}).setProtectedHeader({ alg: "RS256", kid: "test" }).sign(key);
const user = { localId: "sample-account", emailVerified: true, validSince: String(now - 40) };
const provider = (send) => firebaseIdentity("lumi-tests", "public-identifier", async () => keys.publicKey, send);

test("verifies audience, issuer, signature, time and sign-in provider before contacting Firebase", async () => {
  let requests = 0;
  const auth = provider(async () => { requests++; return Response.json({ users: [user] }); });
  for (const invalid of [
    { aud: "other" }, { aud: ["lumi-tests", "other"] }, { iss: "https://example.invalid" }, { exp: now - 1 }, { iat: now + 100 },
    { auth_time: now + 1 }, { auth_time: null }, { sub: "" }, { firebase: { sign_in_provider: "anonymous" } },
  ]) await assert.rejects(auth.verify(await sign(invalid)), { status: 401 });
  const other = await generateKeyPair("RS256");
  await assert.rejects(auth.verify(await sign({}, other.privateKey)), { status: 401 });
  assert.equal(requests, 0);
});

test("valid signatures cannot override disabled, deleted or revoked accounts", async () => {
  const token = await sign();
  for (const record of [undefined, { ...user, localId: "other" }, { ...user, disabled: true },
    { ...user, validSince: String(now - 10) }, { ...user, validSince: "invalid" }]) {
    const auth = provider(async () => Response.json({ users: record ? [record] : [] }));
    await assert.rejects(auth.verify(token), { status: 401 });
  }
});

test("requires both token and current verification, never sends client-selected account IDs", async () => {
  const token = await sign();
  const paths = [];
  const auth = provider(async (url, options) => {
    assert.equal(url.origin, "https://identitytoolkit.googleapis.com");
    assert.deepEqual(JSON.parse(options.body), { idToken: token });
    assert.equal(options.redirect, "error");
    paths.push(url.pathname);
    return Response.json({ users: [user] });
  });
  const identity = await auth.verify(token);
  assert.match(identity.owner, /^[a-f0-9]{64}$/);
  assert.equal(identity.verified, true);
  await auth.erase(token);
  assert.deepEqual(paths, ["/v1/accounts:lookup", "/v1/accounts:delete"]);
  const unverified = provider(async () => Response.json({ users: [{ ...user, emailVerified: false }] }));
  assert.equal((await unverified.verify(token)).verified, false);
  const refreshed = provider(async () => Response.json({ users: [user] }));
  assert.equal((await refreshed.verify(await sign({ email_verified: false }))).verified, false);
});

test("provider errors do not disclose IDs or credentials, or accept stale deletion", async () => {
  const credentials = provider(async () => Response.json(
    { error: { message: "CREDENTIAL_TOO_OLD_LOGIN_AGAIN" } }, { status: 400 }));
  await assert.rejects(credentials.erase(await sign()), { code: "reauthenticate" });
  const unavailable = provider(async () => Response.json(
    { error: { message: "internal detail" } }, { status: 500 }));
  await assert.rejects(unavailable.verify(await sign()), { code: "unavailable", message: "unavailable" });
});

test("network failure while checking Google signing keys is recoverable, with no false logout", async () => {
  const auth = firebaseIdentity("lumi-tests", "public-identifier", async () => {
    throw new TypeError("Network unavailable");
  });
  await assert.rejects(auth.verify(await sign()), { status: 503, code: "unavailable" });
});
