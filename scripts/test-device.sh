#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME to an Android SDK}"
: "${ANDROID_SERIAL:?Set ANDROID_SERIAL to the serial of a disposable emulator}"
adb="$ANDROID_HOME/platform-tools/adb"
test "$("$adb" shell getprop ro.kernel.qemu | tr -d '\r')" = 1 || { echo "These checks need an emulator." >&2; exit 1; }
tools="$ANDROID_HOME/build-tools/36.0.0"
api="$ANDROID_HOME/platforms/android-36/android.jar"
keys="${DAYBLOOM_KEYS:-$PWD/build/keys}"
test -s build/Daybloom.apk || { echo "Build the Android app first." >&2; exit 1; }
stage="$(mktemp -d "$PWD/build/test-device-XXXXXXXX")"
mkdir -p "$stage"/{classes,gen,dex}
"$tools/aapt2" link -o "$stage/base.apk" --manifest android/test/AndroidManifest.xml -I "$api"
# Compile against the same source as the installed app. Only test classes
# are packaged here. The instrumented app supplies production classes.
"$tools/aapt2" compile --dir android/res -o "$stage/res.zip"
"$tools/aapt2" link -o "$stage/res.apk" --manifest android/AndroidManifest.xml -I "$api" --java "$stage/gen" "$stage/res.zip"
find android/src "$stage/gen" -name '*.java' > "$stage/sources.txt"
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$api:$tools/core-lambda-stubs.jar" \
  -d "$stage/classes" @"$stage/sources.txt"
jar cf "$stage/main.jar" -C "$stage/classes" .
mkdir -p "$stage/test"
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$api:$tools/core-lambda-stubs.jar" \
  -classpath "$stage/main.jar" -d "$stage/test" android/test/app/daybloom/DeviceChecks.java
jar cf "$stage/test.jar" -C "$stage/test" .
"$tools/d8" --min-api 29 --lib "$api" --classpath "$stage/main.jar" --output "$stage/dex" "$stage/test.jar"
(cd "$stage/dex" && zip -q -0 "$stage/base.apk" classes*.dex)
"$tools/zipalign" -p -f 4 "$stage/base.apk" "$stage/aligned.apk"
"$tools/apksigner" sign --ks "$keys/daybloom.p12" --ks-key-alias daybloom \
  --ks-pass "file:$keys/pass" --out "$stage/checks.apk" "$stage/aligned.apk"
"$adb" install -r --no-incremental "$stage/checks.apk"
args=()
if [[ "${DAYBLOOM_FIXTURE:-}" = true ]]; then args=(-e fixture true); fi
if [[ "${DAYBLOOM_EXPECT_USAGE:-}" = true ]]; then args+=(-e expectUsage true); fi
"$adb" shell am instrument -r -w "${args[@]}" app.daybloom.test/app.daybloom.DeviceChecks | tee "$stage/result.txt"
grep -q 'status=passed' "$stage/result.txt"
