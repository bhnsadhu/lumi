# Release verification

## TMDB catalog on December 17, 2026

Lumi now uses the free TMDB developer plan. The application identified the public website and iPhone app together. The [catalog guide](catalog-sources.md#optional-tmdb-catalog) covers attribution, the zero-revenue model and how to disable access. The server credential is absent from both the hosted files and the iPhone bundle.

The [verified checkpoint](https://github.com/bhnsadhu/lumi/actions/runs/50013795898) passed 152 client tests, 45 backend tests, eight interoperability tests, 35 browser journeys, five simulated TMDB checks and 27 account cases. The API also returned real details and artwork for *Interstellar*, *RRR*, *Inception* and *Inside Out 2*. Spanish search from the iPhone origin and French releases from the web origin worked. An unrelated origin received 403.

On the [live website](https://lumi.bhanusadhu.com), fresh WebKit and Chrome sessions decoded posters, found *Inside Out 2* through TMDB, loaded cast and a trailer link, saved the film, and restored its poster after reloading the watchlist. The Credits section showed the TMDB logo and disclaimer. The iPhone Release build compiled without signing. These checks do not cover every film, a physical iPhone or App Store distribution.

## Earlier local checkpoint

The client passed TypeScript and 133 unit tests. The backend passed 33 tests, including six for the operator role and cases with controlled identity responses. Seven interoperability tests passed. Six use the API and PostgreSQL, and one exercises every catalog entry against the sync rules. The optimized development and account-enabled builds each passed 33 Chrome and iPhone WebKit journeys. The Mac entered sleep during local testing. Two WebKit checks needed retries on the final local run. The [remote run](https://github.com/bhnsadhu/lumi/actions/runs/49171827624) passed all 33 and the 27 account cases without retries. On the configured build the Friends checks covered real sign-in and reset forms and signup accessibility without submitting credentials. The development build exercised local examples. A separate suite passed 27 iPhone WebKit account cases with simulated identities, including signup delivery failure, sign-out failures, switching accounts, invitation retention and deletion recovery. Intermittent taps during credential-sheet motion prompted a test change that waits for animation completion. All eight additional attempts at the two affected cases passed.

The backend checks use the actual SQL schema and restricted runtime role. They cover account isolation, token claims and current account status, approval-only following, private labels, block/report behavior and recoverable deletion. The integration suite drives the real client queue through HTTP and PostgreSQL to exercise independent edits, explicit conflict recovery, atomic restore, duplicate delivery, refresh races and lost acknowledgements across relaunch.

The built distribution passed the dependency-notice check for 43 client dependencies, two runtime helpers and one pinned Swift package. Fastlane exported a signed iPhone-only distribution archive for version 1.0 (1) with minimum iOS 16.4. The exported IPA passed strict recursive signature verification. Debugging is disabled. Its privacy manifest matched the source, and all files in the production web build matched the bundle byte for byte. All 78 files fetched over HTTPS on the public domain also matched the release build. This archive uses application code from `f745474`. No upload was made.

Native invitation and lifecycle evidence is recorded separately in [native validation](native-validation.md). Device discovery found one paired physical iOS device with its connection unavailable, so no physical-device pass was performed. [App Store readiness](app-store-readiness.md) distinguishes local checks, outstanding live journeys and owner-supplied review declarations.

## Catalog checks on December 13, 2026

[Discover](screenshots/mobile.png) showed 6,545 unique films, with 3,343 under [Indian cinema](screenshots/indian-cinema.png). The catalog has 75 language codes and one additional code for no linguistic content. Language tags refer to the film's source metadata. The interface is in English, Spanish or French.

A local [catalog sync test](../backend/tests/interop.mjs) passed all 6,545 titles through the client, JSON encoding, server validation and library update rules in independent batches of 25. Each batch retained the order of saved movies. The list shared with approved followers stayed empty until ranking, then matched the requested ranking exactly. This test uses no live accounts.

On the public site, a fresh iPhone WebKit session counted 1,017 Hindi, 693 Telugu, 541 Tamil, 425 Malayalam, 294 Kannada and 209 Bengali movies in the Indian collection. Multilingual films can count toward multiple languages. Searching for ఆర్ఆర్ఆర్, दंगल, மாஸ்டர், കുമ്പളങ്ങി നൈറ്റ്സ്, ಕೆಜಿಎಫ್ 2 and 기생충 returned the expected movie first. Typing did not require a remote search.

The [full poster for Capital I](screenshots/poster.png) decoded in WebKit. The source and license links are shown with the image. The same session opened *RRR* and verified the destination of its external poster link. After the [poster review](catalog-sources.md), 38 films have local artwork with credits. Of 6,322 unambiguous gallery identifiers, 6,288 result in external links. The other 34 overlap titles with local posters. No remote gallery artwork is embedded. Third-party galleries can change. These checks do not verify the contents of every linked gallery or completeness of the catalog.

On the updated public site, iPhone WebKit decoded all 38 poster files, including eight for Indian films. Checks on *Kaante*, *Devadasu* (2006), *Lahiri Lahiri Lahirilo* and *The Gold Rush* verified the source, license, image identifier and absence of third-party image requests. A 320-pixel viewport test confirmed that the 1953 *Devadasu* does not inherit the 2006 poster. An isolated check rejected a different license URL and a duplicate file for one title. The signed archive matches the web release. The [native screenshot runs](native-validation.md) predate this poster expansion.

## Live services on December 13, 2026

The [two-user check](live-checks.md) used the production Firebase email/password provider and Neon Function. Both verification messages arrived in the inbox. One password reset arrived in spam. Firebase’s client SDK accepted the action codes from the actual emails. The replacement password opened the same account and the old password failed. This checked delivery and redemption through the SDK. The default hosted action pages and a return from Mail to the installed app still need device checks. The sender display name was subsequently set to Lumi and support now lists the sender address. Delivery after the name change remains unmeasured.

The test saved a library under one identity, reopened it under the same identity from the other app origin and checked the second identity remained separate. An unapproved request could not read rankings. After approval the viewer received exactly two public titles and a friend code. The test reported and blocked the publisher. Access ended immediately. Both new accounts were deleted. Their previous tokens and passwords failed. No existing account was used. These were programmatic HTTP clients using the browser and Capacitor origins.

After those checks, the [deletion cleanup migration](backend.md#social-safety-and-deletion) ran on the validation branch. The restricted API login removed only an expired synthetic confirmation. It preserved a recent confirmation and an unresolved deletion. The production migration preserved both recent confirmations and a maintenance run cleared their two expired retry fingerprints. The updated API accepted web and app preflights, denied an unrelated origin and rejected an unauthenticated read on both branches. The two-user mail test predates this update.

Fresh iPhone WebKit sessions on [the production domain](https://lumi.bhanusadhu.com) and [Firebase Hosting](https://lumi-ba457.web.app) opened the sign-in and reset forms, saved a guest film across reload and received the expected 401 for an unauthenticated library read. Help, privacy, acknowledgements and crawler rules were reachable. On the production domain, sign-in, recovery, help and privacy also passed checks in English, Spanish and French at 375 × 667. Both information pages matched the release files byte for byte. See [deployment](deployment.md) and [native validation](native-validation.md) for the hosting and installed-app checks.

## Earlier checkpoints

The rebuilt baseline at `eef4833` passed 40 unit checks and 24 browser checks. The streaming and recent-release checkpoint at `ec3a3cf` passed 50 unit checks and 28 browser checks, followed by six focused browser checks after timeout adjustments. Browser validation ran against an isolated production build with two workers, across desktop Chrome and iPhone WebKit.

The checks cover an empty first library, bookmark persistence, reaction-based ranking, comparisons and cancellation, private notes, filtering, backup replacement, malformed input, shared links, focus, 44px touch controls, 16px inputs, language switching and narrow-screen overflow. Automated accessibility checks found no serious or critical violations on the tested screens after label fixes. This is not a complete accessibility certification.

The native project compiled successfully for the iOS simulator with the Filesystem and Share plugins. It launched on an iPhone 17 Pro simulator running iOS 26.5, and the rendered home screen was inspected with its status bar and bottom safe area. Signing is not required for that simulator build. Native sharing and file transfer still require a physical-device pass before TestFlight distribution.

Live public catalog checks returned English, Spanish, French and Japanese title queries. Public data can be incomplete or unavailable. Local fixtures test the failure and recovery behavior independently. See [catalog verification](research/catalog.md).

No retention, activation, recommendation-quality or revenue results have been measured with real users. [Business experiments](business.md) define what to learn after launch.

The configured Apple developer team also produced a signed device archive and an App Store distribution export after its updated Program License Agreement was accepted by the account holder. Export success is separate from upload, processing, TestFlight distribution and App Review.

## Earlier guest site checks on December 13, 2026

The [verification and publishing run for `ec3a3cf`](https://github.com/bhnsadhu/lumi/actions/runs/49076410149) passed. Checks against the published build used the public custom domain and a fresh WebKit browser session with an iPhone 13 viewport.

- The HTTP homepage and robots file redirected to HTTPS with status 301. The [homepage](https://lumi.bhanusadhu.com/), [manifest](https://lumi.bhanusadhu.com/manifest.webmanifest), [robots file](https://lumi.bhanusadhu.com/robots.txt), [privacy page](https://lumi.bhanusadhu.com/privacy.html) and [help page](https://lumi.bhanusadhu.com/support.html) returned HTTPS 200 with `Cache-Control: max-age=600`. The manifest used `application/manifest+json` and the robots file used `text/plain`.
- The live robots file matched the committed copy. It disallows all paths for 15 named crawlers and query strings for general crawlers. A request identifying itself as GPTBot still returned 200. Robots rules depend on crawler cooperation. The [deployment notes](deployment.md) explain the static host and firewall boundary.
- Both information pages displayed one article at a time in English, Spanish and French. The page language and heading switched together with no horizontal overflow. The five app tabs had no repository link. The privacy page separately links the hosting provider’s privacy statement.
- Selecting Netflix exposed its official latest collection. The first live release refresh showed the saved selection and a retry action. On a second visit both Wikidata queries returned 200 and the app showed 20 dated films in 3.39 seconds, starting with *Bad Day* on December 11. This tested [release dates and service links](streaming.md). It did not establish subscription availability.
- A production search for *Oppenheimer* returned the 2023 Christopher Nolan film after one title search and one detail request. Both returned 200. Two searches for *Inception* reached the title endpoint but failed to return film details. Both kept local search, retry and manual entry available. A successful lookup does not guarantee continuous provider access.

## Follow-up search checks

Two failed detail lookups on the published build motivated a second [search path](research/catalog.md) using the public Wikibase item API. An isolated WebKit check of the updated client with live data returned *Inception* in 390 ms and *Oppenheimer* in 822 ms via the usual batch. With only the query service made unavailable in the browser, the real item endpoint returned *Inception* with a French description in 524 ms and *The Matrix* with both directors in 781 ms. These are individual observations, not latency guarantees. The updated client passed TypeScript and 55 unit tests, including external cancellation, a four-second batch deadline, a slow director lookup, invalid candidate rejection and server backoff.

A separate optimized web build ran in a fresh iPhone WebKit session. With a deliberately delayed graph request, the live REST fallback opened *Inception* in 5.35 seconds from typing, including the search delay. Saving to the watchlist and reloading with all Wikimedia requests blocked preserved its 2010 release year, 148-minute runtime, director, genres and source link.
