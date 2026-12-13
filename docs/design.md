# Lumi’s interface

The app starts with a familiar movie and a decision: save it or rank it. The screen is designed for an iPhone held in one hand. Larger layouts reuse the same hierarchy and give collections more columns.

The [Beacons study](research/beacons.md) records observed styles and published design explanations. The [Beli study](research/beli.md) records ranking mechanics and their limitations. [Product decisions](product-decisions.md) connects each substantial choice to a problem, tradeoff and acceptance check.

## Visual choices

| Choice | Reason |
| --- | --- |
| White surface, near-black text, black primary action | Film art carries color; the next action remains legible across it. |
| Onest headings and Inter interface text | Mirrors the current reference’s type roles while keeping long film titles readable. |
| Cobalt selection, #2740e7 | Navigation and saved states share a recognizable selected color. |
| Lavender asterisk identity | Gives Lumi its own compact mark at app-icon size. |
| Pale starter panel with three real films | A new viewer can make a useful first choice without a tutorial or invented history. |
| Two poster columns on phones | Artwork remains recognizable, titles can wrap and bookmarks retain 44px targets. |
| Five labeled bottom tabs | Discovery, rankings, watchlist, friends and profile remain one tap away. |
| Detail sheets on phones, dialogs on larger screens | Keep the originating collection in place while the viewer makes a decision. |

## Interaction

The header separates search from ranking. Search opens details; ranking goes straight to a reaction. Comparisons ask which film the viewer preferred, and keep both movies equally visible. They compare within the selected reaction group and commit only at completion.

Saving changes the bookmark immediately. Removal offers undo. Private notes prompt before discarding an edit. Restoring a backup describes the incoming counts and asks before replacing the current library. A failed write surfaces an export action rather than pretending the data persisted.

Motion is limited to press feedback and sheet transitions. Reduced motion removes spatial transitions. Inputs retain 16px text and pinch zoom remains available. Hover treatments apply only to devices with a precise hover pointer. Safe-area padding protects the header, tab bar and sheets; the visual viewport keeps sheets above the software keyboard.

## Scope of verification

Browser tests exercise Chrome and iPhone WebKit at small and large phone widths, three languages, dialogs, collection persistence and keyboard focus. Native compilation checks the Xcode project and plugins. A physical iPhone remains necessary to validate actual keyboard, VoiceOver, safe areas and sharing behavior before App Store release.
