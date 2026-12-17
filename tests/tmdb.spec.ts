import { expect, test, type Page } from "@playwright/test";
import type { TmdbFilm } from "../backend/contracts";

const first = 8_765_431;
const second = 8_765_432;
const release = 8_765_433;
const titles = new Map([
  [157336, "Interstellar"], [first, "Interstellar Shores"], [second, "Interstellar Drift"],
  [release, "Sundays on the Pier"],
]);

function film(id: number, preview = false): TmdbFilm {
  return {
    id, title: titles.get(id) ?? `Film ${id}`, language: "en", genres: ["Drama"],
    releaseDate: id === release ? new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) : "2014-11-05",
    poster: `/poster${id}.jpg`, backdrop: `/scene${id}.jpg`, overview: "A family returns to the coast.",
    runtime: preview ? 0 : 112, director: preview ? "" : "Eva Loring",
    cast: preview ? [] : ["Mae Leonard", "Sam Daniels"], trailer: preview ? "" : "a1B2c3D4e5F",
  };
}

async function mockCatalog(page: Page) {
  const state = {
    offline: false, brokenImages: false, images: [] as string[],
    batches: [] as number[][], searches: [] as string[], languages: [] as string[],
  };
  const headers = { "Access-Control-Allow-Origin": "*" };
  await page.route("https://*.wikidata.org/**", (route) => route.abort());
  await page.route("https://image.tmdb.org/**", (route) => {
    state.images.push(route.request().url());
    expect(route.request().headers().referer).toBeUndefined();
    if (state.brokenImages || state.offline) return route.abort();
    return route.fulfill({ headers, path: "src/art/wd-Q151177.jpg" });
  });
  await page.route("https://catalog.example.test/v1/catalog", (route) => {
    const request = route.request();
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: {
      ...headers, "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST",
    } });
    expect(request.method()).toBe("POST");
    expect(request.headers().authorization).toBeUndefined();
    if (state.offline) return route.abort();
    const body = request.postDataJSON();
    state.languages.push(body.language);
    if (body.kind === "movies") {
      state.batches.push(body.ids);
      return route.fulfill({ headers, json: { results: body.ids.map((id: number) => film(id)) } });
    }
    if (body.kind === "releases") return route.fulfill({ headers, json: { results: [film(release, true)] } });
    expect(body.kind).toBe("search");
    state.searches.push(`${body.page ?? 1}:${body.query}`);
    const more = (body.page ?? 1) === 1;
    const results = more ? [film(157336, true), film(first, true)] : [film(second, true)];
    return route.fulfill({ headers, json: { more, results } });
  });
  return state;
}

test("Discover batches only nearby posters and reuses a bundled movie’s ID", async ({ page }) => {
  const catalog = await mockCatalog(page);
  await page.goto("/");
  const card = page.getByRole("button", { name: /^View Interstellar 2014/ });
  const poster = card.locator(".tmdb-poster");
  await expect(poster).toHaveAttribute("data-loaded", "true");
  await expect(poster).toHaveAttribute("src", /^https:\/\/image\.tmdb\.org\/t\/p\/w(342|500)\/poster157336\.jpg$/);
  expect(catalog.batches.some((ids) => ids.length > 1)).toBe(true);
  expect(catalog.batches.every((ids) => ids.length <= 12 && new Set(ids).size === ids.length)).toBe(true);
  expect(catalog.batches.flat().length).toBeLessThan(await page.locator(".library-grid .poster").count());
  const batches = catalog.batches.length;
  await page.locator(".library-grid .movie-card").last().scrollIntoViewIfNeeded();
  await expect(poster).toHaveCount(0);
  await expect.poll(() => catalog.batches.length).toBeGreaterThan(batches);
  await card.scrollIntoViewIfNeeded();
  await expect(poster).toHaveAttribute("data-loaded", "true");
  expect(catalog.batches.flat().filter((id) => id === 157336)).toHaveLength(1);
  await card.tap();
  const sheet = page.getByRole("dialog", { name: "Interstellar" });
  await expect(sheet.getByRole("link", { name: "TMDB" })).toHaveAttribute("href", "https://www.themoviedb.org/movie/157336");
  await sheet.getByRole("button", { name: "Watch later" }).tap();
  await expect(sheet.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lumi-library-v1")!).watchlist)).toEqual(["interstellar"]);
});

test("explicit search pages merge with local films, open full credits and survive an offline reload", async ({ page }) => {
  const catalog = await mockCatalog(page);
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Search movies" }).tap();
  const search = page.getByRole("dialog", { name: "Search movies" });
  await search.getByRole("textbox").fill("Interstellar");
  await expect(search.getByRole("button", { name: /^View Interstellar 2014/ })).toBeVisible();
  expect(catalog.searches).toEqual([]);
  await search.getByRole("button", { name: "Search TMDB" }).tap();
  await expect(search.getByRole("button", { name: /^View Interstellar Shores/ })).toBeVisible();
  await search.getByRole("button", { name: "More from TMDB" }).tap();
  await expect(search.getByRole("button", { name: /^View Interstellar 2014/ })).toHaveCount(1);
  await expect(search.getByRole("button", { name: /^View Interstellar Shores/ })).toBeVisible();
  await search.getByRole("button", { name: /^View Interstellar Drift/ }).tap();
  expect(catalog.searches).toEqual(["1:Interstellar", "2:Interstellar"]);
  const sheet = page.getByRole("dialog", { name: "Interstellar Drift" });
  await expect(sheet).toContainText("Eva Loring");
  await expect(sheet).toContainText("1h 52m");
  await expect(sheet).toContainText("A family returns to the coast.");
  await expect(sheet.locator(".tmdb-cast")).toContainText("Mae Leonard and Sam Daniels");
  await expect(sheet.getByRole("link", { name: "Watch trailer" })).toHaveAttribute("href", "https://www.youtube.com/watch?v=a1B2c3D4e5F");
  await expect(sheet.locator(".tmdb-backdrop")).toHaveAttribute("src", `https://image.tmdb.org/t/p/w780/scene${second}.jpg`);
  await sheet.getByRole("button", { name: "Watch later" }).tap();
  await expect(sheet.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
  const saved = await page.evaluate(() => localStorage.getItem("lumi-library-v1")!);
  expect(JSON.parse(saved).watchlist).toEqual([`tmdb-${second}`]);
  expect(saved).not.toContain(".jpg");
  await page.goto("/#watchlist");
  await page.reload();
  const card = page.getByRole("button", { name: /^View Interstellar Drift/ });
  await expect(card.locator(".tmdb-poster")).toHaveAttribute("data-loaded", "true");
  catalog.offline = true;
  await page.reload();
  await expect(card.locator(".poster svg")).toBeVisible();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("lumi-library-v1")!).watchlist)).toEqual([`tmdb-${second}`]);
  await card.tap();
  await expect(sheet.getByRole("button", { name: "Saved" })).toHaveAttribute("aria-pressed", "true");
});

test("broken images leave French movie details, trailer and cover usable on a narrow phone", async ({ page }) => {
  const catalog = await mockCatalog(page);
  catalog.brokenImages = true;
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript(() => localStorage.setItem("lumi-language", "fr"));
  await page.goto("/");
  await page.locator(".library-grid .movie-open").filter({ hasText: "Interstellar" }).first().tap();
  const sheet = page.getByRole("dialog", { name: "Interstellar" });
  await expect(sheet).toContainText("Distribution");
  await expect(sheet.getByRole("link", { name: "Voir la bande-annonce" })).toBeVisible();
  await expect.poll(() => catalog.images.some((url) => url.endsWith("/scene157336.jpg"))).toBe(true);
  await expect(sheet.locator(".tmdb-poster, .tmdb-backdrop")).toHaveCount(0);
  await expect(sheet.locator(".film-detail .poster svg")).toBeVisible();
  expect(catalog.languages.every((language) => language === "fr")).toBe(true);
  expect(await sheet.locator(".dialog-body").evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("TMDB failure leaves local matches, manual entry and an explicit Wikidata fallback", async ({ page }) => {
  const catalog = await mockCatalog(page);
  catalog.offline = true;
  const queries: string[] = [];
  await page.route("https://www.wikidata.org/w/rest.php/**", (route) => {
    queries.push(new URL(route.request().url()).searchParams.get("q") ?? "");
    return route.fulfill({ json: { results: [] } });
  });
  await page.goto("/");
  await page.getByRole("banner").getByRole("button", { name: "Search movies" }).tap();
  const search = page.getByRole("dialog", { name: "Search movies" });
  await search.getByRole("textbox").fill("Interstellar");
  await search.getByRole("textbox").press("Enter");
  await expect(search).toContainText("TMDB is unavailable");
  expect(queries).toEqual([]);
  await expect(search.getByRole("button", { name: "Add a movie manually" })).toBeVisible();
  await search.getByRole("button", { name: "Search Wikidata" }).tap();
  await expect(search.getByRole("status")).toContainText("Wikidata · No matches");
  await expect(search.getByRole("heading", { name: /On this device/ })).toBeVisible();
  expect(queries).toEqual(["Interstellar"]);
  await search.getByRole("button", { name: /^View Interstellar 2014/ }).tap();
  await expect(page.getByRole("dialog", { name: "Interstellar" })).toContainText("Christopher Nolan");
});

test("new releases open from TMDB and shared rankings resolve outside the local catalog", async ({ page }) => {
  await mockCatalog(page);
  await page.setViewportSize({ width: 320, height: 620 });
  await page.goto("/");
  await page.getByRole("button", { name: "New releases" }).tap();
  const entry = page.getByRole("button", { name: /^View Sundays on the Pier/ });
  await expect(entry.locator(".tmdb-poster")).toHaveAttribute("data-loaded", "true");
  await expect(page.locator(".new-releases time").first()).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await entry.tap();
  await expect(page.getByRole("dialog")).toContainText("Eva Loring");
  await page.getByRole("button", { name: "Close dialog" }).tap();
  await page.goto(`/#friends/tmdb-${second},interstellar`);
  await expect(page.locator(".shared .row-info strong")).toHaveText(["Interstellar Drift", "Interstellar"]);
});
