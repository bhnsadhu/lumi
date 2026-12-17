import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import type { Account as ServerAccount, SyncRequest } from "../../backend/contracts";
import { useLocale } from "./i18n";
import { accountsEnabled } from "./account-config";
import { AccountError, accountRequest } from "./account-api";
import { login, logout, observeAccount, passwordEmail, reauthenticate, refreshUser, verificationEmail } from "./account-auth";
import { AccountSync, type SyncSnapshot } from "./account-sync";
import { emptyLibrary, hydrateLibrary, readLibrary, saveLibrary, type Library } from "./library";
import { clearRegisteredMovies } from "./movies";
import { clearMovieSearchCache } from "./movie-search";
import { purgeTmdbTitles } from "./tmdb-titles";
import { startNativeApp } from "./native-app";
import { forgetInvitation } from "./invitations";
import { accountMessages } from "./account-messages";

type Viewer = { uid: string; email: string; emailVerified: boolean };
type Delivery = { uid: string; state: "sending" | "sent" | "failed" | "limited"; cooldown?: boolean };
type Exit = "signOut" | "deleted";
type SessionMarker = Exit | "erasure_pending";
const exitKey = (uid: string) => "lumi-logout:" + uid;

// Firebase can retain the old identity when its persistence layer fails.
// Record only the outstanding action so a reload cannot reopen that library.
function pendingExit(uid: string, change?: SessionMarker | null): SessionMarker | null {
  const key = exitKey(uid);
  for (const name of ["localStorage", "sessionStorage"] as const) {
    try {
      const storage = window[name];
      if (change === null) storage.removeItem(key);
      else if (change) storage.setItem(key, change);
      else {
        const value = storage.getItem(key);
        if (value === "signOut" || value === "deleted" || value === "erasure_pending") return value;
      }
    } catch { /* Try the other store even when one is blocked. */ }
  }
  return null;
}

const guestSnapshot = (): SyncSnapshot => ({
  library: readLibrary(), status: "local", code: null, error: null, pendingCount: 0, saved: true,
});

function useAccountController() {
  const { language } = useLocale();
  const [user, setUser] = useState<Viewer | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const latestDelivery = useRef<Delivery | null>(null);
  const [ready, setReady] = useState(!accountsEnabled);
  const [snapshot, setSnapshot] = useState<SyncSnapshot>(guestSnapshot);
  const [exit, setExit] = useState<{ reason: Exit; busy: boolean } | null>(null);
  const store = useRef<AccountSync | null>(null);
  const identity = useRef<User | null>(null);
  const alive = useRef(true);

  // Signup can unmount the guest form before the email request finishes.
  // Keep its result above the keyed application and invalidate it on sign-out.
  function publishDelivery(next: Delivery | null) {
    latestDelivery.current = next;
    setDelivery(next);
  }

  async function sendVerification(uid: string) {
    if (!alive.current || (identity.current && identity.current.uid !== uid)) return;
    const previous = latestDelivery.current;
    if (previous?.uid === uid && (previous.state === "sending" || previous.cooldown)) return;
    const request: Delivery = { uid, state: "sending" };
    publishDelivery(request);
    let result: Delivery;
    try {
      await verificationEmail(language, uid);
      result = { uid, state: "sent", cooldown: true };
    } catch (error) {
      const limited = !!error && typeof error === "object" && "code" in error && error.code === "auth/too-many-requests";
      result = limited ? { uid, state: "limited", cooldown: true } : { uid, state: "failed" };
    }
    if (alive.current && latestDelivery.current === request) publishDelivery(result);
  }

  useEffect(() => {
    if (!delivery?.cooldown) return;
    const timer = window.setTimeout(() => {
      if (latestDelivery.current === delivery) publishDelivery({ ...delivery, cooldown: false });
    }, 60_000);
    return () => window.clearTimeout(timer);
  }, [delivery]);

  function clearAccount() {
    publishDelivery(null);
    if (identity.current) purgeTmdbTitles(identity.current.uid);
    const previous = store.current;
    store.current = null;
    previous?.close();
    if (previous) {
      try { previous.clear(true); }
      catch {
        try { localStorage.setItem(previous.key, ""); } catch { /* Access is blocked. */ }
      }
    }
    clearRegisteredMovies();
    clearMovieSearchCache();
    forgetInvitation();
  }

  function recoverDeletion(uid: string) {
    if (identity.current?.uid !== uid) return;
    pendingExit(uid, "erasure_pending");
    clearAccount();
    setSnapshot({
      library: emptyLibrary(), status: "error", code: null, error: "erasure_pending", pendingCount: 0, saved: true,
    });
  }

  async function endSession(uid: string, reason: Exit) {
    const current = identity.current;
    if (!current || current.uid !== uid) return;
    pendingExit(uid, reason);
    clearAccount();
    setSnapshot(guestSnapshot());
    setExit({ reason, busy: true });
    try {
      const next = await logout(uid);
      if (identity.current !== current) return;
      if (next?.uid !== uid) return receiveUser(next);
    } catch { /* Keep the old session locked until the user retries. */ }
    if (identity.current === current) setExit({ reason, busy: false });
  }

  function receiveUser(next: User | null) {
    if (!alive.current) return;
    if (identity.current && identity.current.uid !== next?.uid) {
      clearAccount();
      pendingExit(identity.current.uid, null);
      setExit(null);
    }
    identity.current = next;
    if (next?.emailVerified || latestDelivery.current?.uid !== next?.uid) publishDelivery(null);
    setUser(next ? { uid: next.uid, email: next.email ?? "", emailVerified: next.emailVerified } : null);
    setReady(true);
    if (!next) { setSnapshot(guestSnapshot()); return; }
    if (next.uid === store.current?.uid) return;
    store.current?.close();
    store.current = null;
    clearRegisteredMovies();
    clearMovieSearchCache();
    const uid = next.uid;
    const reason = pendingExit(uid);
    if (reason === "erasure_pending") return recoverDeletion(uid);
    if (reason) {
      purgeTmdbTitles(uid);
      setExit({ reason, busy: false });
      return;
    }
    // Handle a revoked session before sync can treat the response as a
    // recoverable conflict, including during a second read to resolve one.
    const request = async (signal: AbortSignal, body?: SyncRequest) => {
      try {
        return await accountRequest<ServerAccount>(body ? "/v1/sync" : "/v1/me", {
          method: body ? "POST" : "GET", body, signal, userId: uid,
        });
      } catch (error) {
        if (!signal.aborted && error instanceof AccountError) {
          if (error.code === "erasure_pending") recoverDeletion(uid);
          if (error.code === "unauthorized") void endSession(uid, "signOut");
        }
        throw error;
      }
    };
    const local = new AccountSync(uid, {
      get: request,
      send: (body, signal) => request(signal, body),
    }, {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
      removeItem: (key) => localStorage.removeItem(key),
    });
    store.current = local;
    local.subscribe(() => {
      if (alive.current && store.current === local) setSnapshot(local.getSnapshot());
    });
    setSnapshot(local.getSnapshot());
    void local.sync();
  }

  useEffect(() => {
    alive.current = true;
    let disposed = false;
    let unsubscribe: (() => void) | undefined;
    if (accountsEnabled) observeAccount((next) => { if (!disposed) receiveUser(next); }).then((remove) => {
      if (disposed) remove();
      else unsubscribe = remove;
    }).catch(() => {
      if (disposed) return;
      setReady(true);
      setSnapshot((current) => ({ ...current, error: "unavailable" }));
    });
    const refresh = () => {
      if (document.visibilityState === "visible" && navigator.onLine) void store.current?.sync();
    };
    const otherTab = (event: StorageEvent) => {
      const uid = store.current?.uid;
      if (uid && event.key === exitKey(uid) && event.newValue === "erasure_pending") return recoverDeletion(uid);
      if (uid && event.key === exitKey(uid) && (event.newValue === "signOut" || event.newValue === "deleted")) {
        clearAccount();
        setSnapshot(guestSnapshot());
        setExit({ reason: event.newValue, busy: false });
      }
      if (event.key === store.current?.key) store.current.checkOtherTab();
    };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("storage", otherTab);
    let stopNative: (() => void) | undefined;
    startNativeApp(() => {
      if (navigator.onLine) void store.current?.sync();
    }).then((stop) => {
      if (disposed) stop();
      else stopNative = stop;
    }).catch(() => undefined);
    return () => {
      alive.current = false;
      disposed = true;
      unsubscribe?.();
      store.current?.close();
      store.current = null;
      stopNative?.();
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("storage", otherTab);
    };
  }, []);

  function updateLibrary(next: Library): boolean {
    if ((identity.current?.uid ?? null) !== (user?.uid ?? null)) return false;
    if (store.current) return store.current.update(next);
    if (identity.current) return false;
    const saved = saveLibrary(next);
    setSnapshot({ library: hydrateLibrary(next), status: "local", code: null, error: saved ? null : "storage", pendingCount: 0, saved });
    return saved;
  }

  function replaceLibrary(next: Library): boolean {
    if ((identity.current?.uid ?? null) !== (user?.uid ?? null)) return false;
    if (store.current) return store.current.update(next, true);
    if (identity.current) return false;
    if (!saveLibrary(next)) return false;
    setSnapshot({ library: hydrateLibrary(next), status: "local", code: null, error: null, pendingCount: 0, saved: true });
    return true;
  }

  async function signOut() {
    if (user) await endSession(user.uid, exit?.reason ?? "signOut");
  }

  async function deleteAccount(password: string) {
    const uid = user?.uid;
    if (!uid || identity.current?.uid !== uid) throw new Error("Sign in first");
    await reauthenticate(password);
    try {
      await accountRequest<void>("/v1/me", { method: "DELETE", userId: uid });
    } catch (error) {
      if (error instanceof AccountError && error.code === "erasure_pending") recoverDeletion(uid);
      throw error;
    }
    await endSession(uid, "deleted");
  }

  const guest = readLibrary(false);
  return {
    enabled: accountsEnabled, ready, user, library: snapshot.library,
    syncStatus: snapshot.status, errorCode: snapshot.error, profileCode: snapshot.code,
    pendingCount: snapshot.pendingCount, saved: snapshot.saved, updateLibrary, replaceLibrary,
    hasGuestLibrary: !!(guest.ranked.length || guest.watchlist.length || Object.keys(guest.notes).length || guest.services?.length),
    signIn: (email: string, password: string) => login(email, password),
    createAccount: async (email: string, password: string) => {
      const uid = await login(email, password, true);
      await sendVerification(uid);
    },
    resetPassword: (email: string) => passwordEmail(email, language),
    delivery: delivery?.uid === user?.uid ? delivery : null,
    sendVerification: () => user && !user.emailVerified ? sendVerification(user.uid) : undefined,
    refreshVerification: async () => { receiveUser(await refreshUser()); await store.current?.sync(); },
    retrySync: async () => { await store.current?.sync(); },
    importGuestLibrary: async () => {
      if (!store.current || !store.current.getSnapshot().code) throw new Error("Connect first");
      if (!store.current.update(readLibrary(), true)) throw Object.assign(new Error("storage"), { code: "storage" });
      await store.current.sync();
    },
    resolveConflict: async (choice: "cloud" | "device") => { await store.current?.resolve(choice); },
    exit, signOut, deleteAccount,
  };
}

const AccountContext = createContext<ReturnType<typeof useAccountController> | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const account = useAccountController();
  const { language, t } = useLocale();
  const labels = accountMessages[language];
  if (account.exit) return <main className="view profile">
    <h1>{labels[account.exit.reason]}</h1>
    {account.exit.busy ? <p role="status">{labels.busy}</p> : <>
      <p role="alert">{labels.signOutFailed}</p>
      <button className="button primary" onClick={account.signOut}>{t("retry")}</button>
    </>}
  </main>;
  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("Account provider missing");
  return account;
}
