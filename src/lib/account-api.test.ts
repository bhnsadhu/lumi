import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { accountRequest } from "./account-api";

const auth = vi.hoisted(() => ({
  currentUser: { uid: "alice", emailVerified: true, getIdToken: vi.fn<(force?: boolean) => Promise<string>>() },
}));

vi.mock("./account-config", () => ({
  accountsEnabled: true, accountConfig: { api: "https://api.example.invalid", firebase: {} },
}));
vi.mock("firebase/app", () => ({ getApps: () => [{ name: "lumi" }] }));
vi.mock("firebase/auth", () => ({
  initializeAuth: () => auth, indexedDBLocalPersistence: {}, browserLocalPersistence: {},
}));

const userId = "alice";
const path = "/v1/friends";
const request = vi.fn<typeof fetch>();
const denied = (error = "verify_email", status = 403) => Response.json({ error }, { status });

describe("restoring a verified account with an older Firebase token", () => {
  beforeEach(() => {
    auth.currentUser = {
      uid: userId, emailVerified: true,
      getIdToken: vi.fn(async (force?: boolean) => force ? "fresh" : "cached"),
    };
    request.mockReset();
    vi.stubGlobal("fetch", request);
  });

  afterEach(() => vi.unstubAllGlobals());

  it("rechecks the email claim once and retries the same gated request with the new token", async () => {
    const body = { action: "request", code: "0123456789abcdef" };
    const result = { outgoing: [body.code] };
    request.mockResolvedValueOnce(denied()).mockResolvedValueOnce(Response.json(result));
    await expect(accountRequest(path, { userId, method: "POST", body })).resolves.toEqual(result);
    expect(auth.currentUser.getIdToken.mock.calls).toEqual([[false], [true]]);
    expect(request.mock.calls.map(([url, options]) =>
      [url, options?.method, options?.body, new Headers(options?.headers).get("Authorization")],
    )).toEqual(["cached", "fresh"].map((token) =>
      ["https://api.example.invalid" + path, "POST", JSON.stringify(body), "Bearer " + token]));
  });

  it("propagates a second verification denial without a retry loop", async () => {
    request.mockImplementation(async () => denied());
    await expect(accountRequest(path + "/0123456789abcdef", { userId }))
      .rejects.toMatchObject({ status: 403, code: "verify_email" });
    expect(request).toHaveBeenCalledTimes(2);
    expect(auth.currentUser.getIdToken.mock.calls).toEqual([[false], [true]]);
  });

  it.each(["before", "during"])("stops when the user changes %s token refresh", async (when) => {
    const other = { ...auth.currentUser, uid: "bob", getIdToken: vi.fn() };
    if (when === "during") auth.currentUser.getIdToken.mockImplementation(async (force) => {
      if (force) auth.currentUser = other;
      return "alice";
    });
    request.mockImplementationOnce(async () => {
      if (when === "before") auth.currentUser = other;
      return denied();
    });
    await expect(accountRequest("/v1/reports", { userId, method: "POST" }))
      .rejects.toMatchObject({ status: 401, code: "unauthorized" });
    expect(request).toHaveBeenCalledTimes(1);
    expect(other.getIdToken).not.toHaveBeenCalled();
  });

  it.each([
    [path, 403, "forbidden", userId],
    [path, 401, "unauthorized", userId],
    [path, 503, "verify_email", userId],
    [path, 403, "verify_email", undefined],
    ["/v1/me", 403, "verify_email", userId],
    ["/v1/sync", 403, "verify_email", userId],
  ] as const)("skips refresh on %s %i %s (user %s)", async (route, status, code, uid) => {
    request.mockResolvedValueOnce(denied(code, status));
    await expect(accountRequest(route, { userId: uid })).rejects.toMatchObject({ status, code });
    expect(auth.currentUser.getIdToken.mock.calls).toEqual([[false]]);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("does not refresh a canceled request", async () => {
    const controller = new AbortController();
    request.mockImplementationOnce(async () => {
      controller.abort();
      return denied();
    });
    await expect(accountRequest(path, { userId, signal: controller.signal }))
      .rejects.toMatchObject({ status: 403, code: "verify_email" });
    expect(auth.currentUser.getIdToken.mock.calls).toEqual([[false]]);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
