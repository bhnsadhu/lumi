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

export async function login(email: string, password: string, create = false): Promise<string> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  const signIn = create ? sdk.createUserWithEmailAndPassword : sdk.signInWithEmailAndPassword;
  const credential = await signIn(auth, email.trim(), password);
  return credential.user.uid;
}

export async function verificationEmail(language: string, uid: string): Promise<void> {
  const [auth, sdk] = await Promise.all([authentication(), import("firebase/auth")]);
  const user = auth.currentUser;
  if (!user || user.uid !== uid || user.emailVerified) throw new Error("Account changed");
  auth.languageCode = language;
  await sdk.sendEmailVerification(user);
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

export async function identityToken(expectedUser?: string, forceRefresh = false): Promise<string> {
  const auth = await authentication();
  const user = auth.currentUser;
  if (!user || (expectedUser && user.uid !== expectedUser)) {
    throw Object.assign(new Error("Sign in first"), { code: "unauthorized" });
  }
  const token = await user.getIdToken(forceRefresh);
  if (auth.currentUser?.uid !== user.uid) {
    throw Object.assign(new Error("Account changed"), { code: "unauthorized" });
  }
  return token;
}
