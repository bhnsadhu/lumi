# Lumi

<!-- impeccable:product-schema 1 -->

## Platform

iPhone-first web app, with a bundled Capacitor iOS app for Xcode and future App Store release.

## Confirmed brief

Lumi brings Beli-style personal ranking and social discovery to movies. Its visual direction takes cues from Beacons’ current product and iPhone interfaces. Lumi is a free project for people to use, with no ads, subscriptions or revenue goal. No money may be spent on this work, and no paid service may be added. Tested changes go to main throughout development.

## People and purpose

After watching a film, remember how it compares with films you know. Before movie night, find something saved that fits your time. Friends can request access to each other's rankings. A separate shared snapshot remains available without an account.

## Primary workflows

1. Find a film in the bundled catalog, through online search or through manual entry. Wikidata is always available as a search option. Paste a TMDB movie link to match it by number. With the catalog enabled, search TMDB directly in Lumi. Browse Indian cinema and filter movies by their original languages.
2. Bookmark it for later, or choose liked, okay or disliked and place it through comparisons.
3. Filter a watchlist by film language, genre and runtime; rank a watched film to remove its bookmark.
4. Create an optional email/password account, verify the email and synchronize a private library across installations. Resolve conflicting edits explicitly.
5. Invite a friend, approve a follow and compare the order of public films both viewers ranked. Keep notes, watchlists and service selections private.
6. Share a snapshot of up to ten public movie titles, or export a private backup and confirm before restoring it.

## Boundaries

- Personal libraries start empty. Samples cannot appear as the viewer’s own history.
- A ranked film occurs once and is absent from the watchlist. Cancelled comparisons leave both collections intact.
- Position is personal; Lumi does not fabricate critic scores or precise preference ratings.
- Notes and reactions remain private. Shared links contain only public film identifiers and their order.
- Guest libraries stay in browser or app storage. Account libraries keep a local copy and synchronize with the configured private service. Guests can rank and save films without signing in.
- The interface supports English, Spanish and French. Wikidata search may return additional title languages, with coverage varying by film.
- Public search is free and unauthenticated. It must be bounded, cancellable and recoverable through manual entry.
- Unknown facts remain unknown. Zero runtime must never be shown as a factual duration.
- Guest native and browser libraries are separate. An account can import a guest library with confirmation; signed-in installations share its cloud library. Export and restore also work without an account.
- Social access requires verified email and the recipient's approval. Blocking removes both directions of access. Reporting and in-app account deletion are required launch features.
- Films with a credited local poster keep it. With TMDB enabled, other films can show posters fetched from the approved image host. Original illustrations and title cards work offline. Imported metadata cannot supply image URLs.
- Site pages have no maker credits or developer-repository links. Help and privacy remain accessible.

## Product principles

Give the next action a clear place. Keep repeated decisions quick. Make mistakes reversible. Describe data and recommendation behavior honestly. Design for touch first and preserve keyboard, screen-reader and zoom access.

## Release constraints

The [account-enabled release](https://lumi-ba457.web.app) uses static Firebase Hosting and email sign-in on Spark. Neon Free runs the API and the database. See [deployment](docs/deployment.md) for the public domain and recovery procedure. No billing account, paid upgrade, payment card or automatic overage is permitted. If a free limit is reached, reduce or pause the affected service. Never spend to keep it running.

Named crawler blocks and query-route exclusions ship in robots.txt. The unused Vercel project retains its crawler-deny setting and has automatic deployments disconnected. Account endpoints reject unauthenticated calls before database access; public catalog calls are bounded and cached.

The signed iPhone app bundles the production website locally. Real accounts, sync and friends are required for the first App Store release. Two disposable accounts passed live recovery, sync and friendship checks. Physical-device tests, moderation operations, current release assets, privacy answers and a reviewed listing remain open. Hold upload and submission until product readiness. See [release preparation](docs/ios-release.md), [product decisions](docs/product-decisions.md) and [project scope](docs/business.md).
