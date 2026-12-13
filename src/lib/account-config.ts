const env = import.meta.env;

function apiOrigin(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash) return null;
    if (url.protocol !== "https:" && !(env.DEV && url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname))) return null;
    return url.href.replace(/\/$/, "");
  } catch { return null; }
}

export const accountConfig = {
  api: apiOrigin(env.VITE_LUMI_API_URL),
  firebase: {
    apiKey: env.VITE_FIREBASE_API_KEY as string | undefined,
    projectId: env.VITE_FIREBASE_PROJECT_ID as string | undefined,
    appId: env.VITE_FIREBASE_APP_ID as string | undefined,
  },
};

export const accountsEnabled = !!(accountConfig.api && accountConfig.firebase.apiKey &&
  accountConfig.firebase.projectId && accountConfig.firebase.appId);
