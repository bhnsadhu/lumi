# Streaming services and new films

Lumi keeps three decisions separate. The viewer chooses which services to check. Public premiere dates identify recent movies. Likes help order unseen films. A [Netflix explanation of regional rights](https://help.netflix.com/en/node/125345) illustrates why a title page alone cannot establish that someone can stream a film today.

## What the viewer can check

The [service picker](../src/components/Streaming.tsx) covers Netflix, Prime Video, Disney+, Apple TV, Hulu, HBO Max, Paramount+, Tubi and MUBI. Preferences and optional watched-on entries stay in the private library and its backup; configured Lumi accounts synchronize them without sharing them with friends. People can log a cinema visit or another service without adding a subscription. No streaming-account connection, location lookup or background provider request is needed.

| Action | Destination | Reason |
| --- | --- | --- |
| Check a title | An official title page for a known provider ID | Avoid ambiguity between remakes and translated titles. A listing may outlive a license. |
| Search a service | Its public search with the film title encoded in the URL | Let the viewer choose the right edition when a stable ID is missing. |
| Open a service | Its website or search screen | Avoid guessing a search URL when the provider requires interaction. |
| New on a service | Its own collection, when linked | Let the provider show changes to its catalog in the viewer’s region. |

The [link builder](../src/lib/streaming.ts) uses fixed HTTPS destinations. Selecting a link shares the connection address and, where applicable, a title or provider ID. A search can include a manually entered title. The user’s notes, reactions and service list stay out of those URLs. Providers may require sign-in, redirect to a different territory, charge for a rental or withdraw a title. Service selection cannot guarantee inclusion in a plan or filter the list to verified streams.

The bundled identifiers came from [Wikidata’s structured data](https://www.wikidata.org/wiki/Wikidata:Data_access) on December 13, 2026. They cover a subset of the starter catalog and dated release selection. The source fields are [Netflix](https://www.wikidata.org/wiki/Property:P1874), [Prime Video](https://www.wikidata.org/wiki/Property:P8055), [Disney+](https://www.wikidata.org/wiki/Property:P13902), [Apple TV](https://www.wikidata.org/wiki/Property:P9586), [Hulu](https://www.wikidata.org/wiki/Property:P6466), [Tubi](https://www.wikidata.org/wiki/Property:P7760) and [MUBI](https://www.wikidata.org/wiki/Property:P7299). The app builds these links locally to avoid an extra provider lookup for every film.

For films outside the starter list, the usual Wikidata search and release queries also request those seven public fields. A single validated identifier can open an official title page. An ambiguous identifier or a full, possibly truncated batch leaves the search or home link in place. These additional shortcuts stay in memory and never enter a backup, a ranking link or an account. No provider receives a request until the viewer taps a link.

## What counts as recent

With [TMDB enabled](catalog-sources.md#optional-tmdb-catalog), Lumi starts with up to 20 popular films whose primary release dates fall in the past 60 UTC days. The app sorts by date and applies the viewer’s preferences locally. Failed requests fall back to the Wikidata feed within the same 20-second deadline.

By default the [release feed](../src/lib/releases.ts) asks Wikidata for movies recorded as films with a first [publication date](https://www.wikidata.org/wiki/Property:P577) in the last 60 UTC calendar days, including today. That date can be a festival or invitation-only premiere. For example, *Dune: Part Three* had a [December 2 premiere](https://www.comingsoon.net/movies/news/2234014-dune-part-three-world-premiere-delayed-severe-weather) ahead of its [December 18 US theatrical opening](https://apnews.com/article/912206d2ebb32fd6a68ed7082e721ebb). Community records can be incomplete or provisional. The app makes no claim about local release, cinema tickets or streaming dates.

1. A query lists the 60 dates explicitly and excludes films with earlier recorded dates. Requiring five linked Wikimedia pages favors films with some international coverage. Taking up to 20 by link count keeps the next request small. Smaller and less translated releases can be missed.
2. A second request fetches labels, credits and dates in one batch. Lumi checks for an exact [day-precision date](https://www.wikidata.org/wiki/Help:Dates) matching the first record. This avoids treating a month or year as an exact premiere day. UTC formatting preserves the calendar day across time zones.
3. Lumi removes films already ranked. When there are taste matches, the [local recommendation code](../src/lib/library.ts) uses liked films, rank, director and genre overlap, with a penalty for repeating the same genre. Otherwise the list starts with the newest dates. Watching a film on a service does not automatically count as liking it.

The two requests share a 20-second deadline. The [catalog client](research/catalog.md) caches successful results in memory for ten minutes, keys releases by date and language, respects provider backoff and cancels requests when the viewer leaves. Wikimedia receives the date query, public film IDs and language. Ranking and taste calculations happen on the device.

Opening Recent Releases shows the last successful selection in the current language while the live list refreshes. Returning to this screen or reconnecting can refresh it again, subject to the same cache and retry delays. There is no scheduled job. Each language has space on the device for up to 20 public film records. The cache excludes search terms, viewing history and personal scores. An empty live result replaces an older list. If a request fails, the viewer can retry and see any still-current entries.

Discover combines the starter films and the latest results when the viewer returns to their picks. It also reads the current language’s saved selection on the next visit. This introduces new recommendations without making a network request on launch or moving a card during a tap. A new bookmark stays in place for immediate undo and leaves Discover on the next visit. Already-ranked titles stay out of the grid.

On first use, a December 13, 2026 selection of 20 records provides a starting point. Both sources use the same rolling date cutoff. Each film ages out individually. The last bundled entry expires on February 9, 2027 UTC. Once all saved and bundled entries expire, fresh results require connectivity. Refresh the bundled selection from the same query when shipping an update and recheck provider redirects.

## Why availability remains a provider check

We found no verified regional feed meeting all three constraints of zero cost, no embedded key and permission for the planned commercial product.

- [JustWatch’s partner API](https://apis.justwatch.com/docs/api/) issues a token after a contract. Its [offer records](https://apis.justwatch.com/docs/content_partner/) distinguish subscription, rental, purchase and advertising models.
- [TMDB’s watch providers](https://developer.themoviedb.org/reference/movie-watch-providers) require JustWatch attribution. [TMDB’s API terms](https://developer.themoviedb.org/docs/faq) require an account key and distinguish developer access from commercial licensing.
- [Watchmode](https://api.watchmode.com/use-cases/imdb-tmdb-ids) requires a key and limits the free tier to noncommercial attributed use.

Before adding availability filters or alerts, secure rights for the intended use and regions, protect provider credentials outside the app, capture territory, offer type and last check time, and suppress stale offers. Retain the provider links when local offers are unknown.

## Verification on December 13, 2026

A live WebKit check using an iPhone viewport returned 20 titles in 13.45 seconds, led by [*Bad Day*](https://www.wikidata.org/wiki/Q136410908) on December 11. Initial ten-second attempts timed out. This motivated the longer release deadline and immediate saved selection. Direct links resolved to the expected titles on [Prime Video](https://www.primevideo.com/detail/B00TU9UFTS), [Netflix](https://www.netflix.com/title/80117799), [MUBI](https://mubi.com/films/133187), [Apple TV](https://tv.apple.com/movie/umc.cmc.20sgkdxqbvucopzt913joa0gr), [Disney+](https://www.disneyplus.com/browse/entity-6a6e4a89-b567-47af-9943-1b5230a2d6cd) and [Tubi](https://tubitv.com/movies/100039582). Netflix search redirected to sign-in. Hulu lists a [newly added movies collection](https://www.hulu.com/hub/home/collections/2878) publicly. Its pages returned HTTP 406 to the direct link check, so its signed-in behavior remains unverified. These checks covered page destinations only.

Run `npm run test -- src/lib/releases.test.ts src/lib/streaming.test.ts` for deterministic checks of dates, refresh, cancellation, expiry, request bounds, external destinations and title encoding.
