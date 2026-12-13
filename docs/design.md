# Lumi design direction

This is the initial implementation direction for a working movie app. It records design assumptions, not user-confirmed brand requirements.

The direction draw selected `editorial-greeting` with seed `1358710371`. The build carries that choice through a warm paper ground, Instrument Serif headings and wordmark, and recognizable film artwork. Instrument Sans carries controls and metadata so editorial character does not compete with the task.

Two deliberate exceptions support interaction: circular controls on posters are functional save buttons, and the mobile movie shelf clips the next poster to signal horizontal scrolling. Neither is decorative chrome.

## The experience

Lumi helps someone choose their next film and order the films they already know. The first screen should make discovery usable immediately: recognizable posters, one featured film, a visible search control, and a direct route to personal lists. The signature interaction is choosing between two films to place a newly watched film in a personal ranking.

## Visual system

| Role | Direction |
| --- | --- |
| App ground | Warm white, `#faf9f6` |
| Primary accent | Deep forest green, `#285245` |
| Main text | Near-black with a warm cast |
| Secondary text | A neutral dark enough for readable metadata |
| Brand type | Editorial serif for the Lumi wordmark and feature heading |
| Interface type | Crisp sans for navigation, controls, film metadata, and lists |
| Imagery | Real movie posters; a wide cinematic Interstellar still for the initial feature |
| Structure | Quiet borders, clear alignment, generous section separation, compact related information |

The green identifies the primary action and selected states. Poster artwork supplies most of the color. Decorative gradients, glows, tinted icon squares, and repeated boxed feature cards do not carry the design.

Use a small fixed type scale for interface text, restrained letter spacing, and tabular numerals for ranking positions. Keep titles readable at narrow widths; allow wrapping instead of shrinking essential labels. Film titles and images carry hierarchy before small metadata.

## Responsive composition

On desktop, a persistent sidebar anchors Discover, Rankings, Watchlist, and Friends. The content area contains the wide feature, movie rows or grids, and a compact social preview where space permits.

On phones, navigation becomes a bottom bar with safe-area padding. Content becomes a single column; movie collections use a usable grid or native horizontal scrolling. Search stays easy to reach. The featured film remains recognizable without pushing all actions below the first screen.

Touch controls target at least 44 by 44 CSS pixels. Inputs remain at least 16 pixels on coarse pointers. Use dynamic viewport units for screen-bound overlays, preserve pinch zoom, gate hover effects by pointer capability, and prevent scroll chaining inside overlays.

## Ranking interaction

The comparison asks a single question: which movie did you enjoy more? Each option includes the title and poster. Treat choosing as a decision about personal taste; do not mix in community ratings that could bias it.

- A first movie can be ranked without a comparison.
- New movies are inserted into the existing ordered list through comparisons.
- A clear escape route lets the user stop without committing a partial result.
- Commit the new order once the comparison flow finishes.
- Give the user the resulting position and a route back to the ranked list.
- Re-ranking must not duplicate a movie or silently lose unrelated movies.

Avoid a theatrical tournament or a predetermined number of comparisons. The number of decisions should follow the list size and the placement algorithm. Keep pointer feedback immediate and keyboard choices free of animation delays.

## Component behavior

Use semantic buttons and links with visible focus. Accessible dialog primitives own focus trapping, Escape dismissal, and focus restoration. Movie images have reserved aspect ratios to prevent layout shifts. A failed image leaves a readable title and intentional fallback.

Saving to a watchlist changes the control immediately and provides concise feedback. Removal is reversible. Empty lists explain their next useful action; empty searches preserve the query and offer a clear way to reset it. Search and filters should produce visible results without changing the full page unexpectedly.

A label such as “Sample activity” belongs alongside the social feed. Never imply that sample profiles, likes, or friend scores came from an authenticated network.

## Motion

Motion confirms a state change or preserves spatial context. Use short, interruptible transitions; press feedback is immediate, while occasional dialog or toast transitions can run around 150–250 milliseconds. Animate transforms and opacity where possible. Avoid staged page entrances, looping decoration, or motion that delays repeated comparisons.

Honor `prefers-reduced-motion` with static changes or short fades. If a surface uses translucency, provide a solid equivalent when reduced transparency or higher contrast is requested.

## Verification

Check the rendered app at narrow phone, tablet, and desktop widths. Exercise search, filters, detail dismissal, watchlist add/remove, first ranking, multiple comparisons, cancellation, re-ranking, reload persistence, and empty states. Check keyboard focus and reduced motion as actual interaction states. Desktop emulation verifies layout; safe areas, keyboard resizing, sticky hover, and touch feel still require a physical phone.
