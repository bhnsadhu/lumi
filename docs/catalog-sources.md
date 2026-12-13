# Movie catalog and artwork

Lumi includes 20 starter films. The factual references below cover titles, release years, directors and running times. The summaries are original writing. Genre labels use a small editorial vocabulary to keep filtering consistent.

## Title cards

[TitleArt.tsx](../src/components/TitleArt.tsx) draws an original vector illustration for each starter film. The piano keys, planetary orbits, books and other motifs use geometric shapes, with titles set in Onest. Each film keeps the same illustration across discovery, search, ranking and shared lists. The full title and movie details appear in the interface for accessibility.

Search results from [Wikidata](https://www.wikidata.org/) and manually added films get a geometric design derived from the movie identifier. Rendering requires no image service, external artwork URL or poster credentials. The legacy poster field remains empty for backup compatibility. Lumi ignores image addresses in imported metadata.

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
