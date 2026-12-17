import { expect, test, type Locator, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

function button(scope: Page | Locator, name: string) {
  return scope.getByRole("button", { name, exact: !/^(View |I prefer )/.test(name) });
}

async function settle(page: Page) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all(document.getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().iterations !== Infinity)
      .map((animation) => animation.finished.catch(() => undefined)));
  });
}

async function checkTarget(control: Locator) {
  await expect(control).toBeVisible();
  const bounds = await control.boundingBox();
  expect(bounds, control.toString()).not.toBeNull();
  expect(bounds!.width, control + " width").toBeGreaterThanOrEqual(44);
  expect(bounds!.height, control + " height").toBeGreaterThanOrEqual(44);
}

async function checkInputs(scope: Locator) {
  const small = await scope.locator("input:visible, textarea:visible, select:visible").evaluateAll(
    (fields) => fields.filter((field) => parseFloat(getComputedStyle(field).fontSize) < 16)
      .map((field) => field.outerHTML.slice(0, 120)),
  );
  expect(small, "Small form text can trigger zoom on focus").toEqual([]);
}

async function checkWidth(page: Page) {
  const size = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(size.document).toBeLessThanOrEqual(size.viewport);
}

async function checkSheet(page: Page, name: string) {
  const sheet = page.getByRole("dialog", { name, exact: true });
  await expect(sheet).toBeVisible();
  await settle(page);
  const box = (await sheet.boundingBox())!;
  const viewport = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.y).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  expect(box.y + box.height).toBeGreaterThanOrEqual(viewport.height - 32);
  const overflowing = await sheet.locator(".dialog-header, .dialog-body").evaluateAll(
    (parts) => parts.filter((part) => part.scrollWidth > part.clientWidth + 1).map((part) => part.className),
  );
  expect(overflowing, name + " horizontal overflow").toEqual([]);
  await checkTarget(button(sheet, "Close dialog"));
  await checkInputs(sheet);
  return sheet;
}

async function openFilm(page: Page, title: string, year?: number) {
  await button(page.getByRole("banner"), "Search movies").tap();
  const search = await checkSheet(page, "Search movies");
  await search.getByRole("textbox").fill(title);
  await button(search, "View " + title + (year ? " " + year : "")).tap();
  return checkSheet(page, title);
}

const browserErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route("https://*.wikidata.org/**", (route) => route.abort());
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Seen any of these?" })).toBeVisible();
});
test.afterEach(({ page }) => {
  expect(browserErrors.get(page), "Unexpected WebKit errors").toEqual([]);
});

test("offline search finds current local premieres and skips expired and other-language records", async ({ page }) => {
  await page.evaluate(() => {
    const date = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);
    localStorage.setItem("lumi-releases-v1:en", JSON.stringify([
      ["wd-Q100000106", date(1), "Río in Spring", "Inez Ortega", 108, ["Drama"]],
      ["wd-Q100000107", date(60), "Rio in Winter", "Inez Ortega", 106, []],
    ]));
    localStorage.setItem("lumi-releases-v1:es", JSON.stringify([
      ["wd-Q100000108", date(1), "Río en verano", "", 100, []],
    ]));
  });
  await page.reload();
  await button(page.getByRole("banner"), "Search movies").tap();
  const search = await checkSheet(page, "Search movies");
  await search.getByRole("textbox").fill("rio in");
  await checkTarget(button(search, "Search Wikidata"));
  await button(search, "Search Wikidata").tap();
  await expect(search.getByText(/Online search is unavailable/)).toBeVisible();
  await search.getByRole("textbox").fill("rio");
  await expect(button(search, "View Río in Spring")).toHaveCount(1);
  await expect(button(search, "View Rio in Winter")).toHaveCount(0);
  await expect(button(search, "View Río en verano")).toHaveCount(0);
  await button(search, "View Río in Spring").tap();
  const film = await checkSheet(page, "Río in Spring");
  await expect(film).toContainText("Inez Ortega");
});

for (const viewport of [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
]) {
  test.describe(viewport.width + "px iPhone", () => {
    test.use({ viewport, screen: viewport });

    test("all five tabs and their key actions fit within the viewport", async ({ page }) => {
      const nav = page.getByRole("navigation", { name: "Mobile navigation" });
      await expect(nav.getByRole("link")).toHaveCount(5);
      await expect(page.locator('meta[name="viewport"]')).toHaveAttribute("content", /viewport-fit=cover/);
      for (const id of ["rankings", "watchlist", "friends", "profile", "discover"]) {
        const tab = nav.locator('a[href="#' + id + '"]');
        await checkTarget(tab);
        await tab.tap();
        await expect(tab).toHaveAttribute("aria-current", "page");
        await settle(page);
        await checkWidth(page);
        await checkInputs(page.getByRole("main"));
        const bar = (await nav.boundingBox())!;
        expect(bar.y + bar.height).toBeLessThanOrEqual(viewport.height + 1);
        expect(bar.y + bar.height).toBeGreaterThanOrEqual(viewport.height - 1);
      }
      await checkTarget(button(page, "Search movies"));
      await checkTarget(button(page, "Rank movie"));
      await checkTarget(button(page, "Show other movies"));
      await checkTarget(button(page, "Save Interstellar to watchlist"));
      for (const filter of await page.getByRole("combobox").all()) await checkTarget(filter);
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
      await settle(page);
      const footer = (await page.locator(".page-footer a").first().boundingBox())!;
      const bar = (await nav.boundingBox())!;
      expect(footer.y + footer.height).toBeLessThanOrEqual(bar.y + 1);
    });

    test("long titles, notes and reaction choices fit in scrollable sheets", async ({ page }) => {
      const title = "Everything Everywhere All at Once";
      const detail = await openFilm(page, title);
      await checkTarget(button(detail, "I’ve seen this"));
      await checkTarget(button(detail, "Watch later"));
      const note = detail.getByRole("textbox", { name: "Private note" });
      await note.fill("A family story across universes.");
      await button(detail, "Save note").tap();
      await expect(button(detail, "Save note")).toBeDisabled();
      await button(detail, "I’ve seen this").tap();
      const ranking = await checkSheet(page, "How was it?");
      for (const choice of ["Liked it", "It was okay", "Didn’t like it"]) {
        await checkTarget(button(ranking, choice));
      }
      await button(ranking, "Liked it").tap();
      await expect(ranking).toHaveCount(0);
      await page.reload();
      await openFilm(page, title);
      await expect(note).toHaveValue("A family story across universes.");
    });
  });
}

test("touch workflow moves a saved movie into the ranking and keeps the result", async ({ page }) => {
  const nav = page.getByRole("navigation", { name: "Mobile navigation" });
  await button(page, "Rank La La Land").tap();
  await button(await checkSheet(page, "How was it?"), "Liked it").tap();
  const film = await openFilm(page, "Interstellar");
  await button(film, "Watch later").tap();
  await expect(button(film, "Saved")).toBeVisible();
  await page.reload();
  await nav.getByRole("link", { name: "Watchlist" }).tap();
  await button(page, "View Interstellar").tap();
  const detail = await checkSheet(page, "Interstellar");
  await expect(button(detail, "Saved")).toHaveAttribute("aria-pressed", "true");
  await button(detail, "I’ve seen this").tap();
  await button(await checkSheet(page, "How was it?"), "Liked it").tap();
  const comparison = await checkSheet(page, "Which did you prefer?");
  for (const title of ["Interstellar", "La La Land"]) {
    await checkTarget(button(comparison, "I prefer " + title));
  }
  await button(comparison, "I prefer Interstellar").tap();
  await expect(page.getByText("What do you want to watch?")).toBeVisible();
  await nav.getByRole("link", { name: "Rankings" }).tap();
  await expect(page.locator(".ranking-row")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".ranking-row .row-info strong")).toHaveText(["Interstellar", "La La Land"]);
});

test("manual movie entry and filters keep text large enough on iPhone", async ({ page }) => {
  await button(page, "Search movies").tap();
  const search = await checkSheet(page, "Search movies");
  await button(search, "Add a movie manually").tap();
  const form = await checkSheet(page, "Add a movie manually");
  await form.getByLabel("Movie title").fill("The last matinee");
  await form.getByLabel("Runtime in minutes").fill("118");
  await checkTarget(button(form, "Continue"));
  await button(form, "Continue").tap();
  const detail = await checkSheet(page, "The last matinee");
  await button(detail, "Watch later").tap();
  await button(detail, "Close dialog").tap();
  await page.goto("/#watchlist");
  await page.getByRole("combobox", { name: "Runtime" }).selectOption("120");
  await expect(button(page, "View The last matinee")).toBeVisible();
});

test("translated screens fit a narrow phone without horizontal page scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  for (const code of ["es", "fr"]) {
    await page.goto("/#profile");
    await page.getByRole("combobox", { name: /^(Language|Idioma|Langue)/ }).selectOption(code);
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    for (const id of ["discover", "watchlist", "friends", "rankings", "profile"]) {
      const link = page.locator('.mobile-nav a[href="#' + id + '"]');
      await link.tap();
      await expect(link).toHaveAttribute("aria-current", "page");
      await settle(page);
      await checkWidth(page);
    }
  }
});

test("WebKit discovery, detail and reaction pass serious and critical accessibility checks", async ({ page }) => {
  test.setTimeout(60_000);
  for (const surface of ["discovery", "detail", "reaction"]) {
    if (surface === "detail") await openFilm(page, "Past Lives");
    if (surface === "reaction") await button(page, "I’ve seen this").tap();
    await settle(page);
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect.soft(violations.filter(({ impact }) => impact === "serious" || impact === "critical")
      .map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })) })),
    "WebKit accessibility issues on " + surface).toEqual([]);
  }
});

test("help and privacy use the app language and stay readable on a narrow phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const footer = page.locator(".page-footer");
  await footer.getByRole("link", { name: "Help" }).tap();
  for (const [code, help, privacy] of [
    ["es", "Ayuda de Lumi", "Privacidad en Lumi"],
    ["fr", "Aide Lumi", "Confidentialité dans Lumi"],
    ["en", "Help with Lumi", "Privacy in Lumi"],
  ]) {
    await page.getByRole("combobox").selectOption(code);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(help);
    await checkWidth(page);
    const contact = page.locator('a[href^="mailto:"]:visible');
    await checkTarget(contact);
    await page.locator('a[href="/privacy.html"]:visible').tap();
    await expect(page.locator("html")).toHaveAttribute("lang", code);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(privacy);
    await checkWidth(page);
    await page.locator('a[href="/support.html"]:visible').tap();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(help);
  }
  await page.getByRole("combobox").selectOption("fr");
  await page.getByRole("link", { name: "← Lumi" }).tap();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
  await expect(footer.getByRole("link", { name: "Aide" })).toBeVisible();
});

test("streaming preferences open in a phone sheet and title links are usable", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const movie = await openFilm(page, "Arrival");
  await button(movie, "Choose services").tap();
  const picker = await checkSheet(page, "Streaming services");
  for (const label of await picker.locator(".service-picker label").all()) await checkTarget(label);
  await picker.getByText("Netflix", { exact: true }).tap();
  await checkTarget(button(picker, "Save services"));
  await button(picker, "Save services").tap();
  await checkSheet(page, "Arrival");
  const shortcut = movie.getByRole("link", { name: "Check Netflix" });
  await checkTarget(shortcut);
  await expect(shortcut).toHaveAttribute("href", /^https:\/\/www\.netflix\.com\/title\/\d+/);
  await button(movie, "Close dialog").tap();
  await button(page, "New releases").tap();
  const releasesHeading = page.getByRole("heading", { name: "New releases", level: 1 });
  await expect(releasesHeading).toBeFocused();
  await expect(releasesHeading).toBeInViewport();
  await expect(page.locator(".starter")).toHaveCount(0);
  await expect(page.getByText(/Couldn’t load recent releases/)).toBeVisible();
  await checkTarget(page.getByRole("link", { name: "New on Netflix" }));
  await checkWidth(page);
  await button(page, "Back to picks").tap();
  await expect(button(page, "New releases")).toBeFocused();
});

test("a pasted TMDB movie link finds the local film without contacting a catalog", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const requests: string[] = [];
  await page.route((url) => /(^|\.)(themoviedb|tmdb|wikidata)\.org$/.test(url.hostname) ||
    url.pathname === "/v1/catalog", (route) => {
    requests.push(route.request().url());
    return route.abort();
  });
  await button(page.getByRole("banner"), "Search movies").tap();
  const search = await checkSheet(page, "Search movies");
  const input = search.getByRole("textbox");
  await input.fill("https://www.themoviedb.org/movie/579974-rrr?language=en-US");
  await expect(search.getByRole("link", { name: "Search TMDB" })).toHaveCount(0);
  await expect(button(search, "Search Wikidata")).toHaveCount(0);
  await input.press("Enter");
  await button(search, "View RRR 2022").tap();
  const film = await checkSheet(page, "RRR");
  for (const [name, suffix] of [["Details on TMDB", ""], ["Posters on TMDB", "/images/posters"]]) {
    const link = film.getByRole("link", { name, exact: true });
    await expect(link).toHaveAttribute("href", "https://www.themoviedb.org/movie/579974" + suffix);
    await expect(link).toHaveAttribute("rel", /\bnoreferrer\b/);
  }
  await button(film, "Watch later").tap();
  await expect(button(film, "Saved")).toHaveAttribute("aria-pressed", "true");
  await checkWidth(page);
  expect(requests).toEqual([]);
});

test("external TMDB search is opt-in and only a movie number can leave a pasted link", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const requests: string[] = [];
  await page.route((url) => /(^|\.)(themoviedb|tmdb|wikidata)\.org$/.test(url.hostname) ||
    url.pathname === "/v1/catalog", (route) => {
    requests.push(decodeURIComponent(route.request().url()));
    return route.fulfill({ json: { results: { bindings: [] } } });
  });
  await button(page.getByRole("banner"), "Search movies").tap();
  const search = await checkSheet(page, "Search movies");
  const input = search.getByRole("textbox");
  await input.fill("Love & Friendship");
  const site = search.getByRole("link", { name: "Search TMDB" });
  await expect(site).toHaveAttribute("href", "https://www.themoviedb.org/search/movie?query=Love+%26+Friendship");
  await expect(site).toHaveAttribute("rel", /\bnoreferrer\b/);
  await input.fill("https://www.themoviedb.org.example.org/movie/579974?tracking=private");
  await input.press("Enter");
  await expect(site).toHaveCount(0);
  await expect(button(search, "Search Wikidata")).toHaveCount(0);
  await input.fill("https://www.themoviedb.org/movie/987654321-private-slug?tracking=private");
  await input.press("Enter");
  await expect(site).toHaveCount(0);
  await expect(search.getByText(/The link stays here/)).toBeVisible();
  expect(requests).toEqual([]);
  await button(search, "Search Wikidata").tap();
  await expect(search.getByRole("status")).toContainText("Wikidata · No matches");
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain("query.wikidata.org/sparql");
  expect(requests[0]).toContain("987654321");
  expect(requests[0]).not.toMatch(/private|tracking|themoviedb/);
});

test("Indian cinema filters, Telugu search, poster credits and saved films work offline", async ({ page }) => {
  await button(page, "Indian cinema").tap();
  await expect(button(page, "Indian cinema")).toHaveAttribute("aria-pressed", "true");
  const language = page.getByRole("combobox", { name: "Film language" });
  await language.selectOption("te");
  const names = page.locator(".library-grid .movie-name");
  await expect(names.first()).toHaveText("RRR");
  await expect(page.locator(".library-grid .movie-open small").first()).toContainText("Telugu");
  await expect(page.locator(".library-grid .illustrated").first()).toBeVisible();
  await button(page, "Show more films").tap();
  await expect(names.nth(36)).toBeVisible();
  await language.selectOption("hi");
  await expect(names.first()).toHaveText("3 Idiots");
  await expect(names.nth(36)).toHaveCount(0);
  await button(page, "Search movies").first().tap();
  const search = await checkSheet(page, "Search movies");
  await search.getByRole("textbox").fill("ఆర్ఆర్ఆర్");
  await button(search, "View RRR 2022").tap();
  const rrr = await checkSheet(page, "RRR");
  await expect(rrr).toContainText("Telugu");
  await expect(rrr.getByRole("link", { name: "Posters on TMDB" }))
    .toHaveAttribute("href", "https://www.themoviedb.org/movie/579974/images/posters");
  await button(rrr, "Watch later").tap();
  await button(rrr, "Close dialog").tap();
  await page.goto("/#watchlist");
  await page.reload();
  await expect(button(page, "View RRR 2022")).toBeVisible();
  await page.getByRole("combobox", { name: "Film language" }).selectOption("te");
  await expect(page.locator(".movie-name")).toHaveText(["RRR"]);
  const art = await openFilm(page, "Capital I");
  await art.locator(".art-credit summary").tap();
  await expect(art.locator(".art-credit img")).toBeVisible();
  await expect.poll(() => art.locator(".art-credit img").evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(200);
  await expect(art.getByRole("link", { name: "Amartya Bhattacharyya" })).toBeVisible();
});

test("producer posters load locally and keep their individual license and format", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 690 });
  const external: string[] = [];
  const origin = new URL(page.url()).origin;
  page.on("request", (req) => {
    if (req.resourceType() === "image" && new URL(req.url()).origin !== origin) external.push(req.url());
  });
  for (const [title, year, version, filename, resized] of [
    ["Kaante", 2002, "3.0", "Kaante_Official_Poster.jpg", true],
    ["Devadasu", 2006, "4.0", "YVS_Devadasu_02.png", true],
    ["Lahiri Lahiri Lahirilo", 2002, "4.0", "Lahiri_Lahiri_Lahiri_Lo.jpg", false],
  ] as const) {
    const sheet = await openFilm(page, title, year);
    const credits = sheet.locator(".art-credit");
    await credits.locator("summary").tap();
    await checkSheet(page, title);
    const full = credits.locator("img");
    await full.evaluate((img: HTMLImageElement) => img.decode());
    await expect(sheet.locator(".poster.printed img")).toHaveAttribute("src", (await full.getAttribute("src"))!);
    await expect(credits.locator("a").first()).toHaveAttribute("href", "https://commons.wikimedia.org/wiki/File:" + filename);
    await expect(credits.getByRole("link", { name: "CC BY-SA " + version })).toHaveAttribute("href",
      "https://creativecommons.org/licenses/by-sa/" + version);
    await expect(credits.getByText("Resized for display", { exact: false })).toHaveCount(resized ? 1 : 0);
    await button(sheet, "Close dialog").tap();
    await settle(page);
  }
  const earlier = await openFilm(page, "Devadasu", 1953);
  await expect(earlier.locator(".art-credit")).toHaveCount(0);
  expect(external).toEqual([]);
});
