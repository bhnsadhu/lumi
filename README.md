# Lumi

**A personal movie ranking app for people who decide what to watch together.**

**[Try Lumi → lumi.bhanusadhu.com](https://lumi.bhanusadhu.com/)** · Free guest preview in English, Spanish and French.

<img src="docs/screenshots/demo.gif" width="390" alt="Rank La La Land above Dune: Part Two, find a recommendation based on its director, and save the next movie." />

The iPhone app bundles the same interface locally. Accounts, library synchronization and approved friendships are implemented, but their production services are not connected yet. App Store release requires those features and the remaining [launch checks](docs/app-store-readiness.md).

## The problem

A favorite-movies list helps remember what mattered. A watchlist helps decide what comes next. Neither is very useful if adding a film takes too long, unfamiliar ratings dictate the order, or sharing exposes private notes.

Lumi starts with the viewer's own comparisons. It connects that history to a short explanation for the next suggestion and lets friends exchange public rankings separately from their private libraries.

**Success means returning after another film, keeping a useful personal order and choosing a movie from a friend's recommendation.** These outcomes still need real-user measurement.

## How it works

1. **Find a film.** Search the starter selection or the public multilingual catalog. Add a manual entry if a title is missing or the service is unavailable.
2. **Choose a reaction.** Mark a film liked, okay or disliked, then compare it with films in that group. Nothing enters a new library until the viewer chooses it.
3. **Choose the next watch.** Filter by genre and runtime, follow a recommendation's stated reason, or save a title. Service shortcuts help check where to watch.
4. **Keep it personal.** Add private notes and optional viewing history. Export a backup and confirm before replacing a library on restore.
5. **Share deliberately.** A snapshot link includes public film IDs and their order. The account implementation adds invitations and approved follows while keeping notes, watchlists and service preferences private.

<img src="docs/screenshots/comparison.png" width="390" alt="An iPhone comparison sheet asks whether La La Land or Dune: Part Two belongs higher in the viewer's ranking." />

## Product decisions

| Decision | Trade-off |
| --- | --- |
| Compare films within liked, okay and disliked groups. | A personal position is easier to explain than an invented precise score. A first film can still be number one by default, so its reaction remains visible. |
| Begin with an empty library and familiar suggestions. | The first visit needs a choice instead of prefilled history. The starter selection can miss someone's taste, so search and manual entry stay within reach. |
| Use original illustrated title cards. | The app gives up theatrical poster recognition in exchange for artwork it can distribute without a poster API subscription or unresolved image permissions. |
| Explain recommendations through a liked film's director or genre. | The reason is inspectable, but this simple method cannot infer tone or predict enjoyment. Recommendation quality is unmeasured. |
| Require approval for each follow direction. | A code alone cannot expose a ranking. Mutual following takes two approvals; private labels help recognize people without publishing their names. |
| Keep spending at zero and stop at free limits. | Static assets and activity-triggered sync reduce requests. Free services can still become unavailable; paid upgrades and overages are excluded. |

The [Beli research](docs/research/beli.md), [Beacons interface study](docs/research/beacons.md) and [decision record](docs/product-decisions.md) separate observed references from Lumi's choices.

## Architecture

```mermaid
flowchart TD
  subgraph Clients
    direction LR
    Web["Web app"] ~~~ Phone["Bundled iPhone app"] ~~~ Local["Private local copy"]
  end
  subgraph Catalog
    direction LR
    Starter["Starter facts and art"] ~~~ Wiki["Wikidata lookup"] ~~~ Manual["Manual entries"]
  end
  subgraph Accounts
    direction LR
    Auth["Firebase email sign-in"] --> API["Authenticated Lumi API"] --> DB["Neon Postgres"]
  end
  Clients --> Catalog
  Clients --> Accounts
```

The current web preview runs on static GitHub Pages with accounts disabled. The proposed account deployment uses Firebase Spark and Neon Free; the browser and native bundle authenticate separately. [Backend boundaries](docs/backend.md) and [hosting status](docs/deployment.md) explain the deployment gates.

Guest edits stay on the device. Account edits enter an owner-specific queue, then the API verifies identity and applies a database transaction. Friends receive a projection of public film IDs. Neither the catalog nor a friend's response receives private notes.

## Hard problems

**A catalog outage should not stop a library.** Live searches exposed failures in the graph-query path. The [search client](src/lib/movie-search.ts) now falls back to bounded item requests after a four-second graph deadline, respects cancellation and keeps manual entry available. A live fallback check found and saved *Inception*, then reopened its metadata with the provider blocked. Individual timings and their limits are in [validation](docs/validation.md).

**An acknowledgement can disappear after a successful save.** Retrying an ordinary write could duplicate an edit; advancing its base revision could overwrite another installation. The [sync queue](src/lib/account-sync.ts) keeps request IDs, acknowledged revisions and unresolved drafts across relaunch. The [transaction layer](backend/domain.ts) detects overlapping edits. Six integration scenarios cover real client requests through the HTTP handler and restricted PostgreSQL role, including lost responses and concurrent tabs.

**A ranking must remain coherent through a comparison.** Saving halfway through a comparison could remove a watchlist entry even after cancellation. The [ranking logic](src/lib/library.ts) commits placement and bookmark removal together, excludes the current film during reranking and preserves the original state on cancel. Browser tests exercise correction, cancellation and repeated completion.

**A browser build is not release evidence.** The iPhone shell needs its own lifecycle, safe areas and files. Native invitation tests cover cold launch, warm launch and rejected malformed URLs. XCUITest checks ranking, relaunch and the native backup share sheet. The [release gate](scripts/check-release.mjs) refuses upload without production account configuration and authenticated API boundaries; passing it still does not establish App Review readiness.

## Results

| Evidence | What it establishes |
| --- | --- |
| **76** client unit checks | Ranking, parsing, catalog recovery, queued synchronization and native-link handling pass locally. |
| **24** backend checks | Identity validation, restricted SQL permissions, approvals, blocks, private labels and deletion boundaries pass against the real schema with simulated identity responses. |
| **6** client/API/database integration scenarios | The actual sync client and request handler agree on restore, independent edits, conflicts, replay and response loss. |
| **28** browser checks | Desktop Chrome and iPhone WebKit cover guest flows, accessibility checks, translated layouts and storage behavior. |
| **3** interface languages | English, Spanish and French cover the app, account screens and policy navigation. Public movie-title coverage depends on Wikidata. |
| **43** client dependency notices, **2** runtime helpers and **1** Swift package | A build-based inventory checks the distributed license text and bundled font files. |

The separate **19-case** [account browser suite](tests/account.spec.ts) exercises identity screens, social flows and deletion recovery using a controlled identity fixture. It does **not** establish live Firebase delivery or provider configuration. [Native evidence](docs/native-validation.md) records simulator journeys and their exact scope.

Automated accessibility checks found no serious or critical violations on tested screens. They do not replace VoiceOver and physical-device checks. There are no measured retention, recommendation-quality or revenue results, and no App Store approval yet.

## How it was built

1. **Establish the movie loop.** Built discovery, watchlists and comparisons, then checked persistence and narrow layouts.
2. **Revisit the product assumptions.** Studied Beli and Beacons, removed invented personal history and made reaction-based ranking explicit.
3. **Package for iPhone.** Added bundled Capacitor assets, native backup sharing, signing preparation and repeatable simulator journeys.
4. **Expand discovery without a paid catalog.** Added public multilingual lookup, manual recovery, service preferences and recent release dates. Live failures led to the alternate search path.
5. **Build the private account boundary.** Added verified identity, transactional synchronization, approved friendships, reporting and deletion. Adversarial tests exposed revision and account-switch races.
6. **Prepare distribution evidence.** Replaced demonstration posters with original art, pinned browser compatibility and added license checks and release guards.

## Tech stack

| Layer | Technology |
| --- | --- |
| Interface | React, TypeScript, Vite, Radix Dialog, Lucide, Onest and Inter |
| iPhone | Capacitor, SwiftUI host, native App, Filesystem and Share plugins; iOS 16.4 minimum |
| Identity and API | Firebase Authentication client; Node request handler with JOSE verification and Zod validation |
| Data | Local library and durable account queue; PostgreSQL transactions through a restricted server role |
| Catalog | Bundled facts, original SVG title art and official Wikidata endpoints |
| Verification | Vitest, Playwright, axe, PGlite PostgreSQL and XCUITest |
| Deployment | Current guest preview: GitHub Pages; planned accounts: Spark and Neon Free; no billing or paid overages |

## Run it locally

```bash
# Node 24; install the web and API dependencies.
npm ci
npm ci --prefix backend

# Start the guest app.
npm run dev

# Check types and local behavior.
npm run check
npm test
npm run check --prefix backend
npm test --prefix backend
npm run test:interop --prefix backend

# Build, check distributed notices, and exercise browser journeys.
npm run build
npm run licenses:check
npm run test:e2e -- --workers=2
npm run test:accounts
```

[.env.example](.env.example) lists the four public client settings. Leave them blank for guest mode; database credentials and signing keys never belong in `VITE_` settings. The account browser suite supplies its own isolated fixture and needs no cloud credentials.

Pushes to `main` run the [verification workflow](.github/workflows/check.yml) while the repository is public. New hosted artifact uploads are paused until a zero-dollar storage cap is verified; the current preview stays live. See [cost controls](docs/costs.md). Native builds use the user-installed Capacitor CLI and Fastlane; see [iPhone release preparation](docs/ios-release.md). No lane automatically submits a build for review.

## Project structure

```text
src/components/         Discovery, ranking, account and friends screens
src/lib/                Library rules, catalog clients, identity and sync
backend/                API, PostgreSQL schema, grants and security tests
tests/                  Desktop, iPhone WebKit and account journeys
public/                 Static policy pages, icons, crawler rules and licenses
ios/App/                Native shell and XCUITest capture workflow
fastlane/               Build lanes, localized listing and iPhone screenshots
scripts/                Release and dependency-notice checks
docs/                   Research, decisions, evidence and launch gaps
PRODUCT.md              Product boundaries and release requirements
```

## What's next

- Connect only free production identity and database services, then verify mail delivery, two real accounts, offline recovery, revocation and full deletion.
- Move account-enabled web hosting off the guest-preview host before enabling authentication there.
- Establish moderation ownership, report handling and retention rules; finalize the matching privacy declarations.
- Test the signed account-enabled build on a physical iPhone, including the minimum supported OS, VoiceOver and files.
- Review the final listing and screenshots, create the App Store record and progress through TestFlight before App Review.
- Measure whether people return after a film and use a friend's recommendation before choosing a revenue experiment. The [business plan](docs/business.md) contains hypotheses, not a forecast.

[Product decisions](docs/product-decisions.md) · [Backend](docs/backend.md) · [Native validation](docs/native-validation.md) · [App Store readiness](docs/app-store-readiness.md)
