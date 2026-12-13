# Movie catalog and artwork

The December 13, 2026 snapshot has 6,545 films. The [Indian selection](research/india.md) contributes 3,343 and [world cinema](research/world.md) contributes 3,182. The remaining 20 are the original starter films. The factual references below cover titles, release years, directors and running times. The summaries are original writing. Genre labels use a small editorial vocabulary to keep filtering consistent.

## Title cards

[TitleArt.tsx](../src/components/TitleArt.tsx) draws an original vector illustration for each starter film. The piano keys, planetary orbits, books and other motifs use geometric shapes, with titles set in Onest. Each film keeps the same illustration across discovery, search, ranking and shared lists. The full title and movie details appear in the interface for accessibility.

Thirteen films have [credited posters](../src/art/credits.json). Open a movie and choose **View poster and credits** to see the complete image, artist or publisher, source and license. The files were resized and recompressed. The [rights ledger](research/artwork.json) pairs each original source revision with hashes of the original and distributed JPEG. Run `node scripts/catalog/check-art.mjs` before distributing. Confirm public-domain status in each target territory and review licensing conditions for the distribution channel.

Six Indian movies have original illustrations, including *RRR* and *3 Idiots*. Other films without poster art use a stable geometric design. The app loads artwork only from its own bundle. Imported data cannot add image URLs.

## Poster galleries

The [gallery index](../src/data/galleries.json) uses the public [Wikidata film identifier P4947](https://www.wikidata.org/wiki/Property:P4947). A visible **Posters on TMDB** link opens an external gallery when the film has a single mapping and no local poster. There is no remote image request while browsing. Gallery availability, titles and individual posters can change. No TMDB API keys or images are bundled. Review [TMDB’s commercial terms](https://www.themoviedb.org/api-terms-of-use) before any integration.

Rebuild with `node scripts/catalog/galleries.mjs --refresh /tmp/lumi-galleries`. Use a fresh directory for a new snapshot, or the existing one after a network interruption. Observe Retry-After before resuming. `--offline` requires a complete cache. `--partial` is for local testing of completed batches.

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
