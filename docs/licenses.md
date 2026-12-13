# Client license notices

Help opens [Open-source licenses](../public/licenses.html). The page reads the [bundled notices](../public/licenses.txt) from the same origin and keeps a return link visible on iPhone. Navigation follows the selected language. The license terms retain their original wording.

## Refresh and check

Use Node 24 and the committed npm lockfile. After a dependency change, run the generator, inspect the text diff, then check a production build.

```sh
npm ci
node scripts/build-licenses.mjs
npm run build
node scripts/build-licenses.mjs --check --dist dist
```

Use `--check` alone to verify the committed notices without writing files. After a Capacitor sync, the same check accepts `--dist ios/App/App/public`. It prints a SHA-256 digest, compares the notice text byte for byte, checks the Help links and verifies the bundled font assets.

## Inventory and sources

The [generator](../scripts/build-licenses.mjs) compares rendered JavaScript modules with Vite’s independent license inventory. It includes every direct production dependency in [package-lock.json](../package-lock.json) so native plugins and CSS-only fonts stay covered. It also includes the runtime helpers injected by Vite and Rolldown. Test tools, other development dependencies and the separately deployed server fall outside this client inventory.

- **Installed packages.** The generator reads the license and notice files from the locked package directories. Identical notices share one copy. Line endings and trailing whitespace are normalized. Lucide’s license retains the Feather icon list and the original MIT terms. The two Microsoft notices come from tslib’s `CopyrightNotice.txt` and `LICENSE.txt`.
- **Firebase.** The installed app and auth packages declare Apache-2.0 but omit a standalone license file. Their copyright lines come from the installed modules’ license headers. The full Apache 2.0 text comes from the checksum-pinned copy in `node_modules/@opentelemetry/api/LICENSE`.
- **Fonts.** The [Inter](https://github.com/rsms/inter) and [Onest](https://github.com/simpals/onest) packages each supply their own SIL Open Font License 1.1 and copyright notice in `node_modules/@fontsource-variable/<family>/LICENSE`.
- **iOS.** Local Capacitor dependencies come from the [Swift manifest](../ios/App/CapApp-SPM/Package.swift). The [resolved packages](../ios/App/App.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/Package.resolved) pin [ion-ios-filesystem 2.0.1](https://github.com/ionic-team/ion-ios-filesystem/blob/549c18ad9d9bb70d05df37cc3f6f7aa7f5d0ee52/LICENSE). Its checked-out LICENSE matched the installed Capacitor Filesystem license byte for byte. The generator checks both the Swift revision and the shared file digest, so Linux builds can verify the notice without Xcode.

Review new native pins against the corresponding checkout before updating the generator. A changed digest requires a fresh comparison of the source texts. Movie artwork, catalog data and streaming-service links have separate provenance and release requirements described in [App Store readiness](app-store-readiness.md).
