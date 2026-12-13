# Lumi

<!-- impeccable:product-schema 1 -->

## Platform

iPhone-first web app, with a bundled Capacitor iOS app for Xcode and future App Store release.

## Confirmed brief

Lumi brings Beli-style personal ranking and social discovery to movies. Its visual direction takes cues from Beacons’ current product and iPhone interfaces. The founder intends to grow Lumi into a lasting business; the first release should establish usefulness before monetization. No money may be spent on this work, and no paid service may be added. Tested changes go to main throughout development.

## People and purpose

After watching a film, remember how it compares with films you know. Before movie night, find something saved that fits your time. Friends can request access to each other's rankings. A separate shared snapshot remains available without an account.

## Primary workflows

1. Find a film through the starter selection, multilingual public search or manual entry.
2. Bookmark it for later, or choose liked, okay or disliked and place it through comparisons.
3. Filter a watchlist by genre and runtime; rank a watched film to remove its bookmark.
4. Create an optional email/password account, verify the email and synchronize a private library across installations. Resolve conflicting edits explicitly.
5. Invite a friend, approve a follow and compare the order of public films both viewers ranked. Keep notes, watchlists and service selections private.
6. Share a snapshot of up to ten public movie titles, or export a private backup and confirm before restoring it.

## Boundaries

- Personal libraries start empty. Samples cannot appear as the viewer’s own history.
- A ranked film occurs once and is absent from the watchlist. Cancelled comparisons leave both collections intact.
- Position is personal; Lumi does not fabricate critic scores or precise preference ratings.
- Notes and reactions remain private. Shared links contain only public film identifiers and their order.
- Guest libraries stay in browser or app storage. Account libraries keep a local copy and synchronize with the configured private service. Account and social code is implemented, but production services are not configured yet. The public preview remains in guest mode.
- The interface supports English, Spanish and French. Wikidata search may return additional title languages, with coverage varying by film.
- Public search is free and unauthenticated. It must be bounded, cancellable and recoverable through manual entry.
- Unknown facts remain unknown. Zero runtime must never be shown as a factual duration.
- Guest native and browser libraries are separate. An account can import a guest library with confirmation; signed-in installations share its cloud library. Export and restore also work without an account.
- Social access requires verified email and the recipient's approval. Blocking removes both directions of access. Reporting and in-app account deletion are required launch features.
- Title artwork is original typography and illustration. Remote metadata cannot supply arbitrary image URLs to the interface.
- Site pages have no maker credits or developer-repository links. Help and privacy remain accessible.

## Product principles

Give the next action a clear place. Keep repeated decisions quick. Make mistakes reversible. Describe data and recommendation behavior honestly. Design for touch first and preserve keyboard, screen-reader and zoom access.

## Release constraints

The guest preview is static on GitHub Pages under lumi.bhanusadhu.com. Account-enabled web hosting must comply with its host's authentication and commercial-use terms before it replaces that preview. The intended account services are Firebase Spark and Neon Free. No billing account, paid upgrade, payment card or automatic overage is permitted. If a free limit is reached, reduce or pause the affected service. Never spend to keep it running.

Named crawler blocks and query-route exclusions ship in robots.txt. The unused Vercel project retains its crawler-deny setting and has automatic deployments disconnected. Account endpoints reject unauthenticated calls before database access; public catalog calls are bounded and cached.

The native shell bundles the web assets locally and has working signing preparation. Real accounts, synchronization and friends are required for the first App Store release. Live two-account and recovery checks, moderation operations, current release assets, privacy declarations, a reviewed listing and physical-device checks remain release gates. Fastlane prepares builds and uploads; it does not establish approval. No upload or review submission should precede product readiness. See [release preparation](docs/ios-release.md), [product decisions](docs/product-decisions.md) and [business direction](docs/business.md).
