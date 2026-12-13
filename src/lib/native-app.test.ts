import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nativeInviteHash, startNativeApp } from "./native-app";

const bridge = vi.hoisted(() => ({
  native: vi.fn(),
  addListener: vi.fn(),
  getLaunchUrl: vi.fn(),
}));

vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: bridge.native } }));
vi.mock("@capacitor/app", () => ({ App: bridge }));

const code = "0123456789abcdef";
const link = "com.bhanusadhu.lumi://friends/" + code;
const target = "#friends/user/" + code;

describe("native invitations", () => {
  it("routes a complete friend code to the review screen", () => {
    expect(nativeInviteHash(link)).toBe(target);
    expect(nativeInviteHash(link.toUpperCase())).toBe(target);
  });

  it("rejects other origins, malformed codes and extra URL data", () => {
    for (const value of [
      "", "https://lumi.bhanusadhu.com/" + target, target, "lumi://friends/" + code,
      link.replace("friends", "profile"), link.replace("friends", "user@friends"),
      link.replace("friends", "friends:3000"), link.replace("friends", "friends.example"),
      link.replace("friends", "friends/a/.."), link.replace("0", "%30"),
      link.replace("0", "G"), link.slice(0, -1), link + "0", " " + link, link + "\n",
      link + "/", link + "/accept", link + "?", link + "?action=follow", link + "#", link + "#other",
    ]) {
      expect(nativeInviteHash(value), value).toBeNull();
    }
  });
});

describe("native app lifecycle", () => {
  let receive: (event: { url: string }) => void;
  let state: (event: { isActive: boolean }) => void;
  const removeURL = vi.fn();
  const removeState = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.stubGlobal("location", { hash: "#discover" });
    bridge.native.mockReturnValue(true);
    bridge.getLaunchUrl.mockResolvedValue(undefined);
    bridge.addListener.mockImplementation((name, callback) => {
      if (name === "appUrlOpen") {
        receive = callback;
        return Promise.resolve({ remove: removeURL });
      }
      if (name === "appStateChange") {
        state = callback;
        return Promise.resolve({ remove: removeState });
      }
      throw new Error("Unexpected native event");
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("leaves ordinary web links and focus handling alone", async () => {
    bridge.native.mockReturnValue(false);
    location.hash = "#friends/arrival";
    const stop = await startNativeApp(vi.fn());
    stop();
    expect(location.hash).toBe("#friends/arrival");
    expect(bridge.addListener).not.toHaveBeenCalled();
    expect(bridge.getLaunchUrl).not.toHaveBeenCalled();
  });

  it("accepts cold and warm invitations and only refreshes on activation", async () => {
    const refresh = vi.fn();
    bridge.getLaunchUrl.mockResolvedValue({ url: link });
    const stop = await startNativeApp(refresh);
    expect(location.hash).toBe(target);
    receive({ url: link + "?send=1" });
    expect(location.hash).toBe(target);
    receive({ url: link.replace(code, "abcde0123456789a") });
    expect(location.hash).toBe("#friends/user/abcde0123456789a");
    state({ isActive: false });
    expect(refresh).not.toHaveBeenCalled();
    state({ isActive: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
    stop();
    receive({ url: link });
    state({ isActive: true });
    expect(location.hash).toBe("#friends/user/abcde0123456789a");
    expect(refresh).toHaveBeenCalledTimes(1);
    await Promise.resolve();
    expect(removeURL).toHaveBeenCalledTimes(1);
    expect(removeState).toHaveBeenCalledTimes(1);
  });

  it("protects a newer event from a late launch response", async () => {
    let finish!: (result: { url: string }) => void;
    const pending = new Promise((resolve) => { finish = resolve; });
    bridge.getLaunchUrl.mockReturnValue(pending);
    const stop = await startNativeApp(vi.fn());
    receive({ url: link });
    finish({ url: link.replace(code, "abcdefabcdefabcd") });
    await pending;
    expect(location.hash).toBe(target);
    stop();
  });

  it("removes handles that arrive after teardown and ignores a late launch", async () => {
    let launch!: (result: { url: string }) => void;
    let attach!: (result: { remove: () => void }) => void;
    const pending = new Promise((resolve) => { launch = resolve; });
    const handle = new Promise((resolve) => { attach = resolve; });
    bridge.getLaunchUrl.mockReturnValue(pending);
    bridge.addListener.mockReturnValueOnce(handle);
    const stop = await startNativeApp(vi.fn());
    stop();
    launch({ url: link });
    attach({ remove: removeURL });
    await Promise.all([pending, handle]);
    expect(location.hash).toBe("#discover");
    expect(removeURL).toHaveBeenCalledTimes(1);
    expect(removeState).toHaveBeenCalledTimes(1);
  });

  it("keeps activation usable if URL services are unavailable", async () => {
    bridge.addListener.mockRejectedValueOnce(new Error("No URL listener"));
    bridge.getLaunchUrl.mockRejectedValue(new Error("No launch URL"));
    const refresh = vi.fn();
    const stop = await startNativeApp(refresh);
    state({ isActive: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(location.hash).toBe("#discover");
    stop();
    await Promise.resolve();
    expect(removeState).toHaveBeenCalledTimes(1);
  });
});
