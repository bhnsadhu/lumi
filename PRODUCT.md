# Lumi

<!-- impeccable:product-schema 1 -->

## Platform

web

## Confirmed brief

Lumi is a movie discovery and ranking app inspired by Beli. The name and the focus on movies are confirmed. The implementation choices below are initial assumptions for this first version, not additional user requirements.

## Users and purpose

Initial assumption: people who enjoy movies want to remember what they have seen, put their favorites in order, and keep a useful list of what to watch next. Comparing two familiar movies is the core ranking interaction.

## Stack

Initial implementation: React, TypeScript, and Vite. The app ships as static files and stores personal changes in the current browser. A backend, authentication provider, and movie-data credentials have not been supplied.

## Primary workflows

- Discover movies, search the catalog, and open a movie for more detail.
- Save and remove movies from a personal watchlist.
- Mark a movie watched and compare it with previously ranked movies to find its place in a personal ranking.
- Revisit the ranked list and the watchlist after a reload.
- Explore an explicitly labeled sample friends feed to understand the social experience.

## Capabilities and constraints

- Local changes persist in the current browser; they do not synchronize between devices or people.
- Sample social activity must stay distinguishable from a live account or real friends.
- Film facts and imagery should identify their actual films. Personal scores express the user's ordering and must not be presented as critic or audience ratings.
- A movie appears at most once in each personal collection. Ranking it as watched removes it from the watchlist.
- Search, filtering, and local ranking must not require a server request for each interaction.
- Accounts, live follows, shared reviews, and a comprehensive remote catalog remain open product decisions.
- All web builds include crawler rules that block named automated crawlers and query-string routes. Any Vercel deployment also needs the approved crawler-deny setting.

## Product principles

1. Make the next action obvious: watch later, or rank something already watched.
2. Use comparisons to build a meaningful personal order.
3. Keep saving and removing forgiving, with visible feedback.
4. Give film artwork and titles enough space to be recognized.
5. Describe the actual data and storage behavior plainly.

## Accessibility and inclusion

Initial implementation target: keyboard-operable controls, visible focus, sufficient contrast, useful text alternatives, accessible dialogs, reduced-motion support, and responsive layouts that retain usable touch targets. Real-device touch behavior must be checked separately from desktop emulation.

## Brand commitments

The product is named Lumi. Project pages and documentation carry no maker credits. The visual choices in `docs/design.md` are the first implementation direction and can evolve with the product.
