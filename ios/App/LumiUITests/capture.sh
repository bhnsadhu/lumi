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

for model in iPhone-17-Pro-Max iPhone-17-Pro; do
  device=$(xcrun simctl create "Lumi capture $model" "com.apple.CoreSimulator.SimDeviceType.$model")
  xcrun simctl bootstatus "$device" -b
  xcrun simctl status_bar "$device" override --time 9:41 --wifiBars 3 --cellularBars 4 \
    --batteryState discharging --batteryLevel 100
  for locale in en-US es-ES fr-FR; do
    run="$scratch/$model-$locale"
    if [[ "$locale" != en-US ]]; then
      xcrun simctl uninstall "$device" com.bhanusadhu.lumi
    fi
    echo "Running $model in $locale"
    xcodebuild test -project ios/App/App.xcodeproj -scheme App \
      -destination "platform=iOS Simulator,id=$device" -parallel-testing-enabled NO -collect-test-diagnostics never \
      -derivedDataPath "$scratch/DerivedData" -resultBundlePath "$run.xcresult" \
      -testLanguage "${locale%-*}" -testRegion "${locale#*-}" >"$run.log" 2>&1 || {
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
