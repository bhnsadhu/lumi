import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import type { Account as ServerAccount } from "../../backend/contracts";
import { useLocale } from "./i18n";
import { accountsEnabled } from "./account-config";
import { accountRequest } from "./account-api";
import { login, logout, observeAccount, passwordEmail, reauthenticate, refreshUser, verificationEmail } from "./account-auth";
import { AccountSync, type SyncSnapshot } from "./account-sync";
import { hydrateLibrary, readLibrary, saveLibrary, type Library } from "./library";
import { clearRegisteredMovies } from "./movies";
import { clearMovieSearchCache } from "./movie-search";

type Viewer = { uid: string; email: string; emailVerified: boolean };
const guestSnapshot = (): SyncSnapshot => ({
  library: readLibrary(), status: "local", code: null, error: null, pendingCount: 0, saved: true,
});

function useAccountController() {
  const { language } = useLocale();
  const [user, setUser] = useState<Viewer | null>(null);
  const [ready, setReady] = useState(!accountsEnabled);
  const [snapshot, setSnapshot] = useState<SyncSnapshot>(guestSnapshot);
  const store = useRef<AccountSync | null>(null);
  const identity = useRef<User | null>(null);
  const alive = useRef(true);

  function receiveUser(next: User | null) {
    if (!alive.current) return;
    identity.current = next;
    setUser(next ? { uid: next.uid, email: next.email ?? "", emailVerified: next.emailVerified } : null);
    setReady(true);
    if (next?.uid === store.current?.uid) return;
    store.current?.close();
    store.current = null;
    clearRegisteredMovies();
    clearMovieSearchCache();
    if (!next) { setSnapshot(guestSnapshot()); return; }
    const uid = next.uid;
    const local = new AccountSync(uid, {
      get: (signal) => accountRequest<ServerAccount>("/v1/me", { signal, userId: uid }),
      send: (body, signal) => accountRequest<ServerAccount>("/v1/sync", { method: "POST", body, signal, userId: uid }),
    }, {
      getItem: (key) => localStorage.getItem(key),
      setItem: (key, value) => localStorage.setItem(key, value),
      removeItem: (key) => localStorage.removeItem(key),
    });
    store.current = local;
    local.subscribe(() => {
      if (alive.current && store.current === local) {
        const snapshot = local.getSnapshot();
        setSnapshot(snapshot);
        if (snapshot.error === "unauthorized") {
          local.close();
          try { local.clear(true); } catch { /* Revocation still ends the visible session. */ }
          receiveUser(null);
          void logout();
        }
      }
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
      if (event.key === store.current?.key) store.current.checkOtherTab();
    };
    window.addEventListener("online", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("storage", otherTab);
    const interval = setInterval(refresh, 60_000);
    return () => {
      alive.current = false;
      disposed = true;
      unsubscribe?.();
      store.current?.close();
      store.current = null;
      clearInterval(interval);
      window.removeEventListener("online", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("storage", otherTab);
    };
  }, []);

  function updateLibrary(next: Library): boolean {
    if ((identity.current?.uid ?? null) !== (user?.uid ?? null)) return false;
    if (store.current) return store.current.update(next);
    const saved = saveLibrary(next);
    setSnapshot({ library: hydrateLibrary(next), status: "local", code: null, error: saved ? null : "storage", pendingCount: 0, saved });
    return saved;
  }

  function replaceLibrary(next: Library): boolean {
    if ((identity.current?.uid ?? null) !== (user?.uid ?? null)) return false;
    if (store.current) return store.current.update(next, true);
    if (!saveLibrary(next)) return false;
    setSnapshot({ library: hydrateLibrary(next), status: "local", code: null, error: null, pendingCount: 0, saved: true });
    return true;
  }

  async function signOut() {
    const current = store.current;
    const uid = identity.current?.uid;
    current?.close();
    try { current?.clear(true); }
    finally {
      if (identity.current?.uid === uid) {
        try { await logout(); }
        finally { if (identity.current?.uid === uid || !identity.current) receiveUser(null); }
      }
    }
  }

  async function deleteAccount(password: string) {
    const current = store.current;
    const uid = identity.current?.uid;
    if (!uid) throw new Error("Sign in first");
    await reauthenticate(password);
    await accountRequest<void>("/v1/me", { method: "DELETE", userId: uid });
    current?.close();
    try { current?.clear(true); }
    finally {
      if (identity.current?.uid === uid) {
        try { await logout(); }
        finally { if (identity.current?.uid === uid || !identity.current) receiveUser(null); }
      }
    }
  }

  const guest = readLibrary(false);
  return {
    enabled: accountsEnabled, ready, user, library: snapshot.library,
    syncStatus: snapshot.status, errorCode: snapshot.error, profileCode: snapshot.code,
    pendingCount: snapshot.pendingCount, saved: snapshot.saved, updateLibrary, replaceLibrary,
    hasGuestLibrary: !!(guest.ranked.length || guest.watchlist.length || Object.keys(guest.notes).length || guest.services?.length),
    signIn: (email: string, password: string) => login(email, password),
    createAccount: async (email: string, password: string) => {
      await login(email, password, true);
      await verificationEmail(language);
    },
    resetPassword: (email: string) => passwordEmail(email, language),
    sendVerification: () => verificationEmail(language),
    refreshVerification: async () => { receiveUser(await refreshUser()); await store.current?.sync(); },
    retrySync: async () => { await store.current?.sync(); },
    importGuestLibrary: async () => {
      if (!store.current || !store.current.getSnapshot().code) throw new Error("Connect first");
      if (!store.current.update(readLibrary(), true)) throw Object.assign(new Error("storage"), { code: "storage" });
      await store.current.sync();
    },
    resolveConflict: async (choice: "cloud" | "device") => { await store.current?.resolve(choice); },
    signOut, deleteAccount,
  };
}

const AccountContext = createContext<ReturnType<typeof useAccountController> | null>(null);

export function AccountProvider({ children }: { children: ReactNode }) {
  const account = useAccountController();
  return <AccountContext.Provider value={account}>{children}</AccountContext.Provider>;
}

export function useAccount() {
  const account = useContext(AccountContext);
  if (!account) throw new Error("Account provider missing");
  return account;
}
