# Testing Lumi on iPhone

The screenshot journey uses guest mode and the [Lumi title cards and film catalog](catalog-sources.md). Use the [configured release build](ios-release.md#bundling-the-live-account-client) so the profile includes its account controls. Sign-in, sync and friends still need separate checks on physical devices.

The [shared App scheme](../ios/App/App.xcodeproj/xcshareddata/xcschemes/App.xcscheme) includes a Swift 6 UI test target for the test action. The archive action builds the app alone. [LumiUITests](../ios/App/LumiUITests/LumiUITests.swift) launches the bundled Capacitor app, uses the accessibility tree of its WKWebView and follows ordinary taps. Each run starts with a fresh installation. The test does not inject movie history or change the production code.

## Configured client on December 13, 2026

An isolated Xcode 26.6 run passed two checks on an iPhone 17 Pro simulator running iOS 26.5. The guest opened **You**, **Sign in**, the password and recovery controls, **Create account** and **Friends**. A cold invitation launched the sign-in destination, preserved the code and reopened Friends without submitting a request. The first cold simulator run briefly showed a blank web view. Measure startup on physical hardware. No credentials were entered in these simulator checks.

The [signed production export](validation.md) includes the same public account configuration. Browser and API checks complement this test. They do not establish on-device credential persistence, mail handoff or two-device sync.

## What the test checks

1. Open Discover and find the starter movies in the requested language.
2. Mark *Dune: Part Two* and *La La Land* as liked. Prefer *La La Land* in the comparison.
3. Open *Whiplash* from the recommendations and verify that the suggestion names *La La Land* as the connection through their director.
4. Save *Whiplash*, terminate the app and launch it again. Check the watchlist, both reactions and the order of the rankings.
5. Export the library and verify that the iOS share sheet presents `lumi-library.json`. Some system previews split the file name and JSON caption across two labels. The test checks both layouts and stops before selecting a recipient or saving a file. The iOS activity extension can present an empty container while starting. The check waits for the container first and gives the file preview up to 45 seconds to appear.

### Interaction checks on December 13

During the December 13 catalog update, a fresh iPhone 17 Pro Max simulator rendered Discover in Spanish but the first tap did not open the rating sheet. The failure attachment still showed the initial three films. The test now waits for the first movie to be hittable, taps inside its cover and checks that the reaction sheet appears. It permits a single extra tap only if the original control is still present and hittable and no sheet is open. The test log identifies that retry. Keep testing the first interaction on physical hardware.

On the smaller iPhone 17 Pro, the Spanish ranking confirmation covered the top edge of the *Whiplash* cover. The recording showed the confirmation where the test tapped. The test now scrolls the recommendation into view when necessary and checks that the tap is clear of the header, confirmation and bottom tabs. It still requires the localized explanation, a successful save and persistence across relaunch.

One English Pro Max recording showed the share sheet open with the correct JSON file, disappear before the assertion, and the app switch tabs while XCTest was still waiting. The run failed. Rerunning the same test plan and binary on a fresh Pro Max simulator passed, including verification of the file preview. Leave the simulator untouched throughout the run.

## Repeat the captures

Use the [local iOS toolchain](ios-release.md#local-tools), Node 24 and an installed simulator runtime that supports both iPhone 17 Pro models. Run these commands at the repository root.

```sh
npm ci
npm run ios:release
./ios/App/LumiUITests/capture.sh
```

The [capture script](../ios/App/LumiUITests/capture.sh) compiles once, moves the product and test plan out of the temporary build directory and removes compiler intermediates before booting one disposable simulator at a time. Reusing the test plan keeps all six installations on the same binary and reduces peak disk use. It fixes the status bar at 9:41, runs the test in Spanish, French and English, and uninstalls Lumi between locales. Each test plan sets the language and region for the runner and launches the app with the same locale. Expected labels and attachment names come from the requested locale. This prevents a run in the default language from silently filling another locale’s folder. It deletes only the simulators it created. An interrupted run leaves the results directory printed at startup available for diagnosis.

On one cold launch, XCTest found the native web view before the web document was ready. On another, the first button appeared in the accessibility tree before WebKit painted the screen. The test waits up to 45 seconds for the first localized ranking button. For every capture it checks the central part of the screen for visible content, excluding the status and home bars. It retries a blank frame for up to 10 seconds, then fails if the screen is still blank. Review the actual images for layout and language after each run.

XCTest attaches full-screen PNGs of Discover, the comparison and the explanation for *Whiplash*. The [export check](../ios/App/LumiUITests/export.mjs) finds each named attachment, verifies its dimensions and opaque RGB format, then copies it without resizing. The script replaces the [localized screenshots](../fastlane/screenshots) only after all runs pass.

## Capture sizes

On December 13, 2026, a simulator build with the production account configuration and web assets from `070d3be` passed the guest journey in all six combinations of device and language on Xcode 26.6 with iOS 26.5. None of the six successful runs needed a second tap on the first movie. Each combination produced three screenshots. All 18 final PNGs passed the format and size checks and a visual review. A negative check confirmed that the exporter rejects a Spanish attachment set when asked for French. The signed iPhone export declared iOS 16.4 as its minimum version. Its privacy manifest and web files matched the synchronized project.

| Device | Portrait pixels | App Store display group |
| --- | --- | --- |
| iPhone 17 Pro | 1206 × 2622 | Dynamic Island, medium |
| iPhone 17 Pro Max | 1320 × 2868 | Dynamic Island, large |

[Apple’s screenshot specifications](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications/) list both the medium and large Dynamic Island display sizes. Lumi targets iPhone. The captures are organized by locale under `fastlane/screenshots`.

## Scope

The ranking confirmation has no button. On the iPhone 17 Pro, the first recommendation can extend beneath the fixed tab bar. In a recorded English run, XCTest tapped the card's geometric center and opened Rankings. That point was on the Rankings tab. The test now taps the visible upper left of the recommendation as soon as it appears. All three iPhone 17 Pro runs opened *Whiplash* directly and verified the localized reason. The account panel also puts Export library farther down the page. The test checks the position of the entire button, scrolls it above the fixed tabs when needed and verifies the native share sheet actually opened.

These checks exercise the simulator’s native web view and share sheet. A physical iPhone still needs verification for VoiceOver, larger text, keyboard behavior, file saving and restoration, and completed sharing. Review the final listing before submission. This workflow does not contact App Store Connect or submit a build.

## Physical device checks

The paired iPhone last reported an unavailable connection and disabled Developer Mode. For a local development install, connect and unlock the phone, trust this Mac if prompted, enable [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device/) under Settings → Privacy & Security, restart and confirm on the phone. Run the configured App scheme through Xcode with a development signature. The App Store distribution export is for App Store Connect. Keep existing libraries intact. Use a fresh test installation or a dedicated device.

Check a force quit after sign-in, verification and recovery from Mail, sync in both directions, concurrent edits to a note, offline reconnection, approval, blocking and account deletion on test identities. Check the keyboard and bottom tabs at large text sizes and verify a JSON backup saved in Files can be restored on a clean installation. Record the installation method, OS, version, build and results without device identifiers, passwords or account information.

## Invitation and activation checks

On December 13, 2026 a fresh iPhone 17 Pro simulator running iOS 26.5 exercised the Xcode 26.6 Debug build with App, Filesystem and Share. The built app declared a minimum iOS version of 16.4. Its privacy manifest matched [the source file](../ios/App/App/PrivacyInfo.xcprivacy) byte for byte, and its web assets contained the original title cards without the old poster or backdrop directories.

Use a disposable simulator with Lumi installed and substitute its identifier for `$device`. The codes below are test values.

| Test | Input | Observed result |
| --- | --- | --- |
| Cold launch | `xcrun simctl openurl "$device" 'com.bhanusadhu.lumi://friends/0123456789abcdef'` | iOS asked to open Lumi. Selecting **Open** for this test launched Friends with the service unavailable message and the **All friends** link. |
| Return from Settings | Relaunch Lumi normally, open Settings, then run `xcrun simctl openurl "$device" 'com.bhanusadhu.lumi://friends/0123456789abcdef?follow=1'`. | The Capacitor log showed the app becoming inactive, receiving the URL and becoming active again. Lumi stayed on Discover because the extra query invalidated the invitation. |
| Warm launch | `xcrun simctl openurl "$device" 'com.bhanusadhu.lumi://friends/FEDCBA9876543210'` | The same running process received the URL and switched to Friends with the same service unavailable message. |

The [handler](../src/lib/native-app.ts) navigates to an invitation for review. Opening a link cannot submit a follow request. [Seven unit tests](../src/lib/native-app.test.ts) cover parsing, launch and event ordering, activation, cleanup and unavailable native services. The simulator had no production account configuration. Repeat with verified accounts to check sync after returning to Lumi and explicit approval on a second device. The [minimum supported runtime](compatibility.md) still needs a device test.

These checks use a [custom URL scheme](https://developer.apple.com/documentation/xcode/defining-a-custom-url-scheme-for-your-app). Shared HTTPS links open the website. Universal Links remain disabled. Any future association file needs an explicit exception to the dot-file exclusion in the [Firebase Hosting configuration](../firebase.json) if published under `.well-known`. Before enabling [Associated Domains](https://developer.apple.com/documentation/xcode/supporting-associated-domains), verify that the extensionless association file is served as JSON over HTTPS without redirects and test the association on a device.
