# Search beyond the starter films

Lumi searches a small on-device collection first and uses [Wikidata](https://www.wikidata.org/wiki/Wikidata:Data_access) for broader title search. Its structured facts are available under CC0. The public endpoints work without a subscription or secret in the app. Coverage varies by language, and the results can miss obscure titles or new releases. A viewer can always enter a title by hand.

## From a query to a saved film

1. The search sheet immediately checks bundled and saved films by title, year, genre and director. After a 400 ms pause, a query with at least two characters also searches the [Wikibase REST API](https://www.wikidata.org/wiki/Wikidata:REST_API). It sends up to 160 characters and the interface language, even if local results already exist. The online index handles names and aliases. Online director and year searches are unreliable.
2. The app takes up to 25 candidate IDs and checks them in one [Wikidata Query Service](https://www.mediawiki.org/wiki/Wikidata_Query_Service/User_Manual) request. Only validated identifiers and language codes enter the query. Restricting the lookup to common film types excludes unrelated people, albums and most television series. The app preserves the search order. The earliest available release year and a duration in minutes help distinguish remakes. Different cuts can have different runtimes. Lumi uses the shortest listed preferred duration and omits missing details.
3. A film keeps the same identifier across languages. For instance, searching for *Le Voyage de Chihiro* or *千と千尋の神隠し* resolves to the bundled *Spirited Away*. The [catalog registry](../../src/lib/movies.ts) maps all 20 starter films to their original slugs so existing rankings and posters survive. Other public films use a Wikidata ID. Manual entries use a private random ID.
4. A saved film’s metadata travels with the local [library backup](../../src/lib/library.ts). Opening a shared list looks up only missing public IDs. Manual films stay out of links. Imported records cannot introduce arbitrary image or source URLs. The app constructs a link to the corresponding Wikidata item and uses a text fallback for films without local artwork.

## Availability, privacy and rights

[Wikimedia’s usage guidelines](https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines) apply independently of the data license. The [search client](../../src/lib/movie-search.ts) identifies Lumi, omits cookies and referrers, cancels stale lookups and limits each operation to ten seconds. It reuses up to 40 successful results in memory for ten minutes. A 429 or 503 response pauses requests until the reported retry time, or one minute by default. When the service is down, use the local list, retry or add a film manually. Wikimedia receives the request and network address as described in the [privacy notice](../../public/privacy.html).

The free [IMDb datasets](https://data.imdb.com/non-commercial-datasets/) are limited to personal, noncommercial use. We found no grant to build Lumi on its public autocomplete service. The [bundled poster sources](../catalog-sources.md) have separate rights from Wikidata records. See the [release and business constraints](../business.md) before distributing artwork.

## Verification on December 13, 2026

A live Chromium check returned *Inception*, *El padrino*, *Spirited Away* from both French and Japanese queries, *Oppenheimer* and *The Matrix*. WebKit under an iPhone browser profile also returned *Inception* and *El padrino*. Both engines preserved the order of *Inception*, *Parasite* and *The Matrix* in a shared lookup. An early shared lookup and one WebKit title search timed out. Both passed on rerun. Public endpoint availability remains a dependency.

Run `npm run test -- src/lib/movie-search.test.ts` for repeatable checks with local response fixtures. They cover ID mapping, untrusted metadata, backup recovery, request limits, language selection, lookup order, cancellation, timeout and throttling. Live results can change as Wikidata is edited.
