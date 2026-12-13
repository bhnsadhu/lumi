# Choosing, ranking and sharing films on an iPhone

**The first visit should produce a useful personal list.** A viewer can save *Arrival* for later, rank *Past Lives* after watching it and come back to compare the two. A friend should be able to open a shared ranking and save a film without creating an account.

This is a decision record and a set of acceptance checks. The checks describe what to verify. The [Beli study](research/beli.md) covers the product mechanics and the [Beacons study](research/beacons.md) covers how a compact phone interface can expose them.

## Where the first version fell short

At `7cd10da`, [the catalog](https://github.com/bhnsadhu/lumi/blob/7cd10da/src/lib/movies.ts) held 20 films. [The default library](https://github.com/bhnsadhu/lumi/blob/7cd10da/src/lib/library.ts) supplied six rankings, three bookmarks and three follows. [The comparison dialog](https://github.com/bhnsadhu/lumi/blob/7cd10da/src/App.tsx) asked about watching a film again. A new viewer could be asked to compare a movie against one they had never seen. Even the first recommendations and match percentages inherited somebody else's choices.

## First visit and movie night

| Problem | Evidence | Lumi choice | Tradeoff | Validation |
| --- | --- | --- | --- | --- |
| Empty lists give a new viewer little to do | [Beli grew from personal tracking](https://mobileapp.bostonglobe.com/08052026_a1cf6d86-8f77-11f1-aec4-cd624bcdea96/content.html). [Beacons](research/beacons.md) puts the object being edited within reach. | Start with empty personal collections. Offer recognizable posters, another selection and direct title search. | A starter set can miss someone's taste. | Open a fresh browser. Dismiss or change the suggestions. No film should be recorded until chosen. |
| Repeated tasks compete for phone space | [Beacons' iPhone preview](https://beacons.ai/i/beacons-app-for-ios-android) gives each destination a labeled tab. | Keep discovery, rankings, watchlist, friends and profile reachable with one tap. Separate the primary ranking action from search. | Five labels constrain translations and text size. | Check all languages on the smallest supported screen, including selected states and keyboard dismissal. |
| A familiar title may be missing or ambiguous | Twenty local titles cover few searches. [Wikidata offers open structured data](https://www.wikidata.org/wiki/Wikidata:Data_access). | Keep local search, offer multilingual online lookup and allow manual entry when a title is missing. Show year and director when known. | Online search sends the query and language to Wikidata. Public records can lack artwork, translations or runtimes. | Try a local title, a non-English title, a remake and a failed search. Distinguish unknown duration from zero minutes. |
| A saved list is hard to use at showtime | [Beli's filters](https://apps.apple.com/us/app/beli/id1478375386) answer practical questions. Nine of the original 20 films run under two hours and two run exactly two hours. | Use genre and running time. Make time limits inclusive when labeled “up to.” Leave maps, reservations and opening hours out. | Filtering can empty a small list. | At 120 minutes include *Arrival* and *The Social Network*, exclude *Perfect Days*, then clear filters. |
| Early suggestions can look more certain than they are | [Beli's recommendations](https://apps.apple.com/us/iphone/story/id1862619357) build on prior choices. | Offer general picks first. Explain when liked genres influence suggestions. Keep ranked titles out of unseen picks. | Genre overlap misses tone and can overrepresent a prolific genre. | Start empty, dislike a film, then like a different one. Check that the stated reason matches the signal. |

## Recording a judgment

| Problem | Evidence | Lumi choice | Tradeoff | Validation |
| --- | --- | --- | --- | --- |
| A first entry can be a film the viewer disliked | [Beli's ranking sheet](https://apps.apple.com/us/iphone/story/id1862619357) asks for a reaction before a comparison. | Record liked, okay or disliked, then compare only inside that group. Use a personal position. | A first film can be #1 by default. Keep its reaction visible. | Rank one disliked film and one liked film. Neither requires an opponent. The liked film goes first. |
| Comparing different kinds of films can feel arbitrary | [Beli's cofounder](https://womansplainpod.beehiiv.com/podcast/s/womansplain_1/inside_beli_rethinking_restaurant_discovery_with_co-founder_judy_thelen) describes the tension between informative comparisons and effort. | Ask which film the viewer preferred. Keep one order across genres. Use poster, title and year for both choices. | A favorite comedy may still face a difficult drama. | Compare two liked films. Verify the preferred film leads, even if it is less rewatchable. |
| Mis-taps and second viewings change decisions | [Apple shows Beli's rerank action](https://apps.apple.com/us/iphone/story/id1847489749) and correction controls. | Allow correction, cancellation and re-ranking. If undecided, offer explicit placement immediately below the other title. Commit the order and remove the bookmark together. | Adjacent places are distinct. There is no shared rank. | Cancel halfway through. Check original order and bookmark. Finish twice and verify a single ranked entry. |

With `n` eligible opponents, there are `n + 1` possible insertion positions. Comparing the new film with the middle film removes roughly half the possibilities each time. Seven opponents take at most three choices. With 31, it takes at most five. Re-ranking excludes the current film before comparing. Older lists keep their order and any films without reactions remain eligible within the bounds of known reactions. The bound excludes deliberate corrections and describes Lumi's method.

## Sharing and keeping a library

| Problem | Evidence | Lumi choice | Tradeoff | Validation |
| --- | --- | --- | --- | --- |
| A friend wants movie ideas without joining a network | [Beli's profile](https://apps.apple.com/us/app/beli/id1478375386) surfaces common ground. Lumi has no shared account service. | Share a snapshot of up to ten public titles. Let the recipient compare and save. Label fictional activity wherever it appears. | Anyone with the link can see that order. Later edits require a new link. | Open the link in a clean browser. Confirm no notes, reactions, manual entries or bookmarks appear. Save one film without altering the sender's library. |
| Percentages overstate thin evidence | Two shared films give just one pair. | Describe agreement on the order of shared pairs and show the shared film count. With fewer than two shared films, offer a next step. | The measure ignores strength of feeling. | For A–B–C and A–C–B, two of three pairs agree. Reversing the whole order gives zero. |
| A new browser or app installation can open with an empty library | The [project brief](../PRODUCT.md) specifies local storage. A browser and a packaged iPhone app have separate libraries. | Explain where the library lives. Export a personal backup and confirm before replacing the library on restore. Surface storage failures. | People must transfer and protect their own backup, which includes private notes. | Restore to another browser and check order, notes and watchlist. Reject corrupt files without erasing existing data. |

The next question for a viewer is whether ranking feels worth the effort after every film. If people repeatedly abandon comparison because they just want a record, test a separate watched-but-unranked state before adding streaks, public scores or leaderboards.
