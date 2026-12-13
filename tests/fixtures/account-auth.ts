type Viewer = { uid: string; email: string; emailVerified: boolean };
const session = "fixture-session";
let viewer: Viewer | null = JSON.parse(sessionStorage.getItem(session) || "null");
const listeners = new Set<(user: Viewer | null) => void>();

function fail(code: string): never {
  throw Object.assign(new Error("Internal provider error"), { code });
}

function save(user: Viewer | null) {
  viewer = user;
  if (user) sessionStorage.setItem(session, JSON.stringify(user));
  else sessionStorage.removeItem(session);
  listeners.forEach((receive) => receive(user));
}

export async function observeAccount(receive: (user: Viewer | null) => void) {
  listeners.add(receive);
  const change = (event: StorageEvent) => {
    if (event.key === session) save(event.newValue ? JSON.parse(event.newValue) : null);
  };
  window.addEventListener("storage", change);
  receive(viewer);
  return () => {
    listeners.delete(receive);
    window.removeEventListener("storage", change);
  };
}

export async function login(email: string, password: string, create = false) {
  if (create && password.length < 6) fail("auth/weak-password");
  if (password !== "example") fail("auth/invalid-credential");
  save({ uid: "fixture", email, emailVerified: !create });
  return "fixture";
}

export async function passwordEmail(email: string) {
  if (email.startsWith("unknown")) fail("auth/user-not-found");
}

export async function verificationEmail(language: string, uid: string) {
  if (!viewer || viewer.uid !== uid || viewer.emailVerified) fail("unauthorized");
  const sent = JSON.parse(sessionStorage.getItem("fixture-verifications") ?? "[]");
  sessionStorage.setItem("fixture-verifications", JSON.stringify([...sent, language]));
  const error = sessionStorage.getItem("fixture-verification-error");
  if (sessionStorage.getItem("fixture-verification-hold")) {
    await new Promise<void>((resolve) => window.addEventListener("finish-verification", () => resolve(), { once: true }));
  }
  if (error) fail(error);
}

export async function refreshUser() {
  if (viewer) {
    viewer.emailVerified = true;
    sessionStorage.setItem(session, JSON.stringify(viewer));
  }
  return viewer;
}

export async function reauthenticate(password: string) {
  if (!viewer || password !== "example") fail("auth/wrong-password");
}

export async function identityToken(expected?: string) {
  if (!viewer || (expected && expected !== viewer.uid)) fail("unauthorized");
  if (sessionStorage.getItem("fixture-token-offline")) fail("auth/network-request-failed");
  const count = sessionStorage.getItem("fixture-count-tokens");
  if (count !== null) {
    sessionStorage.setItem("fixture-count-tokens", String(Number(count) + 1));
    return viewer.uid + "-token-" + count;
  }
  return viewer.uid + "-token";
}

export async function logout(uid: string) {
  if (viewer?.uid === uid) {
    if (sessionStorage.getItem("fixture-reject-logout")) fail("auth/internal-error");
    save(null);
  }
  return viewer;
}
