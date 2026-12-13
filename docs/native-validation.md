# Testing Lumi on iPhone

The captures document the local-library build before account integration. Repeat the checks and refresh the screenshots against the final release candidate.

The [shared App scheme](../ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme) includes a Swift 6 UI test target for the test action. The archive action builds the app alone. [LumiUITests](../ios/App/LumiUITests/LumiUITests.swift) launches the bundled Capacitor app, uses the accessibility tree of its WKWebView and follows ordinary taps. Each run starts with a fresh installation. The test does not inject movie history or change the production code.

## What the test checks

1. Open Discover and find the starter movies in the requested language.
2. Mark *Dune: Part Two* and *La La Land* as liked. Prefer *La La Land* in the comparison.
3. Scroll the recommendations into view, open *Whiplash* and verify that the suggestion names *La La Land* as the connection through their director.
4. Save *Whiplash*, terminate the app and launch it again. Check the watchlist, both reactions and the order of the rankings.
5. Export the library and verify that the iOS share sheet presents `lumi-library.json`. Some system previews split the file name and JSON caption across two labels. The test checks both layouts and stops before selecting a recipient or saving a file.

## Repeat the captures

Use the [local iOS toolchain](ios-release.md#local-tools), Node 24 and an installed simulator runtime that supports both iPhone 17 Pro models. Run these commands at the repository root.

```sh
npm ci
npm run ios:sync
./ios/App/LumiUITests/capture.sh
```

The [capture script](../ios/App/LumiUITests/capture.sh) creates one disposable simulator at a time. It fixes the status bar at 9:41, runs the test in English, Spanish and French, and uninstalls Lumi between locales. It deletes only the simulators it created. An interrupted run leaves the results directory printed at startup available for diagnosis.

XCTest attaches full-screen PNGs of Discover, the comparison and the explanation for *Whiplash*. The [export check](../ios/App/LumiUITests/export.mjs) finds each named attachment, verifies its dimensions and opaque RGB format, then copies it without resizing. The script replaces the [localized screenshots](../fastlane/screenshots) only after all runs pass.

## Capture sizes

The local-library build passed the complete journey in all six combinations of device and language on Xcode 26.6 with iOS 26.5. Each combination produced three screenshots. All 18 passed the format and size checks and a visual review.

| Device | Portrait pixels | App Store display group |
| --- | --- | --- |
| iPhone 17 Pro | 1206 × 2622 | Dynamic Island, medium |
| iPhone 17 Pro Max | 1320 × 2868 | Dynamic Island, large |

[Apple’s screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) identify the medium Dynamic Island display in the required iPhone sizes and list the large display separately. Lumi targets iPhone. The captures are organized by locale under `fastlane/screenshots`.

## Scope

In the initial French iPhone 17 Pro run, the temporary ranking confirmation overlapped the first recommendation. Immediately tapping the poster’s center opened the ranking list through the confirmation button. The smaller-device runs scrolled the recommendation above the message before tapping it. Recheck the subsequent change to that confirmation on the release build.

These checks exercise the simulator’s native web view and share sheet. A physical iPhone still needs verification for VoiceOver, larger text, keyboard behavior, file saving and restoration, and completed sharing. Review artwork rights and the final listing before submission. This workflow does not contact App Store Connect or submit a build.
