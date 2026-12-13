# Lumi

**Rank movies two at a time, compare favorites with friends and pick what to watch tonight.**

**[Try it → lumi.bhanusadhu.com](https://lumi.bhanusadhu.com)** · Start without an account in English, Spanish or French.

Sign in under **You** to sync your library. Verify your email to follow friends and choose who sees your rankings.

<p align="center">
  <img src="docs/screenshots/demo.gif" width="300" alt="On iPhone, a viewer ranks La La Land above Dune Part Two and saves Whiplash from the resulting recommendations.">
</p>

## The problem

If you gave two films four stars, which one would you recommend first? A friend choosing a movie tonight needs that distinction, plus a way to remember the title.

**The goal is to turn a movie you liked into a choice you’ll actually watch.**

## How it works

1. **Pick a film you’ve seen.** Tap a cover, search by title or add a missing film yourself.
2. **Choose a reaction.** Like both *La La Land* and *Dune: Part Two*? Lumi asks which you preferred.
3. **Save a suggestion.** The demo recommends *Whiplash* because it shares a director with *La La Land*. Find it later by runtime or genre.
4. **Compare with a friend.** With three films in common, agreeing on two of the three possible pairs gives **67%** agreement. With fewer than two films in common, Lumi skips the percentage.

![Lumi on desktop with three films to rank and a row of movies to save below the genre and runtime controls](docs/screenshots/desktop.png)

## Product decisions

| Decision | Trade-off |
| --- | --- |
| Start as a guest | Rank immediately. Moving devices takes a backup or an explicit import into an account. |
| Group films by reaction | One extra tap keeps favorites out of comparisons with films you disliked. |
| Recommend by director and genre | Suggestions are easy to explain. Missing credits and short histories limit the matches. |
| Offer two ways to share | Anyone with a link can keep a snapshot of up to **10** public titles. Following a changing list of up to **25** requires verification and approval. Notes, manual entries and watchlists stay private. |
| Open the streaming service | Checking a film means leaving Lumi. Only the provider can confirm regional access under your plan. |

[Product decisions and validation plan](docs/product-decisions.md) · [Catalog and streaming limits](docs/streaming.md)

## Architecture

```mermaid
flowchart TD
  subgraph sources["Movie sources"]
    direction LR
    bundled["Starter films"] ~~~ remote["Wikidata"] ~~~ manual["Manual entries"]
  end
  subgraph device["Browser or iPhone"]
    direction LR
    picks["Comparisons"] --> library["Local library"] --> suggestions["Recommendations"]
    suggestions -.-> picks
  end
  subgraph cloud["Optional sync"]
    direction LR
    auth["Firebase Auth"] --> token["Client ID token"] --> api["Neon Function"] <--> db["PostgreSQL"]
  end
  sources --> device
  device <-->|Signed-in edits| cloud
```

The web and iPhone apps rank films locally and search Wikidata directly. The [API](backend/api.ts) checks identity and approval before returning a friend’s ordered public film IDs.

## Hard problems

**Short comparisons.** Each choice halves the remaining range. [Tests](src/lib/library.test.ts) cover all **129** positions among **128** films in at most **8** comparisons each.

**Slow searches.** [Two failed searches](docs/validation.md) for *Inception* prompted a [fallback](src/lib/movie-search.ts) to individual Wikidata records. In one live check, *The Matrix* hit the **4-second** batch timeout and returned with four provider links in **4.88 seconds** total.

**Lost responses.** The [client](src/lib/account-sync.ts) retries with the original request ID and revision so the [server](backend/store.ts) recognizes duplicates. An [integration test](backend/tests/interop.mjs) sends the same change twice across a relaunch and records **1** revision. Competing edits to the same note require an explicit choice.

## Results

| Check | What passed |
| --- | --- |
| **109** client tests | Ranking, taste comparisons, catalog recovery, sharing and account state |
| **33** backend tests | Identity checks, private data boundaries, moderation and deletion |
| **6** integration scenarios | Real client edits through the API and the restricted PostgreSQL role |
| **31** guest browser tests | Desktop Chrome and iPhone WebKit journeys, including keyboard focus, touch targets and automated accessibility checks |
| **27** account WebKit tests | Isolated identity fixtures for signup, conflicts, invitations, account switching and recovery |

**Live service check.** [Two disposable accounts](docs/live-checks.md) exercised verification, password reset, sync, approved follows, ranking privacy, reporting, blocking and deletion on Firebase and Neon. The reset email landed in spam.

**iPhone release.** Apple distribution signing and export passed for **1.0, build 1**. The simulator opened the invitation and sign-in screens. No credentials were entered there. App Store Connect upload and review submission are pending.

Repeat use and the share of recommendations people watch remain unmeasured.

## How it was built

1. **Personal library.** Local rankings and bookmarks came first.
2. **Phone redesign.** Multilingual search and an empty library replaced the sample experience.
3. **Discovery.** Service links and a saved selection of recent films broadened the catalog.
4. **Accounts.** Cross-device editing introduced conflicts, replay protection and recovery after interrupted deletion.
5. **Distribution.** Original title art replaced demonstration posters. The web and Xcode builds now share one verified account configuration.

## Tech stack

| Layer | Technology |
| --- | --- |
| Interface | React, TypeScript, Vite, Radix UI |
| iPhone | Capacitor, Xcode, Fastlane |
| Hosting and identity | Firebase Hosting and Authentication on Spark |
| Account service | Node.js, Neon Functions and PostgreSQL on Neon Free |
| Checks | Vitest, Node test runner, PGlite, Playwright, axe and XCTest |

[Free-plan limits](docs/costs.md) can interrupt online service. The app keeps a local copy and retries pending changes when connectivity returns.

## Run it locally

Use Node.js 24. Guest mode works without credentials.

```bash
npm ci && npm ci --prefix backend          # Install the client and API dependencies
npm run dev                               # Open the printed address, then stop the server before browser tests
npm run check && npm test                 # Type-check and run client tests
npm test --prefix backend                 # Exercise the API without cloud credentials
npm run test:interop --prefix backend      # Send client changes through the local database
npx playwright install webkit             # Guest tests also use installed Chrome
npm run test:e2e && npm run test:accounts  # Run guest journeys and isolated account tests
```

For a configured release, supply the four public settings in [.env.example](.env.example). `npm run build:release` verifies the live API and builds the static site for [Firebase Hosting](firebase.json). On macOS, `npm run ios:release` also copies that build into Xcode. Follow the [iPhone setup](docs/ios-release.md) for the Capacitor CLI and signing.

## Project structure

```text
src/components/   Ranking, discovery, accounts and friends
src/lib/          Library rules, search, translations and sync
backend/          API, PostgreSQL schema and access controls
tests/            Browser journeys and isolated account fixtures
ios/App/          Xcode project and native UI tests
fastlane/         Signing, screenshots and release tasks
docs/             Research, service limits and release evidence
```

## What’s next

- Verify the signed build on physical iPhones, including invitation handling, sign-in, sharing and backup transfer. Finish the [App Store checks](docs/app-store-readiness.md).
- Investigate reset email delivery and test recovery across inbox providers.
- [Observe ten viewers](docs/business.md) ranking three films and saving a fourth. Then ask five pairs to choose a movie together and follow up on what they watched.
