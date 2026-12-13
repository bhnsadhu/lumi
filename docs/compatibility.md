# iPhone and browser compatibility

Reviewed December 13, 2026 against Vite 8.4.2, Capacitor iOS 9.2.0 and Firebase JS 13.5.0.

## Release target

Use **iOS 16.4** as the minimum for Lumi on iPhone and Safari 16.4 as the web baseline. [Capacitor](https://capacitorjs.com/docs/ios) embeds WKWebView and supports iOS 16+. [Vite 8](https://vite.dev/config/build-options#build-target) targets Safari and iOS 16.4 by default. Pin the full target list in [vite.config.ts](../vite.config.ts) to preserve browser coverage across build tool upgrades.

```ts
build: { target: ["chrome111", "edge111", "firefox114", "safari16.4", "ios16.4"] }
```

Keep the app and test configurations in [Xcode](../ios/App/App.xcodeproj/project.pbxproj) at 16.4. The generated [Capacitor package](../ios/App/CapApp-SPM/Package.swift) can retain its lower iOS 16 library minimum. Check the archived app’s `MinimumOSVersion` before distribution.

This choice excludes iOS 16.0–16.3 from native installation. The reviewed app APIs work on those releases in principle, but the default build gives no guarantee for them. Supporting them would require lower browser targets, a fresh dependency audit and tests on those versions. [Vite transforms syntax](https://vite.dev/guide/build#browser-compatibility). It cannot supply missing browser APIs or storage permissions. No broad polyfill is warranted by this audit.

## Runtime checks

The versions below come from [MDN Browser Compat Data 8.1.13](https://www.npmjs.com/package/@mdn/browser-compat-data/v/8.1.13), checked against both `safari_ios` and `webview_ios`. Availability alone cannot verify a device’s storage policy, origin or keyboard behavior.

| Feature in Lumi | iOS availability | What to verify |
| --- | --- | --- |
| [Search](../src/lib/movie-search.ts), recent releases and [account requests](../src/lib/account-api.ts) use `AbortSignal.throwIfAborted()` | 15.4 | Change a query mid-request. Stale results must stay out of the next search. |
| [Sync](../src/lib/library-sync.ts) uses `structuredClone()`. Routing, translation and ranking use `Object.hasOwn()` and `Array.at()`. | 15.4 for all three | Open the app, change language, undo a comparison and sync edits to a second session. |
| [Manual movies](../src/components/MovieSheets.tsx) and [sync requests](../src/lib/account-sync.ts) use `crypto.randomUUID()` | 15.4, [secure contexts only](https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID) | Test on HTTPS and the installed app’s `capacitor://localhost` origin. Add a manual movie and confirm a first write reaches the server. Plain HTTP on a LAN address can fail this check. |
| [Sheets](../src/components/Common.tsx) and [styles](../src/styles.css) use Visual Viewport, `dvh` and `:has()` | 13 for Visual Viewport, 15.4 for the others | Open the keyboard, rotate, dismiss it and check the bottom actions. Dynamic viewport height remains available when the viewport listener is absent. |
| [Title cards](../src/components/TitleArt.tsx) use `container-type: inline-size` and `cqi` | 16 | Check that long titles fit on small cards, comparison sheets and ranked rows. |
| Filter sizing, balanced headings, paragraph wrapping and scrollbar colors | `field-sizing` and `scrollbar-color` from 26.2, `text-wrap: balance` from 17.5 and `pretty` from 26 | Treat as visual enhancements. Keep ordinary line wrapping and native select sizing usable. The layout below 580 px renders the selected label over a full-size native control. Check long French and Spanish filters at 320 px and in landscape. |
| [Sharing and backups](../src/lib/platform.ts) | Web Share from 12.2, clipboard writes from 13.4 with a user gesture, `Blob.text()` from 14.5 | Verify manual link copying after a clipboard denial. Test the native Filesystem and Share plugins, cancellation, and restoring JSON from Files. |

## Accounts and release evidence

[Firebase Auth](https://firebase.google.com/docs/web/environments-js-sdk) uses the JavaScript SDK for email and password. [Lumi’s adapter](../src/lib/account-auth.ts) supplies IndexedDB first and browser local storage second to `initializeAuth`. The [persistence order](https://firebase.google.com/docs/reference/js/auth.dependencies#dependenciespersistence) lets the SDK choose an available backend. The locked Auth package 1.13.12 can use memory if neither store works. A session may then end on reload. Guest data and the offline queue separately depend on local storage. Email verification and password reset require a return to the app. No OAuth popup or redirect resolver is configured.

A temporary production build using placeholder configuration loaded the real SDK in Playwright WebKit 27.2. A local fixture intercepted the sign-in request and returned an invalid-login response. The expected error appeared with normal storage, with IndexedDB disabled and with both stores blocked. No live account was used. The [account suite](../tests/account.spec.ts) replaces the identity adapter and exercises the UI and sync controller separately.

The installed simulator at review time was iOS 26.5. The [native test log](native-validation.md) covers the local library. Before claiming minimum-version account support, repeat the core checks on iOS 16.4 and a current iPhone using the signed build. Verify sign-in survives force quit with storage enabled, email verification refreshes, offline edits reach another device after reconnecting, and signing out clears the visible account library. Confirm the API accepts the installed app’s origin.

The runtime minimum is separate from the build toolchain. [Capacitor’s current documentation](https://capacitorjs.com/docs/ios#ios-support) lists Xcode 27+. The recorded Xcode 26.6 run establishes a local result only. Recheck [Apple’s upload requirements](https://developer.apple.com/support/upcoming-requirements/) for each submission.
