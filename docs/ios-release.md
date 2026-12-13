# Shipping Lumi on iPhone

Lumi bundles its production web assets inside a Capacitor iOS application. The app opens locally, without loading the hosted website. Guest libraries remain on each installation. A configured account syncs a private library between the web and installed app; export and restore also work without an account.

The Xcode project is `ios/App/App.xcodeproj`, scheme `App`, bundle identifier `com.bhanusadhu.lumi`. iOS 16.4 is the minimum supported version, matching the explicit web build target. The first native release targets iPhone. Keep the bundle identifier stable after registration.

## Local tools

Install shared tools outside the repository:

```sh
npm install --global --prefix "$HOME/.local" @capacitor/cli@9.2.0
brew install fastlane
export PATH="$HOME/.local/bin:/opt/homebrew/bin:$PATH"
npm ci
fastlane ios simulator
```

Fastlane 2.243.0 is the tested version. Homebrew manages its Ruby runtime and makes it available to other projects. No hosted build service is required. `fastlane ios prepare` type-checks, tests, builds and synchronizes assets. `npm run ios:open` opens the project in Xcode.

## Bundling the live account client

Keep the four public values in [the client template](../.env.example) in `~/.config/lumi/client.env`. A complete environment override takes precedence. Supplying only part of an override fails the build to avoid mixing projects. Keep server credentials separate. The release check validates the client, tests the live API on the production origins and builds with the same settings.

Use `npm run ios:release` to prepare Xcode with accounts enabled. Run it after any guest build or capture session. The regular `npm run ios:sync` keeps development and fixture tests independent of the private configuration folder. `fastlane ios archive` runs the release build and exports a signed IPA locally. It does not upload the archive. The web equivalent is `npm run build:release`.

## Signing and TestFlight

The existing Apple developer team is selected in the Xcode project. Xcode automatic signing may create the required Lumi provisioning profile. The lanes do not revoke certificates or change another app's signing setup. The account holder must accept any updated Apple agreements before Apple permits distribution signing.

After export, Fastlane [inspects the signed IPA](../scripts/verify-ipa.mjs) before any upload can start. It checks the Apple signature, iPhone target, bundle identity, debugging entitlement, app privacy manifest and absence of legacy artwork. The packaged web files must match the current release build byte for byte. To repeat the check on macOS, leave the matching `dist` directory in place and run `node scripts/verify-ipa.mjs` from the repository root.

Create the App Store Connect app record for `com.bhanusadhu.lumi` before uploading. The beta lane can use the existing Xcode account without an API key. For repeatable headless uploads on another machine, the optional API-key path below is supported.

The `beta`, `store_upload` and `listing` lanes first run `npm run release:check`. It refuses an upload without production account configuration, checks both browser and installed-app CORS origins, verifies the API rejects unauthenticated library access, and rejects the uncleared demonstration artwork directories. This protects against accidentally uploading the guest-only build while live services are missing. It does not replace the live journeys and final evidence in [App Store readiness](app-store-readiness.md).

`fastlane ios listing` uploads the three localized metadata folders and the real iPhone screenshots using an App Store Connect API key. It leaves review submission and release disabled. Recapture screenshots after visible product changes before using this lane.

The checked-in English, Spanish and French descriptions are drafts for the account-enabled launch. They describe optional sync and approved friendships. Pair them only with the configured release build. Verify each claim against the final live build before using the listing lane.

Run `node scripts/check-listing.mjs` to check localized text limits, keyword bytes, URLs and both screenshot sets offline. The listing lane and CI run this automatically. [App information](https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/) and [version information](https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/) have separate rules. Version 1.0 omits What's New. For a subsequent version, require localized release notes and update the first-version check. Prepare [review access](review-access.md) separately.

If using an API key, keep the App Store Connect team API key outside the repository, for example in a private directory under `~/.config/lumi/`. Provide these environment variables locally:

```sh
export APPLE_TEAM_ID='your team ID'
export APP_STORE_CONNECT_KEY_ID='your key ID'
export APP_STORE_CONNECT_ISSUER_ID='your issuer ID'
export APP_STORE_CONNECT_KEY_PATH='/absolute/path/to/private-key.p8'
fastlane ios beta
```

Run `fastlane ios beta` with the configured Xcode account, or supply the API-key variables above. The beta lane archives and uploads without inviting testers or distributing externally. App Store Connect processing may continue after upload. Increment the build number in Xcode before each subsequent upload. Never commit a key, certificate, provisioning profile or generated archive.

## Before App Store submission

- Test on a physical iPhone: keyboard, safe areas, VoiceOver, large text, offline restart, file restore and sharing. Simulator and browser checks do not establish hardware behavior.
- Review the [original title cards and catalog sources](catalog-sources.md), including font licenses. Check that the archive contains no legacy posters or backdrop. [Recapture screenshots](native-validation.md) in all three languages from the final account-enabled build.
- Complete the listing, localized screenshots, age rating, review contact, content-rights answers, export-compliance answers and App Privacy details in App Store Connect. Do not infer declarations from a successful build.
- Use `https://lumi.bhanusadhu.com/privacy.html` and `/support.html` for the policy and support URLs. The privacy declaration must match the final binary and its external catalog requests.
- Confirm the app price is free. This setup adds no purchases, subscriptions or paid services.
- Run `fastlane ios store_upload` to upload a signed build for release preparation. It intentionally does not submit for review or enable automatic release. At the release checkpoint, review the concrete listing and build, then submit the selected build through App Store Connect or add a reviewed submission lane.

Fastlane automates repeatable build and upload work. Apple credentials, content rights, accurate declarations and Apple's review are still release prerequisites. The current setup is not evidence of App Store approval.

References: [Fastlane setup](https://docs.fastlane.tools/getting-started/ios/setup/), [API-key authentication](https://docs.fastlane.tools/app-store-connect-api/), [TestFlight uploads](https://docs.fastlane.tools/actions/upload_to_testflight/), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).
