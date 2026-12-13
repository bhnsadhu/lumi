import type { Auth, User } from "firebase/auth";
import { accountConfig, accountsEnabled } from "./account-config";

let instance: Promise<Auth> | undefined;

export function authentication(): Promise<Auth> {
  if (!accountsEnabled) return Promise.reject(new Error("Accounts are unavailable"));
  instance ??= Promise.all([import("firebase/app"), import("firebase/auth")]).then(([app, auth]) => {
    const project = app.getApps().find((item) => item.name === "lumi") ??
      app.initializeApp(accountConfig.firebase, "lumi");
    return auth.initializeAuth(project, {
      persistence: [auth.indexedDBLocalPersistence, auth.browserLocalPersistence],
    });
  });
  return instance;
}

export async function observeAccount(next: (user: User | null) => void): Promise<() => void> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  return sdk.onAuthStateChanged(auth, next);
}

export async function login(email: string, password: string, create = false): Promise<void> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  if (create) await sdk.createUserWithEmailAndPassword(auth, email.trim(), password);
  else await sdk.signInWithEmailAndPassword(auth, email.trim(), password);
}

export async function verificationEmail(language: string): Promise<void> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  if (!auth.currentUser) throw new Error("Sign in first");
  auth.languageCode = language;
  await sdk.sendEmailVerification(auth.currentUser);
}

export async function passwordEmail(email: string, language: string): Promise<void> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  auth.languageCode = language;
  await sdk.sendPasswordResetEmail(auth, email.trim());
}

export async function refreshUser(): Promise<User | null> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  if (auth.currentUser) {
    await sdk.reload(auth.currentUser);
    await auth.currentUser.getIdToken(true);
  }
  return auth.currentUser;
}

export async function reauthenticate(password: string): Promise<void> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  const user = auth.currentUser;
  if (!user?.email) throw new Error("Sign in first");
  await sdk.reauthenticateWithCredential(user, sdk.EmailAuthProvider.credential(user.email, password));
  await user.getIdToken(true);
}

export async function logout(uid: string): Promise<User | null> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  if (auth.currentUser?.uid === uid) await sdk.signOut(auth);
  return auth.currentUser;
}

export async function identityToken(expectedUser?: string): Promise<string> {
  const auth = await authentication();
  if (!auth.currentUser || (expectedUser && auth.currentUser.uid !== expectedUser)) {
    throw Object.assign(new Error("Sign in first"), { code: "unauthorized" });
  }
  return auth.currentUser.getIdToken();
}
