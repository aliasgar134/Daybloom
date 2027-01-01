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
# Signing identity. An installed app only accepts updates signed with the same
# key, so a build must never quietly invent a new one.
#   establish  create the private key once and record only its public SHA-256
#              fingerprint in build/keys/identity.txt (no key material is printed)
#   upgrade    (default) sign with the established key. Fails closed if the key or
#              the recorded fingerprint is missing or does not match.
#   fresh-test a separate throwaway key and output name, for a clean install test
#              only. Its APK cannot update an installed Daybloom.
mode="${DAYBLOOM_BUILD_MODE:-upgrade}"
keys="${DAYBLOOM_KEYS:-$PWD/build/keys}"
out_name="Daybloom.apk"
alias_name="daybloom"
case "$mode" in
  establish)
    if test -e "$keys/daybloom.p12"; then
      echo "An identity already exists in $keys. Refusing to replace it." >&2
      exit 1
    fi
    (
      umask 077
      mkdir -p "$keys"
      openssl rand -hex 32 > "$keys/pass"
      keytool -genkeypair -keystore "$keys/daybloom.p12" -storetype PKCS12 \
        -storepass:file "$keys/pass" -alias daybloom -dname 'CN=Daybloom personal build' \
        -keyalg RSA -keysize 3072 -validity 10000 -noprompt
    )
    # Record the public certificate fingerprint only, for later upgrade checks.
    fp="$(keytool -list -v -keystore "$keys/daybloom.p12" -storetype PKCS12 \
      -storepass:file "$keys/pass" -alias daybloom | awk -F': ' '/SHA256:/ {gsub(":","",$2); print tolower($2); exit}')"
    test -n "$fp" || { echo "Could not read the certificate fingerprint." >&2; exit 1; }
    printf '%s\n' "$fp" > "$keys/identity.txt"
    echo "Established identity. Public SHA-256 recorded in $keys/identity.txt."
    exit 0
    ;;
  upgrade)
    if ! test -s "$keys/daybloom.p12" || ! test -s "$keys/pass" || ! test -s "$keys/identity.txt"; then
      echo "FAIL CLOSED: no established signing identity in $keys." >&2
      echo "An upgrade build signed with a new key cannot update the installed app." >&2
      echo "Restore the original key files from the machine that first built this app. Do not create a new identity for an installed app." >&2
      exit 1
    fi
    actual="$(keytool -list -v -keystore "$keys/daybloom.p12" -storetype PKCS12 \
      -storepass:file "$keys/pass" -alias daybloom | awk -F': ' '/SHA256:/ {gsub(":","",$2); print tolower($2); exit}')"
    expected="$(tr -d '[:space:]' < "$keys/identity.txt")"
    if [ -z "$actual" ] || [ "$actual" != "$expected" ]; then
      echo "FAIL CLOSED: the key in $keys does not match the recorded identity." >&2
      exit 1
    fi
    ;;
  fresh-test)
    keys="${DAYBLOOM_FRESH_KEYS:-$PWD/build/keys-fresh-test}"
    out_name="Daybloom-fresh-test.apk"
    alias_name="daybloom-fresh-test"
    echo "fresh-test: a throwaway key. This APK cannot update an installed Daybloom." >&2
    if ! test -e "$keys/daybloom.p12"; then
      (
        umask 077
        mkdir -p "$keys"
        openssl rand -hex 32 > "$keys/pass"
        keytool -genkeypair -keystore "$keys/daybloom.p12" -storetype PKCS12 \
          -storepass:file "$keys/pass" -alias "$alias_name" -dname 'CN=Daybloom fresh-test build' \
          -keyalg RSA -keysize 3072 -validity 365 -noprompt
      )
    fi
    ;;
  *)
    echo "Unknown DAYBLOOM_BUILD_MODE=$mode (use establish, upgrade or fresh-test)." >&2
    exit 1
    ;;
esac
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

"$tools/apksigner" sign --ks "$keys/daybloom.p12" --ks-key-alias "$alias_name" \
 --ks-pass "file:$keys/pass" --out "$stage/Daybloom.apk" "$stage/aligned.apk"
"$tools/apksigner" verify --verbose "$stage/Daybloom.apk"
"$tools/zipalign" -c 4 "$stage/Daybloom.apk"
cp "$stage/Daybloom.apk" "build/$out_name"
echo "Ready: build/$out_name (mode $mode). Compare its signer with the baseline using scripts/apk-identity.sh before calling it an update."
