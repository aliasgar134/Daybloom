#!/usr/bin/env bash
# Build an Android App Bundle (AAB) for Google Play from the same sources as the APK.
# Free tools only: Android SDK build-tools 36.0.0 (aapt2, d8, zipalign not needed for AAB),
# a JDK 21 (javac, jar, keytool, jarsigner), and bundletool (Google's open-source
# jar, Apache-2.0). Nothing is downloaded by this script.
#
# Signing: the AAB is signed with an EXISTING upload key. This script never creates one.
# Play App Signing then re-signs the APKs it delivers with the Google-managed app signing
# key, which is a different certificate from the upload key. See docs/store/SIGNING.md.
#
# Inputs (all required, none generated):
#   ANDROID_HOME         SDK with platforms/android-36 and build-tools/36.0.0
#   JAVA_HOME or PATH    JDK 21
#   BUNDLETOOL_JAR       path to bundletool-all-*.jar
#   DAYBLOOM_UPLOAD_KS   path to the existing upload keystore (PKCS12)
#   DAYBLOOM_UPLOAD_ALIAS alias of the upload key in that keystore
#   build/keys/upload-pass  password file for the upload keystore (not in git)
#   build/keys/upload-identity.txt  public SHA-256 of the upload certificate, recorded when it was created
#
# Fails closed on any missing input. Run `npm run build` first so dist/ is current.
set -euo pipefail
cd "$(dirname "$0")/.."

fail() { echo "FAIL CLOSED: $*" >&2; exit 1; }
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
: "${BUNDLETOOL_JAR:?Set BUNDLETOOL_JAR to the bundletool-all jar}"
: "${DAYBLOOM_UPLOAD_KS:?Set DAYBLOOM_UPLOAD_KS to the existing upload keystore}"
: "${DAYBLOOM_UPLOAD_ALIAS:?Set DAYBLOOM_UPLOAD_ALIAS}"
tools="$ANDROID_HOME/build-tools/36.0.0"
api="$ANDROID_HOME/platforms/android-36/android.jar"
for t in aapt2 d8; do test -x "$tools/$t" || fail "$tools/$t not found (install build-tools 36.0.0)"; done
test -s "$api" || fail "android.jar not found (install platform 36)"
for c in java javac jar keytool jarsigner; do command -v "$c" >/dev/null || fail "$c not on PATH (install a JDK 21)"; done
test -s "$BUNDLETOOL_JAR" || fail "bundletool jar not found"
test -s dist/index.html || fail "dist/ is missing. Run npm run build first."
test -s "$DAYBLOOM_UPLOAD_KS" || fail "upload keystore not found"
test -s build/keys/upload-pass || fail "build/keys/upload-pass not found"
test -s build/keys/upload-identity.txt || fail "build/keys/upload-identity.txt not found. Refusing to sign with an unrecorded key."

# The upload certificate must be the one recorded when it was created (public SHA-256 only).
actual="$(keytool -list -v -keystore "$DAYBLOOM_UPLOAD_KS" -storetype PKCS12 -storepass:file build/keys/upload-pass \
  -alias "$DAYBLOOM_UPLOAD_ALIAS" | awk -F': ' '/SHA256:/ {gsub(":","",$2); print tolower($2); exit}')"
expected="$(tr -d '[:space:]' < build/keys/upload-identity.txt)"
[ -n "$actual" ] && [ "$actual" = "$expected" ] || fail "upload key does not match the recorded upload identity."

# versionCode must move past the published APK (5) for any upload.
vc="$(sed -n 's/.*android:versionCode="\([0-9]*\)".*/\1/p' android/AndroidManifest.xml | head -1)"
[[ "$vc" =~ ^[0-9]+$ ]] && [ "$vc" -gt 5 ] || fail "versionCode in android/AndroidManifest.xml must be greater than 5 (got '$vc')."

mkdir -p build/android
stage="$(mktemp -d "$PWD/build/android/bundle-XXXXXXXX")"
mkdir -p "$stage"/{classes,gen,dex,proto,base/manifest,base/dex,base/assets/www}
cp -R dist/. "$stage/base/assets/www/"

# 1. Resources in proto format (required by bundletool).
"$tools/aapt2" compile --dir android/res -o "$stage/compiled.zip"
"$tools/aapt2" link --proto-format -o "$stage/proto/base-proto.zip" --manifest android/AndroidManifest.xml \
  -I "$api" --java "$stage/gen" -A "$stage/base/assets/www" "$stage/compiled.zip" \
  --min-sdk-version 29 --target-sdk-version 36 --version-code "$vc" --version-name "$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' android/AndroidManifest.xml | head -1)" \
  --auto-add-overlay

# 2. Java to DEX. Same sources and the same bootclasspath as the APK route.
find android/src "$stage/gen" -name '*.java' | sort > "$stage/sources.txt"
javac -nowarn -encoding UTF-8 -source 8 -target 8 -bootclasspath "$api:$tools/core-lambda-stubs.jar" -d "$stage/classes" @"$stage/sources.txt"
jar cf "$stage/all.jar" -C "$stage/classes" .
"$tools/d8" --release --min-api 29 --lib "$api" --output "$stage/dex" "$stage/all.jar"
cp "$stage/dex"/classes*.dex "$stage/base/dex/"

# 3. Lay out the base module the way bundletool expects.
(cd "$stage/proto" && unzip -q base-proto.zip -d "$stage/proto/x")
cp "$stage/proto/x/AndroidManifest.xml" "$stage/base/manifest/AndroidManifest.xml"
cp "$stage/proto/x/resources.pb" "$stage/base/resources.pb"
[ -d "$stage/proto/x/res" ] && cp -R "$stage/proto/x/res" "$stage/base/res"
(cd "$stage/base" && zip -q -r "$stage/base-module.zip" .)

# 4. Build the AAB, signed with the upload key.
mkdir -p build/play
java -jar "$BUNDLETOOL_JAR" build-bundle --modules="$stage/base-module.zip" --output="$stage/Daybloom.aab" --overwrite
java -jar "$BUNDLETOOL_JAR" validate --bundle="$stage/Daybloom.aab"
java -jar "$BUNDLETOOL_JAR" build-bundle --modules="$stage/base-module.zip" --output="$stage/Daybloom-signed.aab" --overwrite \
  --ks="$DAYBLOOM_UPLOAD_KS" --ks-key-alias="$DAYBLOOM_UPLOAD_ALIAS" --ks-pass="file:build/keys/upload-pass"
jarsigner -verify -certs "$stage/Daybloom-signed.aab" >/dev/null || fail "AAB signature did not verify."
cp "$stage/Daybloom-signed.aab" "build/play/Daybloom-$vc.aab"
sha256sum "build/play/Daybloom-$vc.aab" > "build/play/Daybloom-$vc.aab.sha256"
echo "Ready: build/play/Daybloom-$vc.aab (upload-signed). Not uploaded. Not released."
