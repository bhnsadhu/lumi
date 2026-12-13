# What Beli teaches Lumi about ranking movies

**The useful result of a ranking is a decision someone can make later.** At the end of a film, I want to remember where it belongs among movies I know. On Friday night, I want to find a recommendation I saved and see whether it fits the next two hours. Beli connects those moments by letting someone else's recent ranking become my next bookmark.

This review covers public material available on December 13, 2026. It includes Beli's six US App Store previews, two Apple editorial screen pairs, public onboarding captures, interviews and firsthand accounts. No account was created. The screens establish visible controls. The interviews explain intent. Reports of friction describe individual experiences. [Lumi's decisions](../product-decisions.md) are separate from these observations.

## How someone starts

[Beli's website](https://beliapp.com/) introduces keeping lists and maps, following people and discovering restaurants. [Public iPhone captures from January and May 2026](https://design.lazyweb.com/company/beli) show the product promise over a map of scores, a choice to get started or log in, a phone-number prompt and a separate returning-user form. The opening screen shows the collection someone could build.

A [2024 walkthrough at Pratt](https://ixd.prattsi.org/2024/09/design-critique-beli-app/) documents profile and preference questions, invitation prompts, feature locks and progress toward unlocking scores. The writer found it hard to tell how to continue without inviting friends. The reviewed screens do not establish a universal invitation minimum or a current unlock threshold. In [a Boston Globe interview](https://mobileapp.bostonglobe.com/08052026_a1cf6d86-8f77-11f1-aec4-cd624bcdea96/content.html), cofounder Eliot Frost describes how personal tracking came first and social discovery grew with participation. For a new film library, the first meaningful event can be one person's choice.

## Two paths from the same title

| Moment | Visible behavior | Why it matters for movies |
| --- | --- | --- |
| Someone recommends a place | In [Beli's iPhone previews](https://apps.apple.com/us/app/beli/id1478375386), a post identifies the person, restaurant, score, photos and note. Add and bookmark controls sit together. A [firsthand walkthrough](https://spoonuniversity.com/school/emory/rate-save-and-recommend-restaurants-on-app-beli/) describes bookmarking from a friend's recommendation. | A film should be saveable where it comes up, including someone else's list. A person saving it has expressed intent only. |
| Someone has been there | [Apple's Editors' Choice screen](https://apps.apple.com/us/iphone/story/id1862619357) shows the venue, list category, three labeled reactions and two equally sized alternatives. The current venue stays visible beside a prior selection. Undo, Too tough and Skip sit below. | Preserve the subject across comparisons. Keep correction within reach of both choices on a phone. |
| Someone changes their mind | [Apple's second walkthrough](https://apps.apple.com/us/iphone/story/id1847489749) shows a rerank sheet with the same reaction and comparison controls. Beside it, a numbered guide retains context through images and notes. | A second viewing can change a movie's position without creating another copy of the film. |
| Someone needs a short list | [Beli's list and discovery previews](https://apps.apple.com/us/app/beli/id1478375386) separate Been, Want to Try, recommendations and guides. City, cuisine and opening filters narrow options. Featured lists show how many entries someone has visited. | A film's runtime and genre can narrow a watchlist. A count of films already seen is meaningful only when the viewer supplied the history. |

## What the comparison establishes

The [Boston Globe account](https://mobileapp.bostonglobe.com/08052026_a1cf6d86-8f77-11f1-aec4-cd624bcdea96/content.html) describes positive, middling and negative reactions followed by comparisons that yield a personal score out of ten. [Apple's editors](https://apps.apple.com/us/iphone/story/id1862619357) describe picking between favorites. The [Spoon University walkthrough](https://spoonuniversity.com/school/emory/rate-save-and-recommend-restaurants-on-app-beli/) describes an initial score based on reaction and repeated comparisons as a list grows. A first entry has no previous opponent.

Why ask an awkward question? In [Judy Thelen's interview, 18m04s–21m49s](https://womansplainpod.beehiiv.com/podcast/s/womansplain_1/inside_beli_rethinking_restaurant_discovery_with_co-founder_judy_thelen), the cofounder explains how contrasting different experiences can reveal taste. Beli separates broad venue categories and still asks difficult questions within them. [TASTE interviews](https://tastecooking.com/beli-invites-the-loneliest-generation-to-dine-out/) describe the cost of judging a street stand against an expensive dinner. [App Store reviewers](https://apps.apple.com/us/app/beli/id1478375386) describe both delight in ordering past experiences and fatigue when they just want to log one.

For a film viewer, asking whether they would rewatch *Aftersun* or *The Grand Budapest Hotel* can measure how they want to spend tonight. Asking which they liked more measures the preference the ranking is meant to capture. This is a design hypothesis worth checking with viewers.

## Four different signals

| Signal | What the evidence supports |
| --- | --- |
| Personal placement | A comparison informs a personal order. Beli displays decimal scores on maps and in posts. [Beli previews](https://apps.apple.com/us/app/beli/id1478375386) |
| Friends' opinion | A friend can rank and annotate a visit. A [firsthand account](https://spoonuniversity.com/school/emory/rate-save-and-recommend-restaurants-on-app-beli/) describes an average from friends alongside the user's predicted score. |
| Prediction | The founders describe using a person's preferences to suggest places that person may enjoy. [InsideHook interview](https://www.insidehook.com/food/does-dining-out-count-beli-app) |
| Common ground | [Beli's profile preview](https://apps.apple.com/us/app/beli/id1478375386) separates a match percentage, shared visits and places both people want to try. The last one directly answers where two friends could go together. |

The reviewed public material leaves the exact score conversion, comparison selection, effects of Skip and Too tough, match calculation and recommendation weights unresolved. Binary insertion, reaction groups and pair agreement in Lumi are independent design choices. A screenshot of a decimal score gives no basis for calibrating one.
