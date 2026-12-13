import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Account, FriendAction, Friends, Report, SyncRequest } from "../backend/contracts";
import { accountMessages } from "../src/lib/account-messages";
import { english } from "../src/lib/messages";
import { spanish } from "../src/lib/messages.es";
import { french } from "../src/lib/messages.fr";

type Failure = "conflict" | "invalid" | "too_large" | "offline";
const cache = "lumi-account-v1:fixture";
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

async function openProfile(page: Page, failure?: Failure) {
  const service = {
    reads: 0, deletions: 0, writes: 0, failure,
    account: {
      revision: 1, profile: { code: "0123456789abcdef" },
      library: { ranked: [], reactions: {}, watchlist: [], notes: {}, likes: [], following: [] },
    } as Account,
  };
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === "http://127.0.0.1:4198") return route.continue();
    if (url.origin !== "https://account.example.invalid") return route.abort();
    const headers = { "Access-Control-Allow-Origin": "*" };
    if (request.headers().authorization !== "Bearer fixture-token") {
      return route.fulfill({ status: 401, headers, json: { error: "unauthorized" } });
    }
    if (url.pathname === "/v1/me" && request.method() === "DELETE") {
      service.deletions++;
      return route.fulfill({ status: 204, headers });
    }
    if (url.pathname === "/v1/me") service.reads++;
    else if (url.pathname === "/v1/sync") {
      service.writes++;
      if (service.failure === "offline") return route.abort();
      if (service.failure) {
        const error = service.failure;
        service.failure = undefined;
        return route.fulfill({ status: { conflict: 409, invalid: 400, too_large: 413 }[error], headers, json: { error } });
      }
      const patch: SyncRequest = request.postDataJSON();
      for (const op of patch.operations) {
        if (op.kind === "replace") service.account.library = op.library;
        else if (op.kind === "save" && op.saved) service.account.library.watchlist.push(op.id);
        else if (op.kind === "note" && op.text) service.account.library.notes[op.id] = op.text;
        else throw new Error("Unexpected fixture operation " + op.kind);
      }
      service.account.revision++;
    } else return route.fulfill({ status: 404, headers, json: { error: "not_found" } });
    return route.fulfill({ json: service.account, headers });
  });
  await page.goto("/#profile");
  return service;
}

async function checkSheet(page: Page) {
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  const faults = await sheet.evaluate((dialog) => {
    const issues: string[] = [];
    for (const field of dialog.querySelectorAll("input:not([hidden])")) {
      if (parseFloat(getComputedStyle(field).fontSize) < 16) issues.push("small input");
    }
    for (const control of dialog.querySelectorAll("button, a")) {
      if (control.clientHeight < 44 || control.clientWidth < 44) issues.push("small target");
    }
    for (const region of dialog.querySelectorAll(".dialog-body, .dialog-header")) {
      if (region.scrollWidth > region.clientWidth + 1) issues.push("horizontal overflow");
    }
    return issues;
  });
  expect(faults).toEqual([]);
}

async function openAccountSheet(page: Page, action: string) {
  await button(page, action).tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // WebKit can focus and scroll an input while its sheet is still sliding in.
  // Wait for the actual sheet animation, including the no-motion case.
  await dialog.evaluate(async (sheet) => {
    await Promise.all(sheet.getAnimations().map((animation) => animation.finished));
  });
  return dialog;
}

async function submitCredentials(page: Page, m: typeof accountMessages.en, action: "signIn" | "signUp") {
  const dialog = await openAccountSheet(page, m[action]);
  await dialog.getByLabel(m.email, { exact: true }).fill("tester@example.invalid");
  await dialog.getByLabel(m.password, { exact: true }).fill("example");
  await dialog.getByRole("button", { name: m[action], exact: true }).tap();
  await expect(dialog).toBeHidden();
}

async function signIn(page: Page) {
  const m = accountMessages.en;
  await submitCredentials(page, m, "signIn");
  await expect(page.getByText(m.synced)).toBeVisible();
}

async function refreshAccount(page: Page, account: Account) {
  account.revision++;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect.poll(() => page.evaluate(key =>
    JSON.parse(localStorage.getItem(key) || "{}").base?.revision, cache)).toBe(account.revision);
}

async function signupWithDelayedEmail(page: Page, language: keyof typeof accountMessages = "en") {
  const m = accountMessages[language];
  await page.evaluate(() => {
    sessionStorage.setItem("fixture-verification-hold", "1");
    sessionStorage.setItem("fixture-verification-error", "auth/network-request-failed");
  });
  await submitCredentials(page, m, "signUp");
  await expect(page.getByText(m.sending)).toBeVisible();
  await expect(button(page, m.resend)).toBeDisabled();
}

const verifications = (page: Page) => page.evaluate(() =>
  JSON.parse(sessionStorage.getItem("fixture-verifications") ?? "[]"));

test("a late signup email response cannot cross accounts", async ({ page }) => {
  const m = accountMessages.en;
  const service = await openProfile(page);
  await signupWithDelayedEmail(page);
  await page.route("https://account.example.invalid/v1/me", (route) => route.fulfill({
    headers: { "Access-Control-Allow-Origin": "*" }, json: service.account,
  }));
  await page.evaluate(() => {
    window.dispatchEvent(new StorageEvent("storage", {
      key: "fixture-session",
      newValue: JSON.stringify({ uid: "second", email: "second@example.invalid", emailVerified: false }),
    }));
    window.dispatchEvent(new Event("finish-verification"));
  });
  await expect(page.getByText("second@example.invalid")).toBeVisible();
  await expect(page.getByText(m.verifyInfo)).toBeVisible();
  await expect(page.getByText(m.sendFailed)).toHaveCount(0);
  expect(await verifications(page)).toEqual(["en"]);
});

test("a throttled verification request leaves the account signed in and never retries automatically", async ({ page }) => {
  const m = accountMessages.en;
  await page.clock.install();
  await openProfile(page);
  await page.evaluate(() => sessionStorage.setItem("fixture-verification-error", "auth/too-many-requests"));
  await submitCredentials(page, m, "signUp");
  await expect(page.getByRole("alert")).toContainText(m.tooMany);
  await expect(button(page, m.resend)).toBeDisabled();
  await expect(button(page, m.checkEmail)).toBeEnabled();
  await page.clock.fastForward(61_000);
  await expect(button(page, m.resend)).toBeEnabled();
  expect(await verifications(page)).toEqual(["en"]);
  await page.reload();
  await expect(page.getByText(m.verifyInfo)).toBeVisible();
  expect(await verifications(page)).toEqual(["en"]);
});

test("an invitation survives sign-in and opens the installed iPhone app only on request", async ({ page }) => {
  await openProfile(page);
  const code = "aabbccddeeff0011";
  const friends: Friends = { incoming: [], outgoing: [], following: [], followers: [], blocked: [] };
  await page.route("https://account.example.invalid/v1/friends", async (route) => {
    if (route.request().method() === "POST") {
      const action: FriendAction = route.request().postDataJSON();
      expect(action).toEqual({ action: "request", code });
      friends.outgoing.push(code);
    }
    await route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: friends });
  });
  await page.goto("/#friends/user/" + code);
  await expect(page.getByRole("link", { name: "Open Lumi on iPhone" })).toHaveAttribute("href", "com.bhanusadhu.lumi://friends/" + code);
  await page.getByRole("link", { name: accountMessages.en.signIn, exact: true }).tap();
  await expect(page).toHaveURL(new RegExp("#profile/invite/" + code + "$"));
  await signIn(page);
  await expect(page.getByRole("heading", { name: "Your movie invitation" })).toBeVisible();
  await page.getByRole("link", { name: "View invitation", exact: true }).tap();
  await button(page, "Send request").tap();
  await expect(page.getByText("Request sent", { exact: true }).first()).toBeVisible();
  await page.goto("/#profile");
  await expect(page.getByRole("heading", { name: "Your movie invitation" })).toHaveCount(0);
});

for (const [lang, text] of Object.entries({ en: english, es: spanish, fr: french })) {
  test.describe(lang + " account", () => {
    test.use({ locale: lang });
    test("signup email failure survives navigation and an explicit resend recovers", async ({ page }) => {
      const language = lang as keyof typeof accountMessages;
      const m = accountMessages[language];
      await page.clock.install();
      await openProfile(page);
      await signupWithDelayedEmail(page, language);
      await page.goto("/#discover");
      await page.evaluate(() => {
        sessionStorage.removeItem("fixture-verification-hold");
        sessionStorage.removeItem("fixture-verification-error");
        window.dispatchEvent(new Event("finish-verification"));
      });
      await page.goto("/#profile");
      await expect(page.getByText("tester@example.invalid")).toBeVisible();
      await expect(page.getByRole("alert")).toHaveText(m.sendFailed);
      await expect(page.getByText(m.signupFailed)).toHaveCount(0);
      expect(await verifications(page)).toEqual([lang]);
      await button(page, m.resend).tap();
      await expect(page.getByText(m.resent)).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
      await expect(button(page, m.resend)).toBeDisabled();
      await page.clock.fastForward(61_000);
      await expect(button(page, m.resend)).toBeEnabled();
      expect(await verifications(page)).toEqual([lang, lang]);
      await button(page, m.checkEmail).tap();
      await expect(button(page, m.resend)).toHaveCount(0);
    });

    test("create, verify, resolve a guest import conflict, sign out and delete", async ({ page }) => {
      const m = accountMessages[lang as keyof typeof accountMessages];
      const tap = (name: string) => button(page, name).tap();
      const service = await openProfile(page, "conflict");
      await page.goto("/#discover");
      await tap(text.saveTitle.replace("{movie}", "Interstellar"));
      await page.goto("/#profile");
      await openAccountSheet(page, m.signIn);
      await checkSheet(page);
      const email = page.getByLabel(m.email, { exact: true });
      const password = page.getByLabel(m.password, { exact: true });
      await email.fill("unknown@example.invalid");
      await password.fill("wrong");
      await tap(m.signIn);
      await expect(page.getByRole("alert")).toHaveText(m.invalidLogin);
      await tap(m.forgot);
      await expect(email).toHaveValue("unknown@example.invalid");
      await tap(m.resetAction);
      await expect(page.getByText(m.resetSent)).toBeVisible();
      await tap(m.signIn);
      await tap(m.signUp);
      await email.fill("tester@example.invalid");
      await password.fill("short");
      await tap(m.signUp);
      await expect(page.getByRole("alert")).toHaveText(m.weakPassword);
      await password.fill("example");
      await tap(m.showPassword);
      await expect(password).toHaveAttribute("type", "text");
      await tap(m.hidePassword);
      await tap(m.signUp);
      await expect(page.getByText(m.synced)).toBeVisible();
      await expect(page.getByText(m.resent)).toBeVisible();
      await expect(button(page, m.resend)).toBeDisabled();
      expect(await verifications(page)).toEqual([lang]);
      const reads = service.reads;
      await tap(m.checkEmail);
      await expect.poll(() => service.reads).toBeGreaterThan(reads);
      await expect(button(page, m.resend)).toHaveCount(0);
      expect(service.writes).toBe(0);
      await tap(m.importGuest);
      await checkSheet(page);
      expect(service.writes).toBe(0);
      await tap(m.importGuest);
      await tap(m.useCloud);
      await expect(page.getByText(m.useCloudInfo)).toBeVisible();
      await tap(text.cancel);
      await tap(m.useLocal);
      await tap(m.useLocal);
      await expect(page.getByText(m.synced)).toBeVisible();
      expect(service.account.library.watchlist).toEqual(["interstellar"]);
      await page.reload();
      await expect(page.getByText(m.synced)).toBeVisible();
      await tap(m.signOut);
      await tap(m.signOut);
      await expect(button(page, m.signIn)).toBeVisible();
      expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lumi-library-v1")!).watchlist))
        .toEqual(["interstellar"]);
      await submitCredentials(page, m, "signIn");
      await openAccountSheet(page, m.deleteAccount);
      await checkSheet(page);
      if (lang === "en") {
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
        expect(violations.filter((v) => v.impact === "serious" || v.impact === "critical")).toEqual([]);
      }
      await password.fill("wrong");
      await tap(m.deleteAction);
      await expect(page.getByRole("alert")).toHaveText(m.invalidLogin);
      expect(service.deletions).toBe(0);
      await password.fill("example");
      await tap(m.deleteAction);
      await expect(button(page, m.signUp)).toBeVisible();
      expect(service.deletions).toBe(1);
      expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
    });
  });
}

for (const code of ["invalid", "too_large", "offline"] as const) {
  test("recover a queued change after " + code, async ({ page }) => {
    const m = accountMessages.en;
    const service = await openProfile(page, code);
    await signIn(page);
    await page.goto("/#discover");
    await button(page, "Save Interstellar to watchlist").tap();
    await page.goto("/#profile");
    if (code === "offline") {
      await expect(page.getByText(m.offline)).toBeVisible();
      await button(page, m.signOut).tap();
      await expect(page.getByText(m.unsynced)).toBeVisible();
      await button(page, english.cancel).tap();
      service.failure = undefined;
      await page.evaluate(() => sessionStorage.setItem("fixture-token-offline", "true"));
      await page.reload();
      await expect(page.getByText(m.offline)).toBeVisible();
      expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).queue, cache))
        .toContainEqual(expect.objectContaining({ id: "interstellar", kind: "save" }));
      await page.evaluate(() => sessionStorage.removeItem("fixture-token-offline"));
      await button(page, english.retry).tap();
    } else {
      await expect(page.getByRole("alert")).toHaveText(code === "invalid" ? m.invalid : m.tooLarge);
      await button(page, m.useCloud).tap();
      await expect(page.getByText(m.useCloudInfo)).toBeVisible();
      await button(page, english.cancel).tap();
      expect(service.writes).toBe(1);
      const choice = code === "too_large" ? m.useCloud : m.useLocal;
      await button(page, choice).tap();
      await button(page, choice).tap();
    }
    await expect(page.getByText(m.synced)).toBeVisible();
    const expected = code === "too_large" ? [] : ["interstellar"];
    expect(service.account.library.watchlist).toEqual(expected);
    expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).library.watchlist, cache)).toEqual(expected);
  });
}

test("successful account deletion ends the session even if local removal fails", async ({ page }) => {
  const m = accountMessages.en;
  const service = await openProfile(page);
  await signIn(page);
  await page.evaluate((key) => {
    const remove = Storage.prototype.removeItem;
    Storage.prototype.removeItem = function (name) {
      if (name === key) throw new DOMException("Storage blocked", "SecurityError");
      remove.call(this, name);
    };
  }, cache);
  await openAccountSheet(page, m.deleteAccount);
  await page.getByLabel(m.password, { exact: true }).fill("example");
  await button(page, m.deleteAction).tap();
  await expect(button(page, m.signIn)).toBeVisible();
  expect(service.deletions).toBe(1);
  expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeFalsy();
  await page.reload();
  await expect(button(page, m.signIn)).toBeVisible();
  await expect(page.getByText("tester@example.invalid")).toHaveCount(0);
});

for (const action of ["signOut", "deleteAccount"] as const) {
  test("a rejected provider logout after " + action + " locks the library through reload", async ({ page }) => {
    const m = accountMessages.en;
    const service = await openProfile(page);
    service.account.library.notes.arrival = "Private note from the first account";
    await signIn(page);
    const note = page.getByText(service.account.library.notes.arrival);
    await expect(note).toBeVisible();
    await page.evaluate(() => sessionStorage.setItem("fixture-reject-logout", "true"));
    await openAccountSheet(page, m[action]);
    if (action === "deleteAccount") {
      await page.getByLabel(m.password, { exact: true }).fill("example");
      await button(page, m.deleteAction).tap();
    } else {
      await button(page, m.signOut).tap();
    }
    const failure = page.getByRole("alert");
    await expect(failure).toHaveText(m.signOutFailed);
    await expect(note).toHaveCount(0);
    await expect(button(page, m.signIn)).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
    const reads = service.reads;
    await page.reload();
    await expect(failure).toHaveText(m.signOutFailed);
    await expect(note).toHaveCount(0);
    expect(service.reads).toBe(reads);
    await page.evaluate(() => sessionStorage.removeItem("fixture-reject-logout"));
    await button(page, english.retry).tap();
    await expect(button(page, m.signIn)).toBeVisible();
    expect(service.deletions).toBe(action === "deleteAccount" ? 1 : 0);
    await page.reload();
    await expect(button(page, m.signIn)).toBeVisible();
    await expect(note).toHaveCount(0);
  });
}

test("auth changes clear only the outgoing account and keep independent guest data", async ({ page }) => {
  const m = accountMessages.en;
  const service = await openProfile(page);
  service.account.library.notes.arrival = "First private note";
  await signIn(page);
  await expect(page.getByText("First private note")).toBeVisible();
  const secondCache = "lumi-account-v1:second";
  let finishDeletion!: () => void;
  const pending = new Promise<void>((resolve) => { finishDeletion = resolve; });
  await page.route("https://account.example.invalid/v1/me", async (route) => {
    if (route.request().method() === "DELETE") {
      expect(route.request().headers().authorization).toBe("Bearer fixture-token");
      await pending;
      return route.fulfill({ status: 204, headers: { "Access-Control-Allow-Origin": "*" } });
    }
    expect(route.request().headers().authorization).toBe("Bearer second-token");
    await route.fulfill({
      headers: { "Access-Control-Allow-Origin": "*" },
      json: { revision: 1, profile: { code: "fedcba9876543210" },
        library: { ...service.account.library, notes: { arrival: "Second private note" } } },
    });
  });
  await openAccountSheet(page, m.deleteAccount);
  await page.getByLabel(m.password, { exact: true }).fill("example");
  const sent = page.waitForRequest(request => request.method() === "DELETE");
  await button(page, m.deleteAction).tap();
  await sent;
  await page.evaluate(() => {
    localStorage.setItem("lumi-library-v1", JSON.stringify({
      ranked: [], reactions: {}, notes: { arrival: "Guest note" }, watchlist: [], likes: [], following: [],
    }));
    window.dispatchEvent(new StorageEvent("storage", {
      key: "fixture-session",
      newValue: JSON.stringify({ uid: "second", email: "second@example.invalid", emailVerified: true }),
    }));
  });
  await expect(page.getByText("Second private note")).toBeVisible();
  const completed = page.waitForResponse(response => response.request().method() === "DELETE");
  finishDeletion();
  await completed;
  await expect(page.getByText("second@example.invalid")).toBeVisible();
  await expect(page.getByText("First private note")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
  expect(await page.evaluate((key) => localStorage.getItem(key), secondCache)).toContain("Second private note");
  await page.evaluate(() => window.dispatchEvent(new StorageEvent("storage", {
    key: "fixture-session", newValue: null,
  })));
  await expect(page.getByText("Guest note")).toBeVisible();
  await expect(page.getByText("Second private note")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), secondCache)).toBeNull();
});

test("a refresh updates untouched notes and asks before replacing a draft on save or close", async ({ page }) => {
  const service = await openProfile(page);
  service.account.library.notes.arrival = "First note";
  await signIn(page);
  const sheet = await openAccountSheet(page, "View Arrival First note");
  const field = sheet.getByLabel(english.privateNote);
  const refresh = async (text: string) => {
    service.account.library.notes.arrival = text;
    await refreshAccount(page, service.account);
  };
  await refresh("Updated on another device");
  await expect(field).toHaveValue("Updated on another device");
  await expect(button(page, english.saveNote)).toBeDisabled();
  await field.fill("My draft");
  await refresh("New synced version");
  await expect(field).toHaveValue("My draft");
  await button(page, english.saveNote).tap();
  await expect(sheet.getByRole("heading", { name: english.noteChanged })).toBeVisible();
  await expect(sheet.getByLabel(english.syncedNote)).toHaveValue("New synced version");
  await expect(sheet.getByLabel(english.noteDraft)).toHaveValue("My draft");
  await button(page, english.keepSynced).tap();
  await expect(field).toHaveValue("New synced version");
  expect(service.writes).toBe(0);
  await field.fill("Keep this draft");
  await refresh("Different note");
  await button(page, english.close).tap();
  await expect(sheet.getByRole("heading", { name: english.noteChanged })).toBeVisible();
  expect(service.writes).toBe(0);
  await button(page, english.keepDraft).tap();
  await expect(sheet).toBeHidden();
  await expect.poll(() => service.account.library.notes.arrival).toBe("Keep this draft");
  expect(service.writes).toBe(1);
});

test("a refresh restarts a comparison only when the rankings or reactions change", async ({ page }) => {
  const service = await openProfile(page);
  const { library } = service.account;
  library.ranked = ["arrival"];
  library.reactions.arrival = "liked";
  await signIn(page);
  await page.getByRole("link", { name: english.discover, exact: true }).tap();
  const sheet = await openAccountSheet(page, "Rank La La Land");
  await button(page, english.liked).tap();
  const opponent = sheet.getByRole("button", { name: /^I prefer Arrival/ });
  await expect(opponent).toBeVisible();

  library.notes.arrival = "Edited elsewhere";
  await refreshAccount(page, service.account);
  await expect(opponent).toBeVisible();

  library.reactions.arrival = "okay";
  await refreshAccount(page, service.account);
  await expect(sheet.getByRole("heading", { name: english.reactionPrompt })).toBeVisible();
  await button(page, english.okay).tap();
  await expect(opponent).toBeVisible();

  library.ranked = [];
  library.reactions = {};
  await refreshAccount(page, service.account);
  await expect(sheet.getByRole("heading", { name: english.reactionPrompt })).toBeVisible();
  await expect(sheet.getByRole("heading", { name: "La La Land" })).toBeVisible();
  expect(service.writes).toBe(0);
});

test("undoing a synced rank removal restores its position, reaction and viewing history only", async ({ page }) => {
  const service = await openProfile(page);
  const { library } = service.account;
  library.ranked = ["arrival", "parasite"];
  library.reactions = { arrival: "liked", parasite: "okay" };
  library.watchedOn = { arrival: "cinema" };
  library.notes.arrival = "First note";
  const edits: SyncRequest[] = [];
  await page.route("https://account.example.invalid/v1/sync", async route => {
    edits.push(route.request().postDataJSON());
    if (edits.length === 1) {
      library.ranked = ["parasite"];
      library.reactions = { parasite: "okay" };
      library.watchedOn = {};
      // A separate device edited a note before the removal was acknowledged.
      library.notes.arrival = "Newer note";
      service.account.revision = 3;
    } else {
      library.ranked = ["arrival", "parasite"];
      library.reactions.arrival = "liked";
      library.watchedOn = { arrival: "cinema" };
      service.account.revision++;
    }
    await route.fulfill({ headers: cors, json: service.account });
  });
  await signIn(page);
  await openAccountSheet(page, "View Arrival First note");
  await button(page, english.removeRanking).tap();
  await expect(page.getByText("Newer note", { exact: true })).toBeVisible();
  await button(page, english.undo).tap();
  await expect.poll(() => edits.length).toBe(2);
  expect(edits[0].operations).toEqual([{ kind: "unrank", id: "arrival" }]);
  expect(edits[1].baseRevision).toBe(3);
  expect(edits[1].operations).toEqual([
    { kind: "rank", id: "arrival", before: "parasite", reaction: "liked" },
    { kind: "watchedOn", id: "arrival", source: "cinema" },
  ]);
  await expect(page.getByText(accountMessages.en.synced)).toBeVisible();
  await expect(page.getByText("Newer note", { exact: true })).toBeVisible();
});

test("approval unlocks a friend’s ranking, reporting flags abuse and blocking ends access", async ({ page }) => {
  const service = await openProfile(page);
  const code = "abcd1234abcd1234";
  const display = "ABCD 1234 ABCD 1234";
  const friends: Friends = {
    incoming: [code], outgoing: [], following: [], followers: [], blocked: [],
  };
  const changes: FriendAction[] = [];
  const reports: Report[] = [];
  let rankingViews = 0;
  const tap = (label: string) => button(page, label).tap();
  await page.route(/^https:\/\/account\.example\.invalid\/v1\/(friends|reports)/, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = { "Access-Control-Allow-Origin": "*" };
    expect(request.headers().authorization).toBe("Bearer fixture-token");
    if (path === "/v1/reports") {
      reports.push(request.postDataJSON());
      return route.fulfill({ status: 204, headers });
    }
    if (path === "/v1/friends/" + code) {
      rankingViews++;
      expect(friends.following).toContain(code);
      return route.fulfill({ json: { code, ranked: ["arrival", "whiplash"] }, headers });
    }
    if (request.method() === "POST") {
      const change: FriendAction = request.postDataJSON();
      changes.push(change);
      if (change.action === "accept") {
        friends.incoming = [];
        friends.followers = [code];
      } else if (change.action === "request") friends.outgoing = [code];
      else if (change.action === "block") {
        friends.following = [];
        friends.followers = [];
        friends.blocked = [code];
      }
    }
    return route.fulfill({ json: friends, headers });
  });
  await signIn(page);
  await page.goto("/#friends");
  await tap("Accept");
  await expect(page.getByRole("region", { name: "Followers" })).toContainText(display);
  await page.getByLabel("Enter a friend code or link").fill(display);
  await tap("Review invitation");
  await tap("Send request");
  await expect(button(page, "Cancel request")).toBeVisible();
  expect(rankingViews).toBe(0);
  expect(changes).toEqual([{ action: "accept", code }, { action: "request", code }]);
  // The other account approves the request independently.
  friends.outgoing = [];
  friends.following = [code];
  await tap("Refresh friends");
  await tap("Save Arrival to watchlist");
  await expect.poll(() => service.account.library.watchlist).toEqual(["arrival"]);
  await tap("Manage connection · " + display);
  await tap("Report account");
  await expect(button(page, "Send report")).toBeDisabled();
  await page.getByRole("radio", { name: "Spam" }).check();
  await tap("Send report");
  await expect(page.getByText("Report received.")).toBeVisible();
  expect(reports).toEqual([{ code, reason: "spam" }]);
  await tap("Manage connection · " + display);
  await tap("Block");
  await checkSheet(page);
  await tap("Block");
  await expect(button(page, "Unblock")).toBeVisible();
  await expect(page.getByText("Their rankings")).toHaveCount(0);
  expect(changes.at(-1)).toEqual({ action: "block", code });
  expect(rankingViews).toBe(1);
  expect(service.account.library.watchlist).toEqual(["arrival"]);
});

async function requestDeletion(page: Page) {
  const m = accountMessages.en;
  await openAccountSheet(page, m.deleteAccount);
  await page.getByLabel(m.password, { exact: true }).fill("example");
  await button(page, m.deleteAction).tap();
}

const me = "https://account.example.invalid/v1/me";
const cors = { "Access-Control-Allow-Origin": "*" };

test("a lost deletion response retries exactly once with the original token", async ({ page }) => {
  await openProfile(page);
  await signIn(page);
  const tokens: string[] = [];
  await page.route(me, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    tokens.push(route.request().headers().authorization);
    if (tokens.length === 1) return route.abort();
    await route.fulfill({ status: 204, headers: cors });
  });
  await page.evaluate(() => sessionStorage.setItem("fixture-count-tokens", "0"));
  await requestDeletion(page);
  await expect(button(page, accountMessages.en.signIn)).toBeVisible();
  expect(tokens).toEqual(["Bearer fixture-token-0", "Bearer fixture-token-0"]);
});

test("an unconfirmed provider deletion stays in recovery until a fresh explicit retry", async ({ page }) => {
  const m = accountMessages.en;
  const service = await openProfile(page);
  service.account.library.notes.arrival = "This note must disappear";
  await signIn(page);
  let attempts = 0;
  await page.route(me, async (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    attempts++;
    if (attempts === 1) return route.fulfill({ status: 503, headers: cors, json: { error: "erasure_pending" } });
    if (attempts === 2) return route.abort();
    return route.fulfill({ status: 204, headers: cors });
  });
  await requestDeletion(page);
  await expect(page.getByRole("alert")).toHaveText(m.deletionPendingInfo);
  await expect(page.getByRole("link", { name: m.contact })).toHaveAttribute("href", "mailto:sadhubhanu07@gmail.com");
  await expect(page.getByText("This note must disappear")).toHaveCount(0);
  expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
  const reads = service.reads;
  await page.goto("/#friends");
  await page.reload();
  await expect(page.getByRole("heading", { name: m.deletionPending })).toBeVisible();
  await expect(page.getByRole("navigation")).toHaveCount(0);
  expect(service.reads).toBe(reads);
  expect(attempts).toBe(2);
  await openAccountSheet(page, m.deleteAccount);
  await page.getByLabel(m.password, { exact: true }).fill("incorrect");
  await button(page, m.deleteAction).tap();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("alert")).toHaveText(m.invalidLogin);
  await expect(dialog.getByRole("link", { name: m.contact })).toHaveAttribute("href", "mailto:sadhubhanu07@gmail.com");
  expect(attempts).toBe(2);
  await button(page, english.cancel).tap();
  await requestDeletion(page);
  await expect(page.getByRole("link", { name: m.signIn, exact: true })).toBeVisible();
  expect(attempts).toBe(3);
});

test("a second lost response stops automatic retries without announcing deletion", async ({ page }) => {
  const m = accountMessages.en;
  await openProfile(page);
  await signIn(page);
  let attempts = 0;
  await page.route(me, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    attempts++;
    return route.abort();
  });
  await requestDeletion(page);
  await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(m.unavailable);
  expect(attempts).toBe(2);
  await button(page, english.cancel).tap();
  await expect(page.getByText(m.synced)).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeTruthy();
});

test("a pending erasure while saving stops sync and removes the queued edit", async ({ page }) => {
  const m = accountMessages.en;
  await openProfile(page);
  await signIn(page);
  let attempts = 0;
  await page.route("https://account.example.invalid/v1/sync", (route) => {
    attempts++;
    return route.fulfill({ status: 503, headers: cors, json: { error: "erasure_pending" } });
  });
  await page.goto("/#discover");
  await button(page, english.saveTitle.replace("{movie}", "Interstellar")).tap();
  await expect(page.getByRole("heading", { name: m.deletionPending })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: m.deletionPending })).toBeVisible();
  expect(attempts).toBe(1);
  expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
});

test("a conflict refresh cannot hide a pending erasure", async ({ page }) => {
  const service = await openProfile(page, "conflict");
  await signIn(page);
  await page.route(me, (route) => route.fulfill({ status: 503, headers: cors, json: { error: "erasure_pending" } }));
  await page.goto("/#discover");
  await button(page, english.saveTitle.replace("{movie}", "Interstellar")).tap();
  await expect(page.getByRole("heading", { name: accountMessages.en.deletionPending })).toBeVisible();
  expect(service.writes).toBe(1);
  expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
});

test("a pending erasure on another installation hides the cache and still allows sign-out", async ({ page }) => {
  const m = accountMessages.en;
  await openProfile(page);
  await signIn(page);
  await page.route(me, (route) => route.fulfill({ status: 503, headers: cors, json: { error: "erasure_pending" } }));
  await page.reload();
  await expect(page.getByRole("heading", { name: m.deletionPending })).toBeVisible();
  expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeNull();
  await button(page, m.signOut).tap();
  await button(page, m.signOut).tap();
  await expect(button(page, m.signIn)).toBeVisible();
});

test("other deletion errors and unexpected success responses never imply erasure", async ({ page }) => {
  const m = accountMessages.en;
  await openProfile(page);
  await signIn(page);
  const replies = [
    { status: 503, error: "unavailable", expected: m.unavailable },
    { status: 401, error: "unauthorized", expected: m.expired },
    { status: 403, error: "forbidden", expected: m.failed },
    { status: 400, error: "erasure_pending", expected: m.unavailable },
    { status: 202, error: null, expected: m.unavailable },
  ];
  let attempts = 0;
  await page.route(me, (route) => {
    if (route.request().method() !== "DELETE") return route.fallback();
    const { status, error } = replies[attempts++];
    return route.fulfill({ status, headers: cors, json: { error } });
  });
  for (const reply of replies) {
    await requestDeletion(page);
    await expect(page.getByRole("dialog").getByRole("alert")).toHaveText(reply.expected);
    await button(page, english.cancel).tap();
    await expect(page.getByText(m.synced)).toBeVisible();
    expect(await page.evaluate((key) => localStorage.getItem(key), cache)).toBeTruthy();
  }
  expect(attempts).toBe(replies.length);
});
