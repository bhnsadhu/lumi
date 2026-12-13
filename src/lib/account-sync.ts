import type { Account, Operation, SyncRequest } from "../../backend/contracts";
import { emptyLibrary, hydrateLibrary, parseBackup, type Library } from "./library";
import { applyChanges, cleanLibrary, libraryChanges, validateAccount } from "./library-sync";

export type SyncStatus = "local" | "loading" | "synced" | "pending" | "offline" | "conflict" | "error";
export type SyncSnapshot = {
  library: Library;
  status: SyncStatus;
  code: string | null;
  error: string | null;
  pendingCount: number;
  saved: boolean;
};
type Saved = {
  version: 1;
  uid: string;
  base: Account | null;
  library: Library;
  queue: Operation[];
  request?: SyncRequest;
  needsResolution?: boolean;
};
type Transport = {
  get(signal: AbortSignal): Promise<Account>;
  send(request: SyncRequest, signal: AbortSignal): Promise<Account>;
};

export class AccountSync {
  readonly key: string;
  private state: Saved;
  private remote: Account | null = null;
  private snapshot: SyncSnapshot;
  private listeners = new Set<() => void>();
  private controller = new AbortController();
  private running: Promise<void> | undefined;
  private closed = false;
  private stored: string | null = null;
  private competingTab = false;

  constructor(readonly uid: string, private transport: Transport, private storage: Pick<Storage, "getItem" | "setItem" | "removeItem">) {
    this.key = "lumi-account-v1:" + uid;
    this.state = { version: 1, uid, base: null, library: emptyLibrary(), queue: [] };
    let saved = true;
    try {
      const raw = storage.getItem(this.key);
      this.stored = raw;
      if (raw) {
        if (raw.length > 5 * 1024 * 1024) throw new Error("Account cache too large");
        const value = JSON.parse(raw) as Saved;
        if (value.version !== 1 || value.uid !== uid || !Array.isArray(value.queue)) throw new Error("Invalid account cache");
        const library = parseBackup(JSON.stringify(value.library));
        const base = value.base ? validateAccount(value.base) : null;
        if (value.request && (value.request.operations.length > value.queue.length || !base)) throw new Error("Invalid pending request");
        this.state = { ...value, library, base };
      }
    } catch { saved = false; }
    this.snapshot = {
      library: hydrateLibrary(this.state.library), status: this.state.needsResolution ? "conflict" : "loading", code: this.state.base?.profile.code ?? null,
      error: saved ? null : "storage", pendingCount: this.state.queue.length, saved,
    };
  }

  getSnapshot = (): SyncSnapshot => this.snapshot;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  checkOtherTab(): void {
    if (!this.closed) this.publish(this.snapshot.status, this.snapshot.error);
  }

  private publish(status: SyncStatus, error: string | null = null): boolean {
    if (this.closed) return false;
    if (status === "conflict") this.state.needsResolution = true;
    let saved = true;
    try {
      const current = this.storage.getItem(this.key);
      if (current !== this.stored) {
        this.competingTab = true;
        status = "conflict";
        this.state.needsResolution = true;
        error = "conflict";
        saved = false;
      } else {
        const serialized = JSON.stringify(this.state);
        this.storage.setItem(this.key, serialized);
        this.stored = serialized;
      }
    }
    catch { saved = false; }
    this.snapshot = {
      library: hydrateLibrary(this.state.library), status, code: this.state.base?.profile.code ?? null,
      error: error ?? (saved ? null : "storage"), pendingCount: this.state.queue.length, saved,
    };
    this.listeners.forEach((listener) => listener());
    return saved;
  }

  update(next: Library, requireSaved = false): boolean {
    if (this.closed) return false;
    const library = cleanLibrary(next);
    const changes: Operation[] = requireSaved ? [{ kind: "replace", library }] : libraryChanges(this.state.library, library);
    const previous = this.state;
    this.state = { ...this.state, library, queue: [...this.state.queue, ...changes] };
    if (requireSaved) {
      try {
        if (this.storage.getItem(this.key) !== this.stored) throw new Error("Another tab changed this library");
        const serialized = JSON.stringify(this.state);
        this.storage.setItem(this.key, serialized);
        this.stored = serialized;
      }
      catch { this.state = previous; return false; }
    }
    const conflict = this.snapshot.status === "conflict";
    const saved = this.publish(conflict ? "conflict" : this.state.queue.length ? "pending" : this.snapshot.status,
      conflict ? "conflict" : null);
    if (!conflict) void this.sync();
    return saved;
  }

  async sync(): Promise<void> {
    if (this.closed) return;
    if (this.running) return this.running;
    this.running = this.flush().finally(() => { this.running = undefined; });
    return this.running;
  }

  // The account controller checks every read for revocation or deletion.
  // While a conflict is open, never advance the base or replay the queue.
  private async refreshConflict(signal: AbortSignal): Promise<void> {
    try {
      const account = validateAccount(await this.transport.get(signal));
      if (!this.closed) this.remote = account;
    } catch { /* An interrupted read leaves the conflict and draft intact. */ }
  }

  private async flush(): Promise<void> {
    const signal = this.controller.signal;
    if (this.snapshot.status === "conflict") return this.refreshConflict(signal);
    try {
      if (!this.state.base || !this.state.queue.length) {
        const original = this.state.base;
        const account = validateAccount(await this.transport.get(signal));
        if (this.closed) return;
        if (this.state.queue.length && !original && account.revision > 0) {
          this.state.base = account;
          this.remote = account;
          this.publish("conflict", "conflict");
          return;
        }
        // An edit made while fetching still belongs to the revision it started
        // from. Advancing that revision would silently bypass conflict checks.
        if (!this.state.queue.length || !original || original.revision === account.revision) {
          this.state = { ...this.state, base: account, library: applyChanges(account.library, this.state.queue) };
        }
        this.publish(this.state.queue.length ? "pending" : "synced");
        if (this.competingTab) return;
      }
      while (this.state.queue.length && !this.closed) {
        const replacement = this.state.queue.findIndex((operation) => operation.kind === "replace");
        const size = replacement === 0 ? 1 : replacement < 0 ? 100 : Math.min(replacement, 100);
        const request = this.state.request ?? {
          requestId: crypto.randomUUID(), baseRevision: this.state.base!.revision,
          operations: this.state.queue.slice(0, size),
        };
        this.state.request = request;
        this.publish("pending");
        if (this.competingTab) return;
        const account = validateAccount(await this.transport.send(request, signal));
        if (this.closed) return;
        const queue = this.state.queue.slice(request.operations.length);
        if (queue.length && account.revision > request.baseRevision + 1) {
          this.state = { ...this.state, base: account, queue, request: undefined };
          this.remote = account;
          this.publish("conflict", "conflict");
          return;
        }
        this.state = { ...this.state, base: account, queue, request: undefined,
          library: applyChanges(account.library, queue) };
        this.publish(queue.length ? "pending" : "synced");
        if (this.competingTab) return;
      }
    } catch (error) {
      if (this.closed) return;
      const code = error && typeof error === "object" && "code" in error ? String(error.code) : "offline";
      if (code === "conflict") {
        this.publish("conflict", code);
        await this.refreshConflict(signal);
      } else {
        this.publish(code === "offline" || code === "unavailable" ? "offline" : "error", code);
      }
    }
  }

  async resolve(choice: "cloud" | "device"): Promise<void> {
    if (this.closed) return;
    await this.running;
    if (this.closed) return;
    const account = validateAccount(await this.transport.get(this.controller.signal));
    if (this.closed) return;
    this.remote = account;
    const queue: Operation[] = choice === "device" ? [{ kind: "replace", library: this.state.library }] : [];
    this.state = { ...this.state, base: this.remote, queue, request: undefined, needsResolution: false,
      library: choice === "device" ? this.state.library : account.library };
    this.stored = this.storage.getItem(this.key);
    this.competingTab = false;
    this.publish(queue.length ? "pending" : "synced");
    await this.sync();
  }

  close(): void {
    this.closed = true;
    this.controller.abort();
    this.listeners.clear();
  }

  clear(force = false): void {
    if (force || this.storage.getItem(this.key) === this.stored) this.storage.removeItem(this.key);
  }
}
