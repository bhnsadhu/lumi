import { beforeEach, describe, expect, it, vi } from "vitest";
import { login, verificationEmail } from "./account-auth";

const fixture = vi.hoisted(() => ({
  auth: {
    currentUser: null as { uid: string; emailVerified: boolean } | null,
    languageCode: "",
  },
  create: vi.fn(),
  send: vi.fn(),
}));

vi.mock("./account-config", () => ({
  accountsEnabled: true, accountConfig: { firebase: {} },
}));
vi.mock("firebase/app", () => ({ getApps: () => [{ name: "lumi" }] }));
vi.mock("firebase/auth", () => ({
  initializeAuth: () => fixture.auth, indexedDBLocalPersistence: {}, browserLocalPersistence: {},
  createUserWithEmailAndPassword: fixture.create,
  sendEmailVerification: fixture.send,
}));

describe("verification delivery", () => {
  beforeEach(() => {
    fixture.create.mockReset();
    fixture.send.mockReset();
    fixture.auth.currentUser = { uid: "first", emailVerified: false };
    fixture.auth.languageCode = "";
  });

  it("uses the signup credential and sends once in the requested language", async () => {
    fixture.create.mockResolvedValue({ user: fixture.auth.currentUser });
    const uid = await login("first@example.invalid", "example", true);
    expect(uid).toBe("first");
    expect(fixture.send).not.toHaveBeenCalled();
    await verificationEmail("fr", uid);
    expect(fixture.auth.languageCode).toBe("fr");
    expect(fixture.send).toHaveBeenCalledExactlyOnceWith(fixture.auth.currentUser);
  });

  it.each([null, { uid: "other", emailVerified: false }, { uid: "first", emailVerified: true }])(
    "does not send if the session ends, switches or verifies while loading the provider",
    async (next) => {
      const sending = verificationEmail("es", "first");
      fixture.auth.currentUser = next;
      await expect(sending).rejects.toThrow("Account changed");
      expect(fixture.send).not.toHaveBeenCalled();
    },
  );
});
