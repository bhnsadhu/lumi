import { Capacitor } from "@capacitor/core";

export function nativeInviteHash(url: string): string | null {
  // Match the entire input before a URL parser can normalize dots or escapes.
  const invite = /^com\.bhanusadhu\.lumi:\/\/friends\/([a-f0-9]{16})$/i.exec(url);
  return invite ? "#friends/user/" + invite[1].toLowerCase() : null;
}

export async function startNativeApp(onActive: () => void): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => {};
  const { App } = await import("@capacitor/app");
  let stopped = false;
  let receivedInvite = false;

  function openInvite(url: string) {
    if (stopped) return;
    const hash = nativeInviteHash(url);
    if (!hash) return;
    receivedInvite = true;
    // The existing hash router checks unsaved edits and shows the invitation.
    if (location.hash !== hash) location.hash = hash;
  }

  const listeners = [
    App.addListener("appUrlOpen", ({ url }) => openInvite(url)),
    App.addListener("appStateChange", ({ isActive }) => {
      if (!stopped && isActive) onActive();
    }),
  ].map((listener) => listener.catch(() => undefined));

  // iOS can also send the launch URL as an event. Never replace a newer invite.
  void App.getLaunchUrl().then((launch) => {
    if (!receivedInvite && launch) openInvite(launch.url);
  }).catch(() => undefined);

  return () => {
    if (stopped) return;
    stopped = true;
    // A component can unmount before the bridge returns either handle.
    for (const listener of listeners) {
      void listener.then((handle) => handle?.remove()).catch(() => undefined);
    }
  };
}
