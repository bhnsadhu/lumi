import { createHash } from "node:crypto";
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { Problem } from "./domain.ts";

export type Identity = {
  verify(token: string): Promise<{ owner: string; verified: boolean; signedInAt: number }>;
  erase(token: string): Promise<void>;
};

const keyUrl = new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
const unauthorized = () => new Problem(401, "unauthorized");

export function firebaseIdentity(
  project: string, key: string,
  keys: JWTVerifyGetKey = createRemoteJWKSet(keyUrl, { timeoutDuration: 4000 }),
  send: typeof fetch = fetch,
): Identity {
  if (!project || !key) throw new Error("Missing Firebase configuration");
  const issuer = "https://securetoken.google.com/" + project;

  async function firebase(action: "lookup" | "delete", token: string) {
    const url = new URL("https://identitytoolkit.googleapis.com/v1/accounts:" + action);
    url.searchParams.set("key", key);
    const response = await send(url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(5000),
      redirect: "error", cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) {
      const reason = data?.error?.message;
      if (reason === "CREDENTIAL_TOO_OLD_LOGIN_AGAIN") throw new Problem(401, "reauthenticate");
      if (reason === "USER_NOT_FOUND" && action === "delete") return {};
      if (["USER_NOT_FOUND", "INVALID_ID_TOKEN", "TOKEN_EXPIRED", "USER_DISABLED"].includes(reason)) {
        throw unauthorized();
      }
      throw new Problem(503, "unavailable");
    }
    return data;
  }

  return {
    async verify(token) {
      const { payload } = await jwtVerify(token, keys, {
        issuer, audience: project, algorithms: ["RS256"],
        requiredClaims: ["iat", "exp", "sub", "auth_time"], maxTokenAge: "1h",
      }).catch((error) => {
        if (error instanceof errors.JWTExpired || error instanceof errors.JWTClaimValidationFailed ||
          error instanceof errors.JWTInvalid || error instanceof errors.JWSInvalid ||
          error instanceof errors.JOSEAlgNotAllowed || error instanceof errors.JWSSignatureVerificationFailed ||
          error instanceof errors.JWKSNoMatchingKey) throw unauthorized();
        // A signing key outage must not cause the app to discard a valid session.
        throw new Problem(503, "unavailable");
      });
      const { sub, auth_time: signedInAt } = payload;
      const provider = payload.firebase as { sign_in_provider?: string } | undefined;
      if (payload.aud !== project || !sub || sub.length > 128 || typeof signedInAt !== "number" || !Number.isSafeInteger(signedInAt) ||
        signedInAt < 1 || signedInAt > payload.iat! || provider?.sign_in_provider !== "password") throw unauthorized();
      // A signature alone outlives password changes, account deletion and
      // revocation. Ask Firebase for the current user before every operation.
      const account = (await firebase("lookup", token)).users?.[0];
      const validSince = Number(account?.validSince);
      if (account?.localId !== sub || account.disabled || !Number.isSafeInteger(validSince) ||
          validSince > signedInAt) throw unauthorized();
      return {
        owner: createHash("sha256").update(issuer + "\0" + sub).digest("hex"),
        verified: payload.email_verified === true && account.emailVerified === true,
        signedInAt,
      };
    },
    async erase(token) { await firebase("delete", token); },
  };
}
