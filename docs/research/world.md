# World cinema catalog

Lumi ships a curated selection of films outside the Indian catalog. It works offline, uses the same Wikidata identifiers as online search and keeps the twenty original starter records separate. Nothing in this import runs on a viewer’s device.

## Sources and scope

The catalog uses structured [Wikidata facts](https://www.wikidata.org/wiki/Wikidata:Licensing) released under CC0. Each identifier after the `wd-` prefix links to its source, for example [Inception](https://www.wikidata.org/wiki/Q25188). No plots, reviews, images, scores or private data are imported. The [Media Education Foundation listing](https://films.mediaed.org/film/1f52075b-b3fb-40ca-a148-1f5007d5c1da) supplies the date, length, language and filmmaker for *Theaters of War*.

The [import script](../../scripts/catalog/world.mjs) discovers films by the number of links to Wikimedia projects. A second pass takes additional titles from individual language groups, so the globally most documented films do not fill every slot. The threshold favors older releases and films with broad international coverage. Sitelink counts describe documentation and carry no information about quality or viewers’ taste. Indian productions identified by Wikidata’s country-of-origin field are excluded and handled separately.

- Titles use English or language-independent labels. Original titles, Spanish and French labels support search. Some familiar alternative release names are curated separately.
- Language selection compares the original-language statements with the original title’s language. This reduces false matches from brief passages in another language. Sparse statements, dubbed versions and genuinely multilingual films can still yield incomplete filters.
- Dates represent the earliest recorded publication year. Runtime statements are normalized to minutes. A shorter cut is used when the source lists several editions at equal rank, with curated choices for familiar theatrical releases.
- The genre list uses Lumi’s supported categories. Empty lists preserve films whose source genre has no close equivalent. Missing durations use zero and the interface omits the runtime.

## Refresh and verify

Run these commands from the repository root with Node 24. Choose an empty scratch directory for a fresh snapshot. Reuse that directory to resume an interrupted import.

```sh
node scripts/catalog/world.mjs --refresh /tmp/lumi-world-refresh
node scripts/catalog/world.mjs --offline /tmp/lumi-world-refresh
node scripts/catalog/world.mjs --check
```

The first command queries the public [Wikidata Query Service](https://www.mediawiki.org/wiki/Wikidata_query_service/Implementation) serially, caching intermediate rows in the supplied directory. It stops on a failed request. Respect the server’s retry interval before resuming. The second command rebuilds from those rows with no network requests. The third checks the checked-in JSON directly.

Review the diff and spot-check the linked records before release. Compare with the Indian selection and starter IDs when either catalog changes. The source and its coverage evolve over time.
