import type { Failure } from "../../backend/contracts";
import { accountConfig } from "./account-config";
import { identityToken } from "./account-auth";

export class AccountError extends Error {
  constructor(public code: Failure["error"] | "offline", public status = 0) {
    super(code);
  }
}

type RequestOptions = {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  userId?: string;
};

export async function accountRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!accountConfig.api || !path.startsWith("/v1/")) throw new AccountError("unavailable");
  const url = accountConfig.api + path;
  const token = identityToken(options.userId);
  try {
    return await send<T>(url, options, token);
  } catch (error) {
    // On cold launch Firebase can reload the verified profile before the
    // cached token reflects it. The social gate runs before any mutation.
    if (error instanceof AccountError && error.status === 403 && error.code === "verify_email" &&
      options.userId && !options.signal?.aborted &&
      (path === "/v1/friends" || path.startsWith("/v1/friends/") || path === "/v1/reports")) {
      return send<T>(url, options, identityToken(options.userId, true));
    }
    // A response can be lost after Firebase has removed the account. Retry
    // only the original request with the same recently verified identity.
    if (path !== "/v1/me" || options.method !== "DELETE" || options.signal?.aborted ||
      !(error instanceof AccountError) || !["offline", "erasure_pending"].includes(error.code)) throw error;
    try { return await send<T>(url, options, token); }
    catch (retry) { throw error.code === "erasure_pending" ? error : retry; }
  }
}

async function send<T>(url: string, options: RequestOptions, identity: Promise<string>): Promise<T> {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 15_000);
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (options.signal?.aborted) cancel();
  try {
    const token = await identity;
    controller.signal.throwIfAborted();
    const response = await fetch(url, {
      method: options.method ?? "GET", signal: controller.signal,
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
      headers: {
        Authorization: "Bearer " + token,
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (response.status === 204) return undefined as T;
    if (response.ok && options.method === "DELETE") throw new AccountError("unavailable", response.status);
    const data = await response.json();
    if (data?.error === "erasure_pending" && response.status !== 503) throw new AccountError("unavailable", response.status);
    if (!response.ok) throw new AccountError(data?.error ?? "unavailable", response.status);
    return data as T;
  } catch (error) {
    if (error instanceof AccountError) throw error;
    if (error && typeof error === "object" && "code" in error &&
      ["unauthorized", "auth/user-token-expired", "auth/invalid-user-token", "auth/user-disabled", "auth/user-not-found"].includes(String(error.code))) {
      throw new AccountError("unauthorized", 401);
    }
    if (options.signal?.aborted) throw error;
    throw new AccountError("offline");
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", cancel);
  }
}
