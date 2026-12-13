import { createHash } from "node:crypto";
import { createRemoteJWKSet, errors, jwtVerify, type JWTVerifyGetKey } from "jose";
import { Problem } from "./domain.ts";

export type Identity = {
  verify(token: string, purpose?: "erase"): Promise<{
    owner: string; verified: boolean; signedInAt: number; missing?: true;
  }>;
  erase(token: string): Promise<void>;
};

const keyUrl = new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com");
const unauthorized = () => new Problem(401, "unauthorized");
const missing = Symbol("explicit Firebase USER_NOT_FOUND");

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
      body: JSON.stringify({ idToken: token }), signal: AbortSignal.timeout(3500),
      redirect: "error", cache: "no-store",
    });
    const data = await response.json();
    if (!response.ok) {
      if (response.status >= 500) throw new Problem(503, "unavailable");
      const reason = data?.error?.message;
      if (reason === "CREDENTIAL_TOO_OLD_LOGIN_AGAIN") throw new Problem(401, "reauthenticate");
      if (reason === "USER_NOT_FOUND" && response.status === 400) return missing;
      if (["USER_NOT_FOUND", "INVALID_ID_TOKEN", "TOKEN_EXPIRED", "USER_DISABLED"].includes(reason)) {
        throw unauthorized();
      }
      throw new Problem(503, "unavailable");
    }
    if (!data || typeof data !== "object" || Array.isArray(data) || data.error) throw new Problem(503, "unavailable");
    return data;
  }

  return {
    async verify(token, purpose) {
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
      const owner = createHash("sha256").update(issuer + "\0" + sub).digest("hex");
      const result = await firebase("lookup", token);
      if (result === missing) {
        // This is only a candidate for an existing, token-bound receipt.
        // It never authorizes reads, writes or another provider operation.
        if (purpose !== "erase") throw unauthorized();
        return { owner, verified: false, signedInAt, missing: true };
      }
      const account = result.users?.[0];
      const validSince = Number(account?.validSince);
      if (account?.localId !== sub || account.disabled || !Number.isSafeInteger(validSince) || validSince < 1 ||
          validSince > signedInAt) throw unauthorized();
      return {
        owner,
        verified: payload.email_verified === true && account.emailVerified === true,
        signedInAt,
      };
    },
    async erase(token) {
      try {
        await firebase("delete", token);
      } catch (error) {
        if (error instanceof Problem && error.status !== 503) throw error;
        // A lost response can follow a committed deletion. Only an explicit
        // absence from Firebase resolves that uncertainty, never a bad token.
        const outcome = await firebase("lookup", token).catch(() => undefined);
        if (outcome !== missing) throw new Problem(503, "unavailable");
      }
    },
  };
}
