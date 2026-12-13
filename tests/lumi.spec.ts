import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import type { Library } from "../src/lib/library";

const configured = process.env.LUMI_TEST_ACCOUNTS === "1";

function button(scope: Page | Locator, name: string) {
  // Film buttons include the year and runtime after the title when available.
  return scope.getByRole("button", { name, exact: !/^(View |I prefer )/.test(name) });
}

function dialog(page: Page, name: string) {
  return page.getByRole("dialog", { name, exact: true });
}

async function library(page: Page): Promise<Library | null> {
  return page.evaluate(() => JSON.parse(localStorage.getItem("lumi-library-v1") || "null"));
}

async function search(page: Page, title: string, ranking = false) {
  const action = ranking ? "Rank movie" : "Search movies";
  await button(page, action).first().click();
  const sheet = dialog(page, action);
  await sheet.getByRole("textbox", { name: "Search movies" }).fill(title);
  return sheet;
}

async function openFilm(page: Page, title: string) {
  const sheet = await search(page, title);
  await button(sheet, "View " + title).click();
  const film = dialog(page, title);
  await expect(film).toBeVisible();
  return film;
}

async function react(page: Page, title: string, choice = "Liked it") {
  const sheet = await search(page, title, true);
  await button(sheet, "View " + title).click();
  await button(dialog(page, "How was it?"), choice).click();
}

async function save(page: Page, title: string) {
  await button(page, "Save " + title + " to watchlist").click();
  await expect(button(page, "Remove " + title + " from watchlist")).toHaveAttribute("aria-pressed", "true");
}

const browserErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  // Keep local workflows repeatable when the public search provider is down.
  await page.route("https://*.wikidata.org/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Seen any of these?" })).toBeVisible();
});

test.afterEach(({ page }) => {
  expect(browserErrors.get(page), "Unexpected browser errors").toEqual([]);
});

test("new libraries are empty and a shuffled suggestion starts a real first ranking", async ({ page }) => {
  const starters = page.locator(".movie-trio button");
  const before = await starters.allTextContents();
  expect(before).toHaveLength(3);
  await button(page, "Show other movies").click();
  await expect(starters.first()).not.toHaveText(before[0]);
  await page.goto("/#watchlist");
  await expect(page.getByText("What do you want to watch?")).toBeVisible();
  await page.goto("/#rankings");
  await expect(page.getByText("Which movie would you put first?")).toBeVisible();
  await page.goto("/#discover");
  await starters.first().click();
  const sheet = dialog(page, "How was it?");
  const title = await sheet.getByRole("heading", { level: 3 }).innerText();
  await button(sheet, "Didn’t like it").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Picks for you")).toHaveCount(0);
  await page.goto("/#rankings");
  await expect(page.locator(".ranking-row")).toHaveCount(1);
  await expect(page.locator(".ranking-row")).toContainText(title);
  await expect(page.locator(".ranking-row")).toContainText("Didn’t like it");
});

test("watchlist survives reload, removal and undo", async ({ page }) => {
  await save(page, "Interstellar");
  await page.reload();
  await expect(button(page, "View Interstellar")).toHaveCount(0);
  await page.goto("/#watchlist");
  await expect(button(page, "Remove Interstellar from watchlist")).toBeVisible();
  await button(page, "Remove Interstellar from watchlist").click();
  await expect(button(page, "View Interstellar")).toHaveCount(0);
  await button(page, "Undo").last().click();
  await expect(button(page, "View Interstellar")).toBeVisible();
  await button(page, "Remove Interstellar from watchlist").click();
  await page.reload();
  await expect(page.getByText("What do you want to watch?")).toBeVisible();
  expect((await library(page))?.watchlist).toEqual([]);
});

test("search handles accents, traps keyboard focus, and returns focus on dismissal", async ({ page }) => {
  const trigger = button(page, "Search movies");
  await trigger.focus();
  await page.keyboard.press("Enter");
  const sheet = dialog(page, "Search movies");
  const field = sheet.getByRole("textbox", { name: "Search movies" });
  await expect(field).toBeFocused();
  await field.fill("Celine Sciamma");
  await expect(button(sheet, "View Portrait of a Lady on Fire")).toBeVisible();
  await button(sheet, "Clear search").click();
  await expect(field).toHaveValue("");
  await field.fill("1998");
  await expect(button(sheet, "View The Truman Show")).toBeVisible();
  for (let index = 0; index < 8; index++) {
    await page.keyboard.press("Tab");
    expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

test("rank within reactions, move a film, and rerank without duplicates", async ({ page }) => {
  await save(page, "Arrival");
  await react(page, "Past Lives", "It was okay");
  await react(page, "Interstellar");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Picks for you" })).toBeVisible();
  const movie = await openFilm(page, "Arrival");
  await button(movie, "I’ve seen this").click();
  await button(dialog(page, "How was it?"), "Liked it").click();
  const comparison = dialog(page, "Which did you prefer?");
  await expect(button(comparison, "I prefer Interstellar")).toBeVisible();
  await button(comparison, "I prefer Arrival").click();
  await page.goto("/#rankings");
  const rows = page.locator(".ranking-row .row-info strong");
  await expect(rows).toHaveText(["Arrival", "Interstellar", "Past Lives"]);
  expect((await library(page))?.watchlist).toEqual([]);
  await button(page, "Move Arrival down").click();
  await expect(rows).toHaveText(["Interstellar", "Arrival", "Past Lives"]);
  await expect(button(page, "Move Arrival down")).toBeDisabled();
  await button(page, "View Interstellar").click();
  await button(dialog(page, "Interstellar"), "Rank again").click();
  await button(dialog(page, "How was it?"), "Didn’t like it").click();
  await page.reload();
  await expect(rows).toHaveText(["Arrival", "Past Lives", "Interstellar"]);
  expect((await library(page))?.reactions).toEqual({
    interstellar: "disliked", arrival: "liked", "past-lives": "okay",
  });
});

test("undo restores the preceding pair and cancellation keeps the saved film unranked", async ({ page }) => {
  await save(page, "Parasite");
  await react(page, "Arrival");
  await react(page, "Whiplash");
  await button(page, "I prefer Arrival").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const before = await library(page);
  await react(page, "Parasite");
  const comparison = dialog(page, "Which did you prefer?");
  await expect(button(comparison, "I prefer Whiplash")).toBeVisible();
  await button(comparison, "I prefer Parasite").click();
  await expect(button(comparison, "I prefer Arrival")).toBeVisible();
  await button(comparison, "Undo").click();
  await expect(button(comparison, "I prefer Whiplash")).toBeVisible();
  await button(comparison, "I prefer Parasite").click();
  await button(comparison, "Close dialog").click();
  await page.reload();
  expect(await library(page)).toEqual(before);
  await expect(button(page, "View Parasite")).toHaveCount(0);
  await page.goto("/#watchlist");
  await expect(button(page, "Remove Parasite from watchlist")).toBeVisible();
});

test("a private note round-trips as plain text and unsaved edits can be discarded", async ({ page }) => {
  const note = "王秀英 · Séance du soir\n<b>Watch again</b>";
  const detail = await openFilm(page, "Past Lives");
  const field = detail.getByRole("textbox", { name: "Private note" });
  await field.fill(note);
  await button(detail, "Save note").click();
  await expect(button(detail, "Save note")).toBeDisabled();
  await field.fill("Unsaved change");
  await button(detail, "Close dialog").click();
  await button(page, "Discard").click();
  await page.reload();
  await openFilm(page, "Past Lives");
  await expect(field).toHaveValue(note);
  await expect(detail.locator(".film-notes b")).toHaveCount(0);
  await field.clear();
  await button(detail, "Delete note").click();
  await expect.poll(async () => (await library(page))?.notes).toEqual({});
});

test("runtime is inclusive, genre combines with it, and sorting leaves the saved list intact", async ({ page }) => {
  const titles = ["The Social Network", "Perfect Days", "Arrival", "Dune: Part Two"];
  await button(page, "Show more films").click();
  for (const title of titles) await save(page, title);
  await page.goto("/#watchlist");
  const cards = page.locator(".library-grid .movie-name");
  await expect(cards).toHaveText([...titles].reverse());
  await page.getByRole("combobox", { name: "Sort by" }).selectOption("shortest");
  await expect(cards).toHaveText(["Arrival", "The Social Network", "Perfect Days", "Dune: Part Two"]);
  const runtime = page.getByRole("combobox", { name: "Runtime" });
  await runtime.selectOption("120");
  await expect(cards).toHaveText(["Arrival", "The Social Network"]);
  await page.getByRole("combobox", { name: "Genre" }).selectOption("Sci-Fi");
  await expect(cards).toHaveText(["Arrival"]);
  await runtime.selectOption("105");
  await expect(page.getByText("No movies fit those filters")).toBeVisible();
  await button(page, "Clear filters").click();
  await expect(cards).toHaveCount(4);
  await page.reload();
  await expect(cards).toHaveText([...titles].reverse());
});

test("manual entry survives a search outage and unknown runtime cannot match a time limit", async ({ page }) => {
  const title = "La sala azul";
  const sheet = await search(page, title);
  await button(sheet, "Search Wikidata").click();
  await expect(sheet.getByText(/Online search is unavailable/)).toBeVisible();
  await button(sheet, "Add a movie manually").click();
  const form = dialog(page, "Add a movie manually");
  await expect(form.getByLabel("Movie title")).toHaveValue(title);
  await form.getByLabel("Year").fill("2020");
  await form.getByLabel("Director").fill("Jo G.");
  await button(form, "Continue").click();
  const detail = dialog(page, title);
  await expect(detail).toContainText("Jo G.");
  await expect(detail).not.toContainText("0m");
  await button(detail, "Watch later").click();
  await button(detail, "Close dialog").click();
  await page.goto("/#watchlist");
  await page.reload();
  await expect(button(page, "View " + title)).toBeVisible();
  await page.getByRole("combobox", { name: "Runtime" }).selectOption("180");
  await expect(page.getByText("No movies fit those filters")).toBeVisible();
  await button(page, "Clear filters").click();
  await button(page, "View " + title).click();
  await expect(detail).toContainText("Jo G.");
});

test("online lookup retains the selected movie locally across an outage", async ({ page }) => {
  const title = "Le Jardin d’hiver";
  const queries: URL[] = [];
  await page.route("https://www.wikidata.org/w/rest.php/**", async (route) => {
    queries.push(new URL(route.request().url()));
    await route.fulfill({ json: { results: [{ id: "Q100000001" }] } });
  }, { times: 1 });
  await page.route("https://query.wikidata.org/sparql**", async (route) => {
    queries.push(new URL(route.request().url()));
    await route.fulfill({ json: { results: { bindings: [{
      film: { value: "http://www.wikidata.org/entity/Q100000001" },
      filmLabel: { value: title },
      directorLabel: { value: "Camille Martin" },
      date: { value: "1991-01-01" },
      runtime: { value: "5880" },
      unit: { value: "http://www.wikidata.org/entity/Q11574" },
    }] } } });
  }, { times: 1 });
  const sheet = await search(page, "le jardin d’hiver");
  await expect(sheet.getByText(/IP address with Wikidata/)).toBeVisible();
  await expect(sheet.getByText("No matches on this device.")).toBeVisible();
  // Wait past the previous automatic search delay. Typing alone stays local.
  await page.waitForTimeout(550);
  expect(queries).toHaveLength(0);
  await sheet.getByRole("textbox").press("Enter");
  await button(sheet, "View " + title).click();
  expect(queries[0].searchParams.get("q")).toBe("le jardin d’hiver");
  expect(queries[0].searchParams.get("language")).toBe("en");
  expect(queries[1].searchParams.get("query")).toContain("wd:Q100000001");
  expect(queries[1].searchParams.get("query")).not.toContain("le jardin d’hiver");
  const detail = dialog(page, title);
  await expect(detail).toContainText("Camille Martin");
  await expect(detail).toContainText("1991");
  await button(detail, "Watch later").click();
  await page.reload();
  await page.goto("/#watchlist");
  await button(page, "View " + title).click();
  await expect(detail).toContainText("Camille Martin");
  const saved = await library(page);
  expect(saved?.movies).toEqual([expect.objectContaining({ title, runtime: 98 })]);
});

test("switching languages persists the choice and localizes the film sheet", async ({ page }) => {
  for (const [code, searchLabel, prompt, synopsis] of [
    ["es", "Buscar películas", "¿Qué te pareció?", "Un piloto deja atrás"],
    ["fr", "Rechercher un film", "Tu en as pensé quoi", "Un pilote quitte"],
    ["en", "Search movies", "How was it?", "A pilot leaves his family"],
  ]) {
    await page.goto("/#profile");
    await page.getByRole("combobox", { name: /^(Language|Idioma|Langue)/ }).selectOption(code);
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await button(page, searchLabel).click();
    const sheet = dialog(page, searchLabel);
    await sheet.getByRole("textbox").fill("Interstellar");
    await sheet.getByText("Interstellar", { exact: true }).click();
    const detail = dialog(page, "Interstellar");
    await expect(detail).toContainText(synopsis);
    await detail.locator(".detail-actions button").first().click();
    await expect(page.getByRole("dialog")).toContainText(prompt);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
});

test("export, clear and restore preserve private data, with confirmation and invalid-file recovery", async ({ page }) => {
  await save(page, "Perfect Days");
  await react(page, "Whiplash");
  const detail = await openFilm(page, "Whiplash");
  await detail.getByRole("textbox").fill("Remember the final shot.");
  await button(detail, "Save note").click();
  await button(detail, "Close dialog").click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "You" }).click();
  const original = await library(page);
  const pendingDownload = page.waitForEvent("download");
  await button(page, "Export library").click();
  const file = await pendingDownload;
  const path = await file.path();
  expect(file.suggestedFilename()).toBe("lumi-library.json");
  await button(page, "Clear library").click();
  await button(dialog(page, "Clear this library?"), "Clear library").click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await expect.poll(async () => (await library(page))?.ranked).toEqual([]);
  const picker = page.locator('input[type="file"]');
  await picker.setInputFiles(path);
  const restore = dialog(page, "Replace this library?");
  await expect(restore).toBeVisible();
  expect((await library(page))?.ranked).toEqual([]);
  await button(restore, "Cancel").click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await picker.setInputFiles(path);
  await button(restore, "Replace library").click();
  await page.reload();
  expect(await library(page)).toEqual(original);
  // A valid JSON file for a different purpose must leave the library untouched.
  await picker.setInputFiles("public/manifest.webmanifest");
  await expect(page.getByText(/Couldn’t read this backup/)).toBeVisible();
  expect(await library(page)).toEqual(original);
});

test("a real ranking link shares only public film IDs and leaves each person's library independent", async ({ page, browser }) => {
  await save(page, "Perfect Days");
  await react(page, "Arrival");
  await react(page, "Whiplash", "It was okay");
  const detail = await openFilm(page, "Arrival");
  await detail.getByRole("textbox").fill("Only in my backup.");
  await button(detail, "Save note").click();
  await button(detail, "Close dialog").click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  const manual = await search(page, "Private film", true);
  await button(manual, "Add a movie manually").click();
  await button(page, "Continue").click();
  await button(dialog(page, "How was it?"), "Didn’t like it").click();
  await expect(page.locator('[role="dialog"]')).toHaveCount(0);
  await page.getByRole("navigation").getByRole("link", { name: "Rankings" }).click();
  const sender = await library(page);
  await button(page, "Share rankings").click();
  const share = dialog(page, "Share rankings");
  await expect(share.locator("li")).toHaveText(["Arrival", "Whiplash"]);
  // Exercise the selectable-link fallback without touching the system clipboard.
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await button(share, "Copy link").click();
  const url = await share.getByLabel("Ranking link").inputValue();
  expect(url).toBe(new URL(page.url()).origin + "/#friends/arrival,whiplash");
  const recipient = await browser.newPage();
  try {
    await recipient.route("https://*.wikidata.org/**", (route) => route.abort());
    await recipient.goto(url);
    const shared = recipient.locator(".shared");
    await expect(shared.locator(".row-info strong")).toHaveText(["Arrival", "Whiplash"]);
    await expect(shared).toContainText("Rank two of the same movies");
    await expect(shared).not.toContainText("Only in my backup.");
    await button(shared, "Save Arrival to watchlist").click();
    await expect.poll(async () => (await library(recipient))?.watchlist).toEqual(["arrival"]);
    await react(recipient, "Arrival", "It was okay");
    await react(recipient, "Whiplash");
    await recipient.goto(url);
    await expect(shared).toContainText("You agree on 0% of the pairs");
    expect((await library(recipient))?.ranked).toEqual(["whiplash", "arrival"]);
    expect(await library(page)).toEqual(sender);
    await recipient.goto(url + ",arrival");
    await expect(shared).toContainText("This link is incomplete");
    expect((await library(recipient))?.ranked).toEqual(["whiplash", "arrival"]);
  } finally {
    await recipient.close();
  }
});

test(configured ? "live Friends replaces samples with sign-in and recovery" :
  "sample activity is opt-in and persists only as local preferences", async ({ page }) => {
  await page.goto("/#friends");
  const showExamples = page.locator("details.examples > summary");
  await expect(button(page, "Maya Chen")).toHaveCount(0);
  if (configured) {
    await expect(showExamples).toHaveCount(0);
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await button(page, "Sign in").click();
    await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("");
    await button(page, "Forgot password?").click();
    await expect(button(page, "Send reset link")).toBeVisible();
    return;
  }
  await showExamples.click();
  await expect(page.getByText(/These profiles are fictional/)).toBeVisible();
  await expect(page.getByText("Sample activity")).toHaveCount(0);
  await button(page, "Maya Chen").click();
  const person = dialog(page, "Maya Chen");
  await expect(person).toContainText("Sample profile");
  await button(person, "Follow").click();
  await button(person, "Close dialog").click();
  await expect(button(page, "Maya Chen")).toBeFocused();
  await expect(page.getByText("Sample activity")).toBeVisible();
  await button(page, "Like").focus();
  await page.keyboard.press("Enter");
  await expect(button(page, "Liked")).toBeFocused();
  await page.reload();
  await showExamples.click();
  await expect(button(page, "Liked")).toHaveAttribute("aria-pressed", "true");
  await button(page, "Following").click();
  await expect(page.getByText("Sample activity")).toHaveCount(0);
});

test("all tabs and major sheets pass serious and critical accessibility checks", async ({ page }) => {
  test.setTimeout(75_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  async function check(surface: string) {
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect.soft(violations.filter(({ impact }) => impact === "serious" || impact === "critical")
      .map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) })),
    "Accessibility issues on " + surface).toEqual([]);
  }
  await check("discovery");
  await react(page, "Arrival");
  for (const view of ["rankings", "watchlist", "profile", "friends"]) {
    await page.goto("/#" + view);
    await expect(page.locator('a[aria-current="page"]:visible').first()).toHaveAttribute("href", "#" + view);
    await check(view);
  }
  if (configured) {
    await page.getByRole("link", { name: "Sign in", exact: true }).click();
    await button(page, "Create account").click();
    await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("");
    await check("create account");
  } else {
    await page.locator("details.examples > summary").click();
    await button(page, "Maya Chen").click();
    await check("sample profile");
  }
  await page.keyboard.press("Escape");
  await button(page, "Search movies").click();
  await check("search");
  await button(dialog(page, "Search movies"), "View Interstellar").click();
  await check("film details");
  await button(dialog(page, "Interstellar"), "I’ve seen this").click();
  await check("reaction");
  await button(page, "Liked it").click();
  await check("comparison");
});

test("streaming shortcuts follow saved preferences and viewing history remains local", async ({ page }) => {
  await page.goto("/#profile");
  const choose = page.getByRole("button", { name: /Streaming services/ });
  await choose.click();
  const services = dialog(page, "Streaming services");
  const netflix = services.getByRole("checkbox", { name: "Netflix", exact: true });
  await netflix.check();
  await button(services, "Save services").click();
  await expect(services).toHaveCount(0);
  await page.reload();
  await choose.click();
  await expect(netflix).toBeChecked();
  await netflix.uncheck();
  await button(services, "Close dialog").click();
  await expect(services).toHaveCount(0);
  await react(page, "Arrival");
  const movie = await openFilm(page, "Arrival");
  const link = movie.getByRole("link", { name: /^(Search|Check|Open) Netflix/ });
  await expect(link).toBeVisible();
  const destination = new URL((await link.getAttribute("href"))!);
  expect(destination.protocol).toBe("https:");
  expect(destination.hostname).toMatch(/(^|\.)netflix\.com$/);
  const watched = movie.getByRole("combobox", { name: "Where did you watch?" });
  await watched.selectOption("cinema");
  await page.reload();
  await openFilm(page, "Arrival");
  await expect(watched).toHaveValue("cinema");
  await watched.selectOption("netflix");
  await button(movie, "Close dialog").click();
  await page.goto("/#rankings");
  await button(page, "Share rankings").click();
  const share = dialog(page, "Share rankings");
  await expect(share).not.toContainText(/Netflix|cinema/i);
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { value: undefined }));
  await button(share, "Copy link").click();
  expect(await share.getByLabel("Ranking link").inputValue()).toBe(new URL(page.url()).origin + "/#friends/arrival");
  await page.reload();
  await openFilm(page, "Arrival");
  await expect(watched).toHaveValue("netflix");
});

test("recent releases recover after retry and saved titles persist without the provider", async ({ page }) => {
  await button(page, "New releases").click();
  await expect(page.getByText(/Couldn’t load recent releases/)).toBeVisible();
  const date = new Date(Date.now() - 86_400_000).toISOString();
  const title = "The Lighthouse Keeper’s Song";
  const film = { value: "http://www.wikidata.org/entity/Q100000002" };
  await page.route("https://query.wikidata.org/sparql**", async (route) => {
    const query = new URL(route.request().url()).searchParams.get("query") || "";
    const row = query.includes("wd:Q100000002")
      ? { film, filmLabel: { value: title }, date: { value: date }, directorLabel: { value: "Lou Gray" } }
      : { film, first: { value: date } };
    await route.fulfill({ json: { results: { bindings: [row] } } });
  }, { times: 2 });
  await button(page, "Try again").click();
  await expect(button(page, "View " + title)).toBeVisible();
  await expect(page.locator(".new-releases time")).toHaveAttribute("datetime", date.slice(0, 10));
  await expect(page.getByText(/Couldn’t load recent releases/)).toHaveCount(0);
  await save(page, title);
  await button(page, "Back to picks").click();
  await expect(button(page, "View Interstellar")).toBeVisible();
  await page.goto("/#watchlist");
  await page.reload();
  await button(page, "View " + title).click();
  await expect(dialog(page, title)).toContainText("Lou Gray");
});

test("new releases refresh on return, respect backoff and survive an offline reload", async ({ page }) => {
  const start = Date.parse("2027-02-28T12:00:00Z");
  const time = (minutes: number) => page.clock.setFixedTime(new Date(start + minutes * 60_000));
  const resume = () => page.evaluate(() => {
    document.dispatchEvent(new Event("resume"));
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(new Event("focus"));
  });
  await time(0);
  const film = { value: "http://www.wikidata.org/entity/Q100000103" };
  const date = { value: "2027-02-27T00:00:00Z" };
  let requests = 0;
  await page.route("https://query.wikidata.org/sparql**", async (route) => {
    requests++;
    if (requests === 3) {
      await route.fulfill({ status: 429, headers: {
        "Retry-After": "120", "Access-Control-Expose-Headers": "Retry-After",
      } });
      return;
    }
    if (requests > 5) return route.abort();
    const query = new URL(route.request().url()).searchParams.get("query") || "";
    const title = requests === 2 ? "First title" : "Updated title";
    const data = query.includes("wd:Q100000103")
      ? { film, date, filmLabel: { value: title } } : { film, first: date };
    await route.fulfill({ json: { results: { bindings: [data] } } });
  });
  await button(page, "New releases").click();
  await expect(button(page, "View First title")).toBeVisible();
  await time(9);
  await resume();
  await expect(page.locator(".new-releases [role=status]")).toHaveCount(0);
  expect(requests).toBe(2);

  await time(10);
  await resume();
  const offline = page.getByText(/Showing a saved selection/);
  await expect(offline).toBeVisible();
  await time(11);
  await resume();
  await expect(offline).toBeVisible();
  expect(requests).toBe(3);

  await time(12);
  await resume();
  await expect(button(page, "View Updated title")).toBeVisible();
  await expect(offline).toHaveCount(0);
  expect(requests).toBe(5);
  await page.reload();
  await expect(button(page, "View Updated title")).toBeVisible();
  expect(requests).toBe(5);
  await button(page, "New releases").click();
  await expect(offline).toBeVisible();
  await expect(button(page, "View Updated title")).toBeVisible();
  await time(90 * 24 * 60);
  await resume();
  await expect(page.locator(".new-releases time")).toHaveCount(0);
  await expect(button(page, "Try again")).toBeVisible();
});

test("Discover adopts live releases on return even without cache writes and keeps bookmarks steady", async ({ page }) => {
  await page.evaluate(() => {
    const write = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("lumi-releases-v1:")) throw new DOMException("Full", "QuotaExceededError");
      write.call(this, key, value);
    };
  });
  let requests = 0;
  const release = "A Quiet Horizon";
  const date = { value: new Date(Date.now() - 86_400_000).toISOString() };
  const film = { value: "http://www.wikidata.org/entity/Q100000105" };
  await page.route("https://query.wikidata.org/sparql**", async (route) => {
    requests++;
    const query = new URL(route.request().url()).searchParams.get("query") || "";
    const row = query.includes("wd:Q100000105")
      ? { film, date, filmLabel: { value: release }, directorLabel: { value: "Christopher Nolan" } }
      : { film, first: date };
    await route.fulfill({ json: { results: { bindings: [row, row] } } });
  });
  const cards = page.locator(".library-grid .movie-name");
  await expect(cards).toHaveCount(36);
  await react(page, "Interstellar");
  await expect(cards).toHaveCount(36);
  await expect(cards).not.toContainText(["Interstellar"]);
  const starters = await page.locator(".movie-trio button").allTextContents();
  expect(requests).toBe(0);
  await button(page, "New releases").click();
  await expect(button(page, "View " + release)).toBeVisible();
  await button(page, "Back to picks").click();
  await expect(cards).toHaveCount(36);
  await expect(cards).toContainText([release]);
  await expect(page.locator(".movie-trio button")).toHaveText(starters);
  await button(page, "View " + release).click();
  await expect(dialog(page, release)).toContainText("From the director of Interstellar, which you liked.");
  await button(page, "Close dialog").click();
  await save(page, release);
  await expect(cards).toContainText([release]);
  await page.reload();
  await expect(cards).toHaveCount(36);
  await expect(button(page, "View " + release)).toHaveCount(0);
  await page.goto("/#watchlist");
  await expect(button(page, "View " + release)).toBeVisible();
  expect(requests).toBe(2);
});
