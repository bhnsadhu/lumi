# Indian cinema in Lumi

The [importer](../../scripts/catalog/india.mjs) reads structured [Wikidata facts](https://www.wikidata.org/wiki/Wikidata:Licensing) under CC0. It combines selected movie IDs with a bounded set of films per language. One chart of the most linked films would underrepresent regional cinema. A placement in the selection says nothing about the film's quality.

The India collection uses country of origin and a few individually checked exceptions for sparse or historical records. The language filter uses original languages where available. A film can appear under multiple languages. Audio tracks, subtitles and regional streaming availability need separate sources. Manual aliases cover common punctuation, Roman spellings and selected native titles. Missing dates, translations and varying editions limit coverage.

Run with Node 24 from the project root. Choose a new directory for a new snapshot. Reuse the same directory to resume. Respect any retry interval returned by the query service.

```sh
node scripts/catalog/india.mjs --refresh /tmp/lumi-india-refresh
node scripts/catalog/india.mjs --offline /tmp/lumi-india-refresh
node scripts/catalog/india.mjs --check
```

Review the diff and spot-check native spellings, release dates and duplicate IDs against the world selection. The local files are a snapshot. Search and New releases can reach beyond this set on demand. Poster permissions are documented separately in [the artwork ledger](artwork.json).
