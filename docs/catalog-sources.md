# Movie catalog and artwork

The December 13, 2026 snapshot has 6,545 films. The [Indian selection](research/india.md) contributes 3,343 and [world cinema](research/world.md) contributes 3,182. The remaining 20 are the original starter films. The factual references below cover titles, release years, directors and running times. The summaries are original writing. Genre labels use a small editorial vocabulary to keep filtering consistent.

## Title cards

[TitleArt.tsx](../src/components/TitleArt.tsx) draws an original vector illustration for each starter film. The piano keys, planetary orbits, books and other motifs use geometric shapes, with titles set in Onest. Each film keeps the same illustration across discovery, search, ranking and shared lists. The full title and movie details appear in the interface for accessibility.

The catalog has 38 [credited posters](../src/art/credits.json), including eight Indian titles. Choose **View poster and credits** on a film to see the complete image, artist or publisher, source and license. Artwork is matched by film identifier. For example, only the 2006 version of *Devadasu* uses the poster from its producer. Other editions with the same title retain their own covers.

The [rights ledger](research/artwork.json) records the film, edition, permanent Commons revision, evidence for reuse, and SHA-256 hashes of the downloaded and shipped bytes. The first 13 posters were resized and recompressed locally. The next 25 use the exact bytes served by Commons. Their records specify the original or 500-pixel download and the SHA-1 of the original reported by Commons. The [release check](../scripts/catalog/check-art.mjs) verifies local files, hashes, credit links and catalog matches without contacting Commons.

For the US launch, [publication by 1930](https://cspd.law.duke.edu/publicdomainday/2026) is useful evidence for an original historical poster. Check the actual poster date because rereleases may use newer artwork. For *Frankenstein*, the [file record](https://commons.wikimedia.org/wiki/Special:PermanentLink/1292073414) documents the lack of a US copyright notice on the 1931 edition. See the [US Copyright Office guidance](https://www.copyright.gov/circs/circ22.pdf) for exceptions. Confirm coverage separately for other territories.

The producer credits on [Kaante](https://commons.wikimedia.org/wiki/File:Kaante_Official_Poster.jpg), [Devadasu](https://commons.wikimedia.org/wiki/File:YVS_Devadasu_02.png) and [Lahiri Lahiri Lahirilo](https://commons.wikimedia.org/wiki/File:Lahiri_Lahiri_Lahiri_Lo.jpg) include archived permission records. Each image keeps its own Creative Commons license. Preserve the attribution, source, license, notices and modification history on redistribution. Review [distribution restrictions](https://creativecommons.org/faq/#can-i-use-effective-technological-measures-such-as-drm-when-i-share-cc-licensed-material) before any App Store upload. The web files are publicly accessible without authentication or DRM.

Six Indian movies have original illustrations, including *RRR* and *3 Idiots*. Other films without poster art use a stable geometric design. Default builds load artwork only from the app bundle. Imported data cannot add image URLs.

## Finding more posters at no cost

Run the [poster search](../scripts/catalog/find-posters.mjs) from the repository root with Node 24. Use a fresh scratch directory for a new snapshot. The same directory resumes an interrupted run. Stop on a rate limit and respect Retry-After before resuming.

```sh
node scripts/catalog/find-posters.mjs --refresh /tmp/lumi-poster-review
node scripts/catalog/find-posters.mjs --offline /tmp/lumi-poster-review
```

The script checks [Wikidata film poster statements](https://www.wikidata.org/wiki/Property:P3383) in sequential batches and writes `candidates.json` in the scratch directory. On December 13, 2026, 6,545 films yielded 218 file references for 211 titles, including 16 Indian titles. Some files are ads, unrelated images or duplicates. Some posters only appear in [Commons categories](https://commons.wikimedia.org/wiki/Category:Film_posters_of_India). These counts describe the search, not rights clearance.

Before adding any image, check the exact film and edition, the original publisher, the [file license and attribution](https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia), the release territories and the distribution channel. A public-domain tag for one country can coexist with a US copyright warning. Check the source and any permission tickets, especially for recent studio posters. Keep a permanent revision link and hashes with the credited file. [App Review §5.2](https://developer.apple.com/app-store/review/guidelines/#intellectual-property) allows Apple to request evidence of authorization. Search results never enter the client directly.

## Poster galleries

Lumi uses the public [Wikidata film identifier P4947](https://www.wikidata.org/wiki/Property:P4947) to match 6,322 of the 6,545 bundled films to [TMDB movie numbers](../src/data/galleries.json). Open **Details on TMDB** to see the source page. **Posters on TMDB** opens the gallery when live details are unavailable. No key or artwork from TMDB ships in the bundle. A match does not guarantee that a poster exists.

Paste a TMDB movie link into Search to match a bundled record offline. For a missing film, explicitly searching Wikidata checks that exactly one item has that number and that its movie record points back to the same number. An enabled catalog can look up the number directly. Lumi never fetches the pasted URL. Without a configured catalog, **Search TMDB** for a title opens a search on the TMDB website.

Rebuild with `node scripts/catalog/galleries.mjs --refresh /tmp/lumi-galleries`. Use a fresh directory for a new snapshot, or the existing one after a network interruption. Observe Retry-After before resuming. `--offline` requires a complete cache. `--partial` is for local testing of completed batches.

## Optional TMDB catalog

Lumi is a personal project with a free public website and iPhone app. [TMDB staff explicitly confirmed on October 15, 2026](https://www.themoviedb.org/talk/6ac5579ae24d7a00344571d5) that a developer could launch a public movie collection app on a free key while it earned no revenue. This is public guidance, not an individual waiver. Follow the [API terms](https://www.themoviedb.org/api-terms-of-use) and [attribution requirements](https://developer.themoviedb.org/docs/faq). The developer plan is for noncommercial use. Reassess before adding advertising, subscriptions, donations or any other revenue source. Do not start a paid subscription.

### Activation

1. Describe both platforms in the [free application](https://www.themoviedb.org/settings/api/request). Keep the issued read token outside the repository. Configure `TMDB_READ_TOKEN` only in the existing [Neon function](../backend/neon.ts). Deploy the API before publishing a client. The server checks allowed origins and rejects query strings. Catalog calls never require account credentials or a database connection.
2. Set `VITE_TMDB_ENABLED=true` in the selected public release settings alongside `VITE_LUMI_API_URL`. The switch defaults to false. Use the same configuration for the web and iPhone builds only if both are covered. Run `npm run build:release` to check the live catalog for a valid poster path as well as the account checks. Confirm actual image decoding on each platform, fallback art with images blocked, and the TMDB credit under **You → Credits**.
3. Follow the [web](deployment.md) and [iPhone](ios-release.md) release procedures. To turn off provider traffic, disable the switch and rebuild. To stop older clients accessing the catalog, explicitly clear the server token as well. The function configuration preserves an existing token if it is omitted during an update.

### How titles and artwork load

- The [catalog client](../src/lib/tmdb.ts) sends a search only on submit. It sends up to 160 characters and a language, with at most ten pages per query. Local filters, manual entry and the separate Wikidata button remain available. TMDB IDs map to the existing Lumi IDs where available. New titles use `tmdb-<number>`. The app does not merge unrelated films by title and year alone.
- Near the viewport, posters without credited local art share batches of up to 12 IDs. The [server](../backend/catalog.ts) limits concurrency to four lookups, applies a six-second deadline, caches search and release responses for five minutes and movie details for an hour, and honors backoff. A warm instance holds at most 256 responses. The client accepts only validated JPEG paths on the TMDB image host. It keeps title art visible until the image loads. Trailer links open official YouTube trailers on request.
- Backups, account sync and shared lists use IDs for TMDB-only records. The device keeps basic details for up to 1,000 referenced titles for 30 days per library. It clears a signed-in cache on sign-out. Searches stay out of this cache. An expired entry appears as its TMDB number until it can be resolved. Recent releases have a separate 60-day window. Older app versions do not understand TMDB-only IDs.
- Run `npm test`, `npm test --prefix backend`, `npm run test:interop --prefix backend` and `npm run test:tmdb` without a key. The WebKit tests use local images and simulated API responses. They cannot establish provider permission or live coverage.

## Starter film references

| Film | Reference |
| --- | --- |
| Aftersun | [Wikipedia](https://en.wikipedia.org/wiki/Aftersun) |
| Arrival | [Wikipedia](https://en.wikipedia.org/wiki/Arrival_(film)) |
| Dune: Part Two | [Wikipedia](https://en.wikipedia.org/wiki/Dune:_Part_Two) |
| Eternal Sunshine of the Spotless Mind | [Wikipedia](https://en.wikipedia.org/wiki/Eternal_Sunshine_of_the_Spotless_Mind) |
| Everything Everywhere All at Once | [Wikipedia](https://en.wikipedia.org/wiki/Everything_Everywhere_All_at_Once) |
| In the Mood for Love | [Wikipedia](https://en.wikipedia.org/wiki/In_the_Mood_for_Love) |
| Interstellar | [Wikipedia](https://en.wikipedia.org/wiki/Interstellar_(film)) |
| La La Land | [Wikipedia](https://en.wikipedia.org/wiki/La_La_Land) |
| Little Women | [Wikipedia](https://en.wikipedia.org/wiki/Little_Women_(2019_film)) |
| Moonlight | [Wikipedia](https://en.wikipedia.org/wiki/Moonlight_(2016_film)) |
| Parasite | [Wikipedia](https://en.wikipedia.org/wiki/Parasite_(2019_film)) |
| Past Lives | [Wikipedia](https://en.wikipedia.org/wiki/Past_Lives_(film)) |
| Perfect Days | [Wikipedia](https://en.wikipedia.org/wiki/Perfect_Days) |
| Portrait of a Lady on Fire | [Wikipedia](https://en.wikipedia.org/wiki/Portrait_of_a_Lady_on_Fire) |
| Spirited Away | [Wikipedia](https://en.wikipedia.org/wiki/Spirited_Away) |
| The Grand Budapest Hotel | [Wikipedia](https://en.wikipedia.org/wiki/The_Grand_Budapest_Hotel) |
| The Social Network | [Wikipedia](https://en.wikipedia.org/wiki/The_Social_Network) |
| The Truman Show | [Wikipedia](https://en.wikipedia.org/wiki/The_Truman_Show) |
| The Worst Person in the World | [Wikipedia](https://en.wikipedia.org/wiki/The_Worst_Person_in_the_World_(film)) |
| Whiplash | [Wikipedia](https://en.wikipedia.org/wiki/Whiplash_(2014_film)) |
