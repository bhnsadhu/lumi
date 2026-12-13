import { describe, expect, it, vi } from "vitest";
import type { Account, SyncRequest } from "../../backend/contracts";
import { AccountSync } from "./account-sync";
import { applyChanges, libraryChanges } from "./library-sync";
import { emptyLibrary, rankMovie, type Library } from "./library";

const code = "0123456789abcdef";
const account = (library = emptyLibrary(), revision = 0): Account => ({ library, revision, profile: { code } });
function memory() {
  const data = new Map<string, string>();
  return { getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); } };
}
const failure = (code: string) => Object.assign(new Error(code), { code });
function server(start = account()) {
  let state = start;
  const receipts = new Map<string, Account>();
  return {
    get: vi.fn(async () => structuredClone(state)),
    send: vi.fn(async (request: SyncRequest) => {
      const previous = receipts.get(request.requestId);
      if (previous) return structuredClone(previous);
      state = account(applyChanges(state.library, request.operations), state.revision + 1);
      receipts.set(request.requestId, structuredClone(state));
      return structuredClone(state);
    }),
  };
}

describe("library edit capture", () => {
  it("restores ranking order and reactions without changing unrelated notes", () => {
    let first = rankMovie(emptyLibrary(), "arrival", "liked", 0);
    first = rankMovie(first, "parasite", "okay", 1);
    let next = rankMovie(first, "whiplash", "liked", 0);
    next = rankMovie(next, "parasite", "liked", 1);
    next = { ...next, notes: { arrival: "A keeper" } };
    const remote = { ...first, notes: { "past-lives": "Another device" } };
    const merged = applyChanges(remote, libraryChanges(first, next));
    expect(merged.ranked).toEqual(next.ranked);
    expect(merged.reactions).toEqual(next.reactions);
    expect(merged.notes).toEqual({ arrival: "A keeper", "past-lives": "Another device" });
  });

  it("restores watchlist order and clears watched sources when a ranking is removed", () => {
    const first = { ...rankMovie(emptyLibrary(), "arrival", "liked", 0),
      watchlist: ["parasite", "whiplash"], watchedOn: { arrival: "netflix" as const } };
    const next = { ...emptyLibrary(), watchlist: ["whiplash", "parasite", "arrival"] };
    const merged = applyChanges(first, libraryChanges(first, next));
    expect(merged.watchlist).toEqual(next.watchlist);
    expect(merged.ranked).toEqual([]);
    expect(merged.watchedOn).toBeUndefined();
  });

  it("preserves a new title inserted before existing saved titles", () => {
    const before = { ...emptyLibrary(), watchlist: ["whiplash", "arrival"] };
    const after = { ...before, watchlist: ["parasite", "whiplash", "arrival"] };
    expect(applyChanges(before, libraryChanges(before, after)).watchlist).toEqual(after.watchlist);
  });
});

describe("account library synchronization", () => {
  it("keeps two account caches and the guest library separate", async () => {
    const storage = memory();
    storage.setItem("lumi-library-v1", JSON.stringify({ ...emptyLibrary(), notes: { arrival: "Guest" } }));
    const one = new AccountSync("one", server(account({ ...emptyLibrary(), notes: { arrival: "Private" } })), storage);
    await one.sync();
    one.close();
    const two = new AccountSync("two", server(), storage);
    await two.sync();
    expect(two.getSnapshot().library.notes).toEqual({});
    expect(storage.getItem("lumi-library-v1")).toContain("Guest");
    expect(storage.getItem(one.key)).toContain("Private");
  });

  it("retries the same idempotency key after the response is lost", async () => {
    const remote = server();
    const original = remote.send;
    let loseResponse = true;
    const send = vi.fn(async (request: SyncRequest) => {
      const result = await original(request);
      if (loseResponse) { loseResponse = false; throw failure("offline"); }
      return result;
    });
    const sync = new AccountSync("one", { ...remote, send }, memory());
    await sync.sync();
    sync.update({ ...emptyLibrary(), watchlist: ["arrival"] });
    await sync.sync();
    expect(sync.getSnapshot().status).toBe("offline");
    expect(sync.getSnapshot().pendingCount).toBe(1);
    await sync.sync();
    expect(send.mock.calls[0][0].requestId).toBe(send.mock.calls[1][0].requestId);
    expect(sync.getSnapshot().library.watchlist).toEqual(["arrival"]);
    expect(sync.getSnapshot().pendingCount).toBe(0);
    expect((await remote.get()).revision).toBe(1);
  });

  it("persists offline edits through relaunch and uploads them after reconnecting", async () => {
    const storage = memory();
    const remote = server();
    const first = new AccountSync("one", remote, storage);
    await first.sync();
    remote.send.mockRejectedValueOnce(failure("offline"));
    first.update({ ...emptyLibrary(), notes: { arrival: "Remember the score" } });
    await first.sync();
    first.close();
    const second = new AccountSync("one", remote, storage);
    expect(second.getSnapshot().library.notes.arrival).toBe("Remember the score");
    await second.sync();
    expect((await remote.get()).library.notes.arrival).toBe("Remember the score");
    expect(second.getSnapshot().status).toBe("synced");
  });

  it("preserves edits made while an earlier upload is in flight", async () => {
    const remote = server();
    let resume: (() => void) | undefined;
    let pending = true;
    const send = vi.fn(async (request: SyncRequest) => {
      if (pending) { pending = false; await new Promise<void>((resolve) => { resume = resolve; }); }
      return remote.send(request);
    });
    const sync = new AccountSync("one", { ...remote, send }, memory());
    await sync.sync();
    sync.update({ ...emptyLibrary(), watchlist: ["arrival"] });
    await vi.waitFor(() => expect(resume).toBeDefined());
    sync.update({ ...sync.getSnapshot().library, watchlist: ["arrival", "parasite"] });
    resume!();
    await sync.sync();
    expect((await remote.get()).library.watchlist).toEqual(["arrival", "parasite"]);
    expect(sync.getSnapshot().pendingCount).toBe(0);
  });

  it("holds conflicting edits until a person chooses the cloud version", async () => {
    const remote = server(account({ ...emptyLibrary(), notes: { arrival: "Cloud note" } }));
    const sync = new AccountSync("one", remote, memory());
    await sync.sync();
    remote.send.mockRejectedValueOnce(failure("conflict"));
    sync.update({ ...sync.getSnapshot().library, notes: { arrival: "Device note" } });
    await sync.sync();
    expect(sync.getSnapshot().status).toBe("conflict");
    expect(sync.getSnapshot().library.notes.arrival).toBe("Device note");
    await sync.sync();
    expect(remote.send).toHaveBeenCalledTimes(1);
    await sync.resolve("cloud");
    expect(sync.getSnapshot().library.notes.arrival).toBe("Cloud note");
    expect(sync.getSnapshot().pendingCount).toBe(0);
  });

  it("rechecks a persisted conflict on launch and resume without sending or rewriting the draft", async () => {
    const storage = memory();
    const first = server();
    const original = new AccountSync("one", first, storage);
    await original.sync();
    first.send.mockRejectedValueOnce(failure("conflict"));
    original.update({ ...emptyLibrary(), notes: { arrival: "My draft" } });
    await original.sync();
    original.close();
    const persisted = storage.getItem(original.key);

    const remote = server(account({ ...emptyLibrary(), notes: { arrival: "Newer account note" } }, 7));
    const resumed = new AccountSync("one", remote, storage);
    const changed = vi.fn();
    resumed.subscribe(changed);
    remote.get.mockRejectedValueOnce(failure("offline"));
    await Promise.all([resumed.sync(), resumed.sync()]);
    expect(remote.get).toHaveBeenCalledTimes(1);
    await resumed.sync();
    expect(remote.get).toHaveBeenCalledTimes(2);
    expect(remote.send).not.toHaveBeenCalled();
    expect(changed).not.toHaveBeenCalled();
    expect(storage.getItem(resumed.key)).toBe(persisted);
    expect(resumed.getSnapshot()).toMatchObject({
      status: "conflict", pendingCount: 1, library: { notes: { arrival: "My draft" } },
    });
    await resumed.resolve("device");
    expect(remote.send).toHaveBeenCalledOnce();
    expect(remote.send.mock.calls[0][0].baseRevision).toBe(7);
    expect(resumed.getSnapshot().status).toBe("synced");
    expect(resumed.getSnapshot().library.notes.arrival).toBe("My draft");
  });

  it("stops a queued resolution when the conflict refresh discovers account deletion", async () => {
    const storage = memory();
    const remote = server();
    const sync = new AccountSync("one", remote, storage);
    await sync.sync();
    remote.send.mockRejectedValueOnce(failure("conflict"));
    sync.update({ ...emptyLibrary(), notes: { arrival: "Private" } });
    await sync.sync();
    remote.get.mockClear().mockImplementationOnce(async () => {
      // Mirror the account controller closing and clearing a revoked session.
      await Promise.resolve();
      sync.close();
      sync.clear(true);
      throw failure("erasure_pending");
    });
    await Promise.all([sync.sync(), sync.resolve("device")]);
    await sync.sync();
    expect(remote.get).toHaveBeenCalledOnce();
    expect(remote.send).toHaveBeenCalledOnce();
    expect(storage.getItem(sync.key)).toBeNull();
  });

  it("does not replace the current library when a confirmed restore cannot be saved", async () => {
    const storage = memory();
    const sync = new AccountSync("one", server(), storage);
    await sync.sync();
    storage.setItem = () => { throw new Error("Full"); };
    expect(sync.update({ ...emptyLibrary(), watchlist: ["arrival"] }, true)).toBe(false);
    expect(sync.getSnapshot().library.watchlist).toEqual([]);
  });

  it("ignores a late response after signing out and removes that account's cache", async () => {
    let resolve: ((value: Account) => void) | undefined;
    const remote = server();
    remote.get.mockImplementationOnce(() => new Promise<Account>((done) => { resolve = done; }));
    const storage = memory();
    const sync = new AccountSync("one", remote, storage);
    const unsubscribe = vi.fn();
    sync.subscribe(unsubscribe);
    const pending = sync.sync();
    sync.close();
    sync.clear();
    resolve!(account({ ...emptyLibrary(), notes: { arrival: "Private" } }));
    await pending;
    expect(unsubscribe).not.toHaveBeenCalled();
    expect(storage.getItem(sync.key)).toBeNull();
  });

  it("rejects malformed server snapshots without replacing the offline library", async () => {
    const remote = server();
    const sync = new AccountSync("one", remote, memory());
    await sync.sync();
    remote.get.mockResolvedValueOnce(account({ ranked: ["bad"] } as unknown as Library));
    await sync.sync();
    expect(sync.getSnapshot().status).toBe("offline");
    expect(sync.getSnapshot().library).toEqual(emptyLibrary());
  });

  it("does not advance an edit's revision when it was made during a refresh", async () => {
    const remote = server(account({ ...emptyLibrary(), notes: { arrival: "Original" } }, 3));
    const sync = new AccountSync("one", remote, memory());
    await sync.sync();
    let resume: ((value: Account) => void) | undefined;
    remote.get.mockImplementationOnce(() => new Promise<Account>((done) => { resume = done; }));
    const refreshing = sync.sync();
    sync.update({ ...sync.getSnapshot().library, notes: { arrival: "Local edit" } });
    remote.send.mockRejectedValueOnce(failure("conflict"));
    resume!(account({ ...emptyLibrary(), notes: { arrival: "Another device" } }, 4));
    await refreshing;
    expect(remote.send.mock.calls[0][0].baseRevision).toBe(3);
    expect(sync.getSnapshot().status).toBe("conflict");
    expect(sync.getSnapshot().library.notes.arrival).toBe("Local edit");
  });

  it("does not overwrite another tab's persisted offline draft during a passive refresh", async () => {
    const remote = server();
    const storage = memory();
    const one = new AccountSync("one", remote, storage);
    await one.sync();
    const two = new AccountSync("one", remote, storage);
    remote.send.mockRejectedValueOnce(failure("offline"));
    one.update({ ...emptyLibrary(), notes: { arrival: "Offline draft" } });
    await one.sync();
    const persisted = storage.getItem(one.key);
    await two.sync();
    expect(storage.getItem(one.key)).toBe(persisted);
    expect(two.getSnapshot().status).toBe("conflict");
    expect(two.getSnapshot().saved).toBe(false);
  });

  it("holds an unbased offline draft for review when the account already has data", async () => {
    const remote = server(account({ ...emptyLibrary(), notes: { arrival: "Already synced" } }, 4));
    remote.get.mockRejectedValueOnce(failure("offline"));
    const sync = new AccountSync("one", remote, memory());
    await sync.sync();
    sync.update({ ...emptyLibrary(), notes: { arrival: "Unbased offline draft" } });
    await sync.sync();
    expect(sync.getSnapshot().status).toBe("conflict");
    expect(remote.send).not.toHaveBeenCalled();
    expect(sync.getSnapshot().library.notes.arrival).toBe("Unbased offline draft");
  });
});
