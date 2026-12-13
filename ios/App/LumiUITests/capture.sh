#!/bin/bash
# Run from a synchronized checkout. Only the two simulators created here are modified.
set -euo pipefail
cd "$(dirname "$0")/../../.."
scratch=$(mktemp -d "${TMPDIR:-/tmp}/lumi-captures.XXXXXXXX")
device=""
remove_simulator() {
  if [[ -n "$device" ]]; then
    xcrun simctl shutdown "$device" >/dev/null 2>&1 || true
    xcrun simctl delete "$device"
    device=""
  fi
}
trap remove_simulator EXIT
echo "Test log and results directory: $scratch"

# All six runs use the same app and test runner. Free compiler intermediates
# before booting a simulator, when the simulator needs the most disk space.
xcodebuild build-for-testing -project ios/App/App.xcodeproj -scheme App \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$scratch/DerivedData" \
  -jobs 2 ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)" >"$scratch/build.log" 2>&1 || {
    tail -40 "$scratch/build.log"
    exit 1
  }
mv "$scratch/DerivedData/Build/Products" "$scratch/Products"
plans=("$scratch"/Products/*.xctestrun)
[[ ${#plans[@]} -eq 1 && -f "${plans[0]}" ]] || { echo "Expected one simulator test plan"; exit 1; }
rm -r "$scratch/DerivedData"

for model in iPhone-17-Pro-Max iPhone-17-Pro; do
  device=$(xcrun simctl create "Lumi capture $model" "com.apple.CoreSimulator.SimDeviceType.$model")
  xcrun simctl bootstatus "$device" -b
  xcrun simctl status_bar "$device" override --time 9:41 --wifiBars 3 --cellularBars 4 \
    --batteryState discharging --batteryLevel 100
  for locale in es-ES fr-FR en-US; do
    run="$scratch/$model-$locale"
    if [[ "$locale" != es-ES ]]; then
      xcrun simctl uninstall "$device" com.bhanusadhu.lumi
    fi
    echo "Running $model in $locale"
    # test-without-building can ignore the CLI language flags. Keep each
    # localized plan beside its products so __TESTROOT__ continues to resolve.
    plan="$scratch/Products/$locale.xctestrun"
    cp "${plans[0]}" "$plan"
    plutil -replace LumiUITests.TestLanguage -string "${locale%-*}" "$plan"
    plutil -replace LumiUITests.TestRegion -string "${locale#*-}" "$plan"
    plutil -insert LumiUITests.EnvironmentVariables.LUMI_CAPTURE_LOCALE -string "$locale" "$plan"
    xcodebuild test-without-building -xctestrun "$plan" \
      -destination "platform=iOS Simulator,id=$device" -parallel-testing-enabled NO -collect-test-diagnostics never \
      -resultBundlePath "$run.xcresult" >"$run.log" 2>&1 || {
        tail -40 "$run.log"
        exit 1
      }
    xcrun xcresulttool export attachments --path "$run.xcresult" --output-path "$run"
    node ios/App/LumiUITests/export.mjs "$run" "$model" "$locale" "$scratch/screenshots"
  done
  remove_simulator
done
mkdir -p fastlane/screenshots
cp -R "$scratch/screenshots/" fastlane/screenshots/
rm -r "$scratch"
echo "Screenshots saved to fastlane/screenshots."
