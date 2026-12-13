# Lumi

<!-- impeccable:product-schema 1 -->

## Platform

iPhone-first web app, with a bundled Capacitor iOS app for Xcode and future App Store release.

## Confirmed brief

Lumi brings Beli-style personal ranking and social discovery to movies. Its visual direction takes cues from Beacons’ current product and iPhone interfaces. The founder intends to grow Lumi into a lasting business; the first release should establish usefulness before monetization. No money may be spent on this work, and no paid service may be added. Tested changes go to main throughout development.

## People and purpose

After watching a film, remember how it compares with films you know. Before movie night, find something saved that fits your time. A friend can open a shared ranking and save a recommendation without creating an account.

## Primary workflows

1. Find a film through the starter selection, multilingual public search or manual entry.
2. Bookmark it for later, or choose liked, okay or disliked and place it through comparisons.
3. Filter a watchlist by genre and runtime; rank a watched film to remove its bookmark.
4. Share a snapshot of up to ten public movie titles. Compare the order of films both viewers ranked.
5. Export a private library backup and restore it on another browser or the native app.

## Boundaries

- Personal libraries start empty. Samples cannot appear as the viewer’s own history.
- A ranked film occurs once and is absent from the watchlist. Cancelled comparisons leave both collections intact.
- Position is personal; Lumi does not fabricate critic scores or precise preference ratings.
- Notes and reactions remain private. Shared links contain only public film identifiers and their order.
- Data stays in browser or app storage. There is no account service, automatic synchronization or real-time social network.
- The interface supports English, Spanish and French. Wikidata search may return additional title languages, with coverage varying by film.
- Public search is free and unauthenticated. It must be bounded, cancellable and recoverable through manual entry.
- Unknown facts remain unknown. Zero runtime must never be shown as a factual duration.
- Native and browser libraries are separate. Export and restore are the explicit migration path.
- Site pages have no maker credits or developer-repository links. Help and privacy remain accessible.

## Product principles

Give the next action a clear place. Keep repeated decisions quick. Make mistakes reversible. Describe data and recommendation behavior honestly. Design for touch first and preserve keyboard, screen-reader and zoom access.

## Release constraints

The web release is static on GitHub Pages under lumi.bhanusadhu.com. No request starts a server function or database query. Named crawler blocks and query-route exclusions ship in robots.txt. The unused Vercel project retains its crawler-deny setting and has automatic deployments disconnected to avoid metered builds.

The native shell uses the same production assets locally. App Store release still needs signing, a reviewed listing, physical-device checks and verified artwork rights. Fastlane prepares builds and uploads; it does not establish approval. See [release preparation](docs/ios-release.md), [product decisions](docs/product-decisions.md) and [business direction](docs/business.md).
