import type { Failure } from "../../backend/contracts";
import { accountConfig } from "./account-config";
import { identityToken } from "./account-auth";

export class AccountError extends Error {
  constructor(public code: Failure["error"] | "offline", public status = 0) {
    super(code);
  }
}

export async function accountRequest<T>(path: string, options: {
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
  userId?: string;
} = {}): Promise<T> {
  if (!accountConfig.api || !path.startsWith("/v1/")) throw new AccountError("unavailable");
  const controller = new AbortController();
  const cancel = () => controller.abort();
  const timeout = setTimeout(cancel, 15_000);
  options.signal?.addEventListener("abort", cancel, { once: true });
  if (options.signal?.aborted) cancel();
  try {
    const token = await identityToken(options.userId);
    controller.signal.throwIfAborted();
    const response = await fetch(accountConfig.api + path, {
      method: options.method ?? "GET", signal: controller.signal,
      credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store",
      headers: {
        Authorization: "Bearer " + token,
        ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (response.status === 204) return undefined as T;
    const data = await response.json();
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
