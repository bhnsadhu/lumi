# Preparing App Review access

Keep credentials, contact phone numbers, friend codes and account recovery details out of the repository. The following plan is for the release owner. The review accounts still need to be prepared. The earlier [two-account test](validation.md) deleted its accounts.

## Before entering the review notes

1. Prepare two verified, owner-controlled Lumi accounts for [App Review](https://developer.apple.com/help/app-review/before-submitting-for-review/complete-review). Use fictional movie choices and no personal notes. Make sure each account works from a fresh installation without access to the owner's inbox.
2. On each account, rank *Dune: Part Two*, *La La Land* and *Whiplash*. Choose different favorites so the comparison shows meaningful differences. Have the second account request to follow the first. Leave the request pending. Have the first request to follow the second and accept it on the second. Recheck both directions after a cold launch.
3. Enter the primary credentials and current contact details privately in App Store Connect. Supply secondary access in the private review instructions. Establish a separate disposable test login for testing permanent deletion. Keep a replacement available. Do not change a reviewer’s access during review.
4. Check the backend, [abuse queue](moderation.md), support inbox and remaining no-cost quotas before submission and daily during review. Reviewers may block accounts or delete test data. Handle a loss of access through App Store Connect promptly.

## Draft for the private Notes field

Lumi ranks movies and helps people decide what to watch. It does not stream or sell films. No subscription or streaming login is required. The review accounts are already verified.

**Try ranking without signing in.** Choose Dune: Part Two and La La Land on Discover. Choose Liked it for both, then pick La La Land. Open Whiplash to see the recommendation based on the director. Tap Watch later. Quit and reopen Lumi to check Rankings and Watchlist. You → Export library opens the iOS share sheet with a JSON backup. You → Restore library asks for confirmation before replacing a list.

**Try sync.** Sign in under You. Skip Import guest library on the primary account to preserve the prepared rankings. Save a movie and wait for Library synced. Sign in to the same account on another installation to see it there. If you want to test guest import, use the disposable login. Import replaces the destination library.

**Try Friends.** The primary account follows the second account. Open its rankings to compare movies. Choose Accept under Follow requests to share rankings in the other direction. Each approval shares up to 25 ranked public films. Private notes, manually entered titles and watchlists stay private. Manage connection includes Report account and Block. Blocking removes both follow directions.

**Try search and services.** Typing filters local titles. Search Wikidata submits the current query. New releases lists recent premieres worldwide. Choose US streaming services to open official pages for a title or search. Availability and price depend on the provider.

**Delete an account.** Use the separate disposable login for this check. Choose You → Delete account, enter its password and confirm Permanently delete account. The action removes the synced library and connections. Shared copies cannot be recalled.
