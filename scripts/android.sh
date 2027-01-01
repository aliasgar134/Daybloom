#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
tools="$ANDROID_HOME/build-tools/36.0.0"
api="$ANDROID_HOME/platforms/android-36/android.jar"
test -s "$api" && test -x "$tools/aapt2" && test -s dist/index.html || {
  echo "Build the web app first and install Android SDK Platform 36 and Build-Tools 36.0.0." >&2
  exit 1
}
# Use fresh intermediates so stale Java classes and web bundles can't ship.
mkdir -p build/android
stage="$(mktemp -d "$PWD/build/android/work-XXXXXXXX")"
mkdir -p "$stage"/{classes,gen,dex,assets/www}
cp -R dist/. "$stage/assets/www/"
"$tools/aapt2" compile --dir android/res -o "$stage/compiled.zip"
"$tools/aapt2" link -o "$stage/base.apk" --manifest android/AndroidManifest.xml \
  -I "$api" --java "$stage/gen" -A "$stage/assets" "$stage/compiled.zip" \
  --min-sdk-version 29 --target-sdk-version 36 --auto-add-overlay \
  -0 webp -0 png -0 woff2
find android/src "$stage/gen" -name '*.java' | sort > "$stage/sources.txt"
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$api:$tools/core-lambda-stubs.jar" -d "$stage/classes" @"$stage/sources.txt"
jar cf "$stage/all.jar" -C "$stage/classes" .
"$tools/d8" --release --min-api 29 --lib "$api" --output "$stage/dex" "$stage/all.jar"
(cd "$stage/dex" && zip -q -0 "$stage/base.apk" classes*.dex)
"$tools/zipalign" -p -f 4 "$stage/base.apk" "$stage/aligned.apk"

# Preserve signing identity across private builds. Do not put the key or
# password in source control or send them with the APK.
keys="${DAYBLOOM_KEYS:-$PWD/build/keys}"
if ! test -e "$keys/daybloom.p12"; then
  (
    umask 077
    mkdir -p "$keys"
    openssl rand -hex 32 > "$keys/pass"
    keytool -genkeypair -keystore "$keys/daybloom.p12" -storetype PKCS12 \
      -storepass:file "$keys/pass" -alias daybloom -dname 'CN=Daybloom personal build' \
      -keyalg RSA -keysize 3072 -validity 10000 -noprompt
  )
fi
"$tools/apksigner" sign --ks "$keys/daybloom.p12" --ks-key-alias daybloom \
 --ks-pass "file:$keys/pass" --out "$stage/Daybloom.apk" "$stage/aligned.apk"
"$tools/apksigner" verify --verbose "$stage/Daybloom.apk"
"$tools/zipalign" -c 4 "$stage/Daybloom.apk"
cp "$stage/Daybloom.apk" build/Daybloom.apk
echo "Ready: build/Daybloom.apk"
