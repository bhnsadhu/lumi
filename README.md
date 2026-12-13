# Lumi

**A personal movie journal that turns head-to-head choices into a ranked list of favorites.**

![Search for Interstellar, compare it with ranked films, and see it enter the top of the Lumi ranking](docs/screenshots/demo.gif)

## The problem

Movie lovers accumulate watchlists, but deciding what to watch and remembering what they loved are different jobs. Lumi connects them: rank films through direct comparisons, then browse recommendations shaped by that order. The first version explores a Beli-inspired experience for movies with a small catalog and a sample social circle.

**The goal: leave with a movie to watch and a clearer record of your own taste.**

## How it works

1. **Find a film.** Search by title, director, year, or genre; browse the catalog or recommendations.
2. **Save it for later.** Add it to a watchlist, then sort by title or runtime when choosing a movie night.
3. **Rank what you watched.** Choose between pairs of films until the new film has a place in your list. Canceling leaves the list unchanged.
4. **Make it personal.** Write private notes, adjust rankings, and compare the order of shared favorites with sample profiles.
5. **Keep your library.** Changes persist in this browser. Export the library as JSON, or clear the sample data and start fresh.

<img src="docs/screenshots/mobile.png" alt="Lumi Discover on a phone with movie artwork and bottom navigation" width="300" />

[View the desktop screen](docs/screenshots/desktop.png)

## Product decisions

| Decision | Trade-off |
| --- | --- |
| Compare films instead of assigning stars | Builds an explicit order, but asks for several choices when adding a film. |
| Bundle a curated catalog | Browsing needs no API key or per-search request; discovery is limited to the included films. |
| Keep data in the browser | No account setup or backend dependency; no device sync or recovery after browser data is cleared. |
| Seed a sample library and circle | Makes the interaction understandable immediately; the social experience is a demonstration. |
| Recommend from ranked genres | Deterministic and inspectable, but cannot capture every reason someone likes a film. |

## Architecture

```mermaid
flowchart TD
  subgraph Bundled
    direction LR
    Catalog["Movie catalog"] ~~~ Artwork["WebP artwork"]
  end
  subgraph Browser
    direction LR
    UI["React views"] --> Logic["Ranking and recommendations"] --> Storage["localStorage"]
    Storage -. "Reload" .-> UI
  end
  Bundled --> Browser
  Browser --> Export["JSON download"]
```

The app runs entirely in the browser. Vite produces static files; hash navigation, filters, comparisons, and persistence do not invoke a backend. Film metadata and artwork sources are recorded in [catalog sources](docs/catalog-sources.md).

## Hard problems

**Placing a film without scoring everything again.** The comparison flow narrows an insertion range through binary search. A completed choice inserts the film once; re-ranking first removes its existing occurrence. [Ranking and storage logic](src/lib/library.ts) covers duplicate repair, bounds, and immutable updates.

**Keeping stored data usable.** Browser storage can be blocked, malformed, or left by an older version. Loading validates IDs, deduplicates collections, removes already-ranked films from the watchlist, and preserves deliberate empty lists. Failed writes leave the current session usable and surface a warning.

**Making “taste match” explainable.** The percentage is the share of common film pairs ordered the same way. It appears only after **2 shared films** and is an ordering comparison, not a prediction of friendship. Recommendations separately weight genres by rank and reduce repeated genres as the shelf fills.

## Results

- **29 unit tests pass:** persistence recovery, collection invariants, ranking insertion, pairwise taste agreement, and recommendation filtering and variety. See [library tests](src/lib/library.test.ts).
- **12 browser tests pass** against the production build, covering saved changes, comparisons, cancellation, notes, filters, keyboard focus, poster/action separation, and layouts at **320px**. Axe found no serious or critical violations across **11 surfaces**: five views, five dialogs, and mobile Discover. See [browser tests](tests/lumi.spec.ts).
- TypeScript checking and the production build pass. [GitHub Actions](.github/workflows/check.yml) runs checks, unit tests, a build, and browser tests on pushes to main and pull requests.
- The catalog includes **20 films** and locally stored posters; no movie API credentials are required.

Recommendation quality, retention, and real social usage have not been measured. This version has no live accounts or shared database.

## Tech stack

| Layer | Technology |
| --- | --- |
| Interface | React, TypeScript, CSS |
| Accessible components | Radix Dialog, Lucide icons, Sonner notifications |
| Typography | Self-hosted Instrument Sans and Instrument Serif |
| Data | Bundled movie metadata, WebP assets, localStorage |
| Build and testing | Node.js 22.12+, Vite, Vitest, Playwright, axe-core |

## Run it locally

```bash
# Install dependencies and start the app
npm ci
npm run dev

# Check types, run unit tests, and create the static build
npm run check
npm test
npm run build

# Browser tests (requires Google Chrome locally)
npm run test:e2e
```

No application environment variables are required. Browser tests build and serve production automatically; `LUMI_BASE_URL=http://localhost:4173 npm run test:e2e` targets an existing preview. CI uses bundled Chromium.

Deploy `dist/` to a static host; no server functions are needed. [robots.txt](public/robots.txt) blocks named crawlers and query-string URLs. No deployment is configured; a Vercel deployment also needs the project's crawler-deny setting.

## Project structure

```text
src/App.tsx            Views, dialogs, and interaction flows
src/styles.css         Responsive layout and visual system
src/lib/movies.ts      Curated movie catalog
src/lib/library.ts     Persistence, ranking, and recommendations
public/               Posters, backdrop, icon, and crawler rules
docs/                 Design direction, sources, and screenshots
```

## What's next

- The catalog is finite; integrate a searchable movie source with caching.
- Follows, likes, and profiles are samples; add accounts and a real social graph.
- JSON export has no corresponding import flow yet; add restore before cloud sync.
- Compare recommendation choices with actual viewing decisions, then evaluate whether pairwise ranking earns its extra steps.
- Validate touch behavior on physical phones and expand browser coverage.

[Product brief](PRODUCT.md) · [Design direction](docs/design.md) · [Catalog sources](docs/catalog-sources.md)
