import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

const storageKey = "lumi-library-v1";
const browserErrors = new WeakMap<Page, string[]>();

async function openSearch(page: Page) {
  await page.getByRole("button", { name: "Log a film", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Find your next story." });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function openFilm(page: Page, title: string) {
  const search = await openSearch(page);
  await search.getByRole("textbox", { name: "Search films" }).fill(title);
  await search
    .locator(".search-result")
    .filter({ has: page.getByText(title, { exact: true }) })
    .click();
  const detail = page.getByRole("dialog", { name: title, exact: true });
  await expect(detail).toBeVisible();
  return detail;
}

async function readSavedLibrary(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key) || "{}"),
    storageKey,
  );
}

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  browserErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Your next great watch." }),
  ).toBeVisible();
});

test("mobile film actions stay below artwork for short and long descriptions", async ({
  page,
}) => {
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    for (const title of [
      "Everything Everywhere All at Once",
      "Interstellar",
      "Spirited Away",
    ]) {
      const detail = await openFilm(page, title);
      const poster = await detail.locator(".film-detail > img").boundingBox();
      const actions = await detail.locator(".detail-actions").boundingBox();
      expect(poster).not.toBeNull();
      expect(actions).not.toBeNull();
      expect(actions!.y).toBeGreaterThanOrEqual(poster!.y + poster!.height);
      await page.keyboard.press("Escape");
    }
  }
});

test.afterEach(async ({ page }) => {
  expect(browserErrors.get(page), "Unexpected browser runtime errors").toEqual(
    [],
  );
});

test("saves and removes a film from the watchlist across reloads", async ({
  page,
}) => {
  const feature = page.getByRole("region", { name: "Featured film" });
  await feature
    .getByRole("button", { name: "Save Interstellar to watchlist" })
    .click();
  await page.reload();
  await expect(
    feature.getByRole("button", { name: "Remove Interstellar from watchlist" }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Main navigation", exact: true })
    .getByRole("link", { name: "Watchlist" })
    .click();
  await expect(
    page.getByRole("button", { name: "View Interstellar", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Remove Interstellar from watchlist" })
    .click();
  await expect(
    page.getByRole("button", { name: "View Interstellar", exact: true }),
  ).toHaveCount(0);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "View Interstellar", exact: true }),
  ).toHaveCount(0);
  expect((await readSavedLibrary(page)).watchlist).not.toContain(
    "interstellar",
  );
});

test("searches by director and offers recovery from no results", async ({
  page,
}) => {
  const dialog = await openSearch(page);
  const input = dialog.getByRole("textbox", { name: "Search films" });
  await input.fill("Celine Song");
  await expect(dialog.locator(".search-result")).toHaveCount(1);
  await expect(dialog.locator(".search-result")).toContainText("Past Lives");
  await input.fill("A film that is not in this catalog");
  await expect(
    dialog.getByRole("heading", { name: "No film by that name. Yet." }),
  ).toBeVisible();
  await expect(dialog.locator(".search-result")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Browse every film" }).click();
  await expect(input).toHaveValue("");
  await expect(dialog.locator(".search-result")).toHaveCount(20);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("finishes head-to-head comparisons and inserts the film at the chosen rank", async ({
  page,
}) => {
  const detail = await openFilm(page, "Interstellar");
  await detail.getByRole("button", { name: "Want to watch" }).click();
  await detail.getByRole("button", { name: "I’ve seen this" }).click();
  const comparison = page.getByRole("dialog", {
    name: "Which would you watch again?",
  });
  await expect(comparison).toBeVisible();
  for (let step = 0; step < 4 && (await comparison.count()); step += 1) {
    await comparison
      .locator(".compare-movie")
      .filter({ has: page.getByText("Interstellar", { exact: true }) })
      .click();
    // Respect the comparison's short duplicate-click guard before another deliberate choice.
    await page.waitForTimeout(220);
  }
  await expect(comparison).toHaveCount(0);
  const saved = await readSavedLibrary(page);
  expect(saved.ranked[0]).toBe("interstellar");
  expect(saved.ranked).toHaveLength(7);
  expect(saved.watchlist).not.toContain("interstellar");
  await page.goto("/#rankings");
  await expect(page.locator(".ranking-row").first()).toContainText(
    "Interstellar",
  );
  await page.reload();
  await expect(page.locator(".ranking-row").first()).toContainText(
    "Interstellar",
  );
});

test("cancelling midway leaves the existing order intact", async ({ page }) => {
  await page.goto("/#rankings");
  const before = await page
    .locator(".ranking-row .movie-name")
    .allTextContents();
  const detail = await openFilm(page, "Interstellar");
  await detail.getByRole("button", { name: "I’ve seen this" }).click();
  const comparison = page.getByRole("dialog", {
    name: "Which would you watch again?",
  });
  await comparison
    .locator(".compare-movie")
    .filter({ has: page.getByText("Interstellar", { exact: true }) })
    .click();
  await expect(comparison.locator(".rank-step")).toContainText("Comparison 2");
  await comparison.getByRole("button", { name: "Close dialog" }).click();
  await expect(page.locator(".ranking-row .movie-name")).toHaveText(before);
  await page.reload();
  await expect(page.locator(".ranking-row .movie-name")).toHaveText(before);
});

test("saves a private note and restores it without interpreting markup", async ({
  page,
}) => {
  const note =
    "Watched with Jo — 王秀英\nThe ending stayed with me. <b>Watch again</b>";
  let detail = await openFilm(page, "Past Lives");
  await detail
    .getByRole("textbox", { name: "A note for your future self" })
    .fill(note);
  await detail.getByRole("button", { name: "Save note" }).click();
  await expect(
    detail.getByRole("button", { name: "Save note" }),
  ).toBeDisabled();
  await page.reload();
  detail = await openFilm(page, "Past Lives");
  await expect(
    detail.getByRole("textbox", { name: "A note for your future self" }),
  ).toHaveValue(note);
  expect((await readSavedLibrary(page)).notes["past-lives"]).toBe(note);
});

test("filters and sorts the watchlist without changing saved order", async ({
  page,
}) => {
  await page.goto("/#watchlist");
  const titles = page.locator(".library-grid .movie-name");
  await expect(titles).toHaveText([
    "Past Lives",
    "Perfect Days",
    "Dune: Part Two",
  ]);
  await page
    .getByRole("combobox", { name: "Sort watchlist" })
    .selectOption("title");
  await expect(titles).toHaveText([
    "Dune: Part Two",
    "Past Lives",
    "Perfect Days",
  ]);
  await page
    .getByRole("combobox", { name: "Sort watchlist" })
    .selectOption("shortest");
  await expect(titles).toHaveText([
    "Past Lives",
    "Perfect Days",
    "Dune: Part Two",
  ]);
  await page
    .getByRole("combobox", { name: "Filter by genre" })
    .selectOption("Sci-Fi");
  await expect(titles).toHaveText(["Dune: Part Two"]);
  await expect(page.locator(".collection-count")).toHaveText("1 film");
  await page
    .getByRole("combobox", { name: "Filter by genre" })
    .selectOption("Animation");
  await expect(
    page.getByRole("heading", { name: "No films in this genre yet." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Show all films" }).click();
  await expect(titles).toHaveCount(3);
  await page.reload();
  await expect(titles).toHaveText([
    "Past Lives",
    "Perfect Days",
    "Dune: Part Two",
  ]);
});

test("resets the sample library and ranks the first film", async ({ page }) => {
  await page.goto("/#profile");
  await page
    .getByRole("button", { name: "Start with an empty library" })
    .click();
  let reset = page.getByRole("dialog", {
    name: "Make room for your own story?",
  });
  await reset.getByRole("button", { name: "Keep my library" }).click();
  await expect(page.locator(".profile-stats")).toContainText("6");
  await page
    .getByRole("button", { name: "Start with an empty library" })
    .click();
  reset = page.getByRole("dialog", { name: "Make room for your own story?" });
  await reset.getByRole("button", { name: "Start fresh" }).click();
  expect(await readSavedLibrary(page)).toEqual({
    ranked: [],
    watchlist: [],
    notes: {},
    likes: [],
    following: [],
  });
  const detail = await openFilm(page, "Past Lives");
  await detail.getByRole("button", { name: "I’ve seen this" }).click();
  const ranking = page.getByRole("dialog", { name: "Your first favorite." });
  await expect(ranking).toBeVisible();
  await ranking.getByRole("button", { name: "Rank Past Lives #1" }).click();
  expect((await readSavedLibrary(page)).ranked).toEqual(["past-lives"]);
  await page.goto("/#rankings");
  await expect(page.locator(".ranking-row")).toHaveCount(1);
  await expect(page.locator(".ranking-row")).toContainText("Past Lives");
});

test("supports keyboard search, focus trapping, and escape dismissal", async ({
  page,
}) => {
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog", { name: "Find your next story." });
  await expect(
    dialog.getByRole("textbox", { name: "Search films" }),
  ).toBeFocused();
  for (let index = 0; index < 24; index += 1) await page.keyboard.press("Tab");
  expect(
    await dialog.evaluate((element) =>
      element.contains(document.activeElement),
    ),
  ).toBe(true);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("likes a sample review without losing keyboard focus and persists the change", async ({
  page,
}) => {
  await page.goto("/#friends");
  const like = page.getByRole("button", { name: "Like Maya Chen's review" });
  await like.focus();
  await page.keyboard.press("Enter");
  const liked = page.getByRole("button", { name: "Unlike Maya Chen's review" });
  await expect(liked).toHaveAttribute("aria-pressed", "true");
  await expect(liked).toBeFocused();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Unlike Maya Chen's review" }),
  ).toHaveAttribute("aria-pressed", "true");
});

test("renders all main views and the long-title detail at 320px without horizontal overflow", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 780 });
  for (const view of [
    "discover",
    "watchlist",
    "rankings",
    "friends",
    "profile",
  ]) {
    await page.goto(`/#${view}`);
    await expect(
      page.getByRole("navigation", { name: "Mobile navigation" }),
    ).toBeVisible();
    const widths = await page.evaluate(() => ({
      document: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
    }));
    expect(
      widths.document,
      `${view} overflows the viewport`,
    ).toBeLessThanOrEqual(widths.viewport);
  }
  const detail = await openFilm(page, "Everything Everywhere All at Once");
  await expect(
    detail.getByRole("heading", { name: "Everything Everywhere All at Once" }),
  ).toBeVisible();
  const widths = await detail.evaluate((element) => ({
    content: element.scrollWidth,
    box: element.clientWidth,
  }));
  expect(widths.content).toBeLessThanOrEqual(widths.box);
});

test("has no serious or critical accessibility violations across main screens and dialogs", async ({
  page,
}) => {
  test.setTimeout(60_000);
  async function checkAccessibility(surface: string) {
    await page.evaluate(async () => {
      await Promise.all(
        document
          .getAnimations()
          .filter(
            (animation) =>
              animation.effect?.getComputedTiming().iterations !== Infinity,
          )
          .map((animation) => animation.finished.catch(() => undefined)),
      );
    });
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21aa"])
      .analyze();
    const violations = results.violations
      .filter((violation) =>
        ["serious", "critical"].includes(violation.impact || ""),
      )
      .map((violation) => ({
        rule: violation.id,
        nodes: violation.nodes.map((node) => ({
          target: node.target,
          reason: node.failureSummary,
        })),
      }));
    expect.soft(violations, `Accessibility issues on ${surface}`).toEqual([]);
  }
  for (const view of [
    "discover",
    "watchlist",
    "rankings",
    "friends",
    "profile",
  ]) {
    await page.goto(`/#${view}`);
    await checkAccessibility(view);
  }
  const search = await openSearch(page);
  await checkAccessibility("search dialog");
  await search.getByRole("button", { name: "Close dialog" }).click();
  const detail = await openFilm(page, "Past Lives");
  await checkAccessibility("movie detail");
  await detail.getByRole("button", { name: "I’ve seen this" }).click();
  await checkAccessibility("ranking comparison");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close dialog" })
    .click();
  await page.goto("/#discover");
  await page.locator(".circle-person").filter({ hasText: "Maya Chen" }).click();
  await checkAccessibility("sample friend profile");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close dialog" })
    .click();
  await page.goto("/#profile");
  await page
    .getByRole("button", { name: "Start with an empty library" })
    .click();
  await checkAccessibility("reset confirmation");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Close dialog" })
    .click();
  await page.setViewportSize({ width: 320, height: 780 });
  await page.goto("/#discover");
  await checkAccessibility("mobile discovery");
});
