#!/usr/bin/env bash
# Identity gate for a candidate APK, before anyone calls it an update of the app on
# users' phones. Read-only: it verifies signatures and reads public certificate data.
#
#   Usage: ANDROID_HOME=... bash scripts/apk-identity.sh candidate.apk [baseline.apk]
#
# Checks, all fail closed:
#   1. the candidate verifies with apksigner
#   2. its signer certificate SHA-256 equals the published baseline fingerprint below
#      (the one printed in README.md at commit 9cb28f2, the app users already have)
#   3. its package is app.daybloom
#   4. its versionCode is greater than the published baseline versionCode (5)
#   5. if a baseline APK is also given, it verifies, has the same signer, and its
#      versionCode is lower than the candidate's
#
# This does not install anything and does not contact a device. The Google Play
# app signing certificate is not known to this script; that is checked in Play
# Console (see docs/store/SIGNING.md).
set -euo pipefail

PUBLISHED_SIGNER_SHA256="2edd49c1cddd98c1143896adfefa0b476222c21beb98636e12d4dc6a5028235b"
PUBLISHED_VERSION_CODE=5
EXPECTED_PACKAGE="app.daybloom"

candidate="${1:?usage: apk-identity.sh candidate.apk [baseline.apk]}"
baseline="${2:-}"
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK (build-tools 36.0.0)}"
tools="$ANDROID_HOME/build-tools/36.0.0"
test -x "$tools/apksigner" && test -x "$tools/aapt2" || { echo "FAIL CLOSED: build-tools 36.0.0 (apksigner, aapt2) not found." >&2; exit 1; }
test -s "$candidate" || { echo "FAIL CLOSED: candidate APK missing: $candidate" >&2; exit 1; }

signer() { "$tools/apksigner" verify --print-certs "$1" | awk -F': ' '/Signer #1 certificate SHA-256 digest/ {print $2; exit}'; }
badging() { "$tools/aapt2" dump badging "$1" | head -1; }
field() { printf '%s' "$1" | sed -n "s/.*$2='\([^']*\)'.*/\1/p"; }

check_apk() {
  local apk="$1" label="$2"
  "$tools/apksigner" verify "$apk" >/dev/null || { echo "FAIL CLOSED: $label does not verify." >&2; exit 1; }
  local b; b="$(badging "$apk")"
  PKG="$(field "$b" name)"; VC="$(field "$b" versionCode)"; SIG="$(signer "$apk")"
  echo "$label package=$PKG versionCode=$VC signer=$SIG"
}

check_apk "$candidate" candidate
cp_pkg="$PKG"; cp_vc="$VC"; cp_sig="$SIG"
fail=0
[ "$cp_sig" = "$PUBLISHED_SIGNER_SHA256" ] || { echo "FAIL: candidate signer is not the published baseline signer. An installed app would refuse it as an update." >&2; fail=1; }
[ "$cp_pkg" = "$EXPECTED_PACKAGE" ] || { echo "FAIL: package is '$cp_pkg', expected $EXPECTED_PACKAGE." >&2; fail=1; }
[[ "$cp_vc" =~ ^[0-9]+$ ]] && [ "$cp_vc" -gt "$PUBLISHED_VERSION_CODE" ] || { echo "FAIL: candidate versionCode must be greater than the published $PUBLISHED_VERSION_CODE." >&2; fail=1; }

if [ -n "$baseline" ]; then
  test -s "$baseline" || { echo "FAIL CLOSED: baseline APK missing: $baseline" >&2; exit 1; }
  check_apk "$baseline" baseline
  [ "$SIG" = "$PUBLISHED_SIGNER_SHA256" ] || { echo "FAIL: baseline signer is not the published signer." >&2; fail=1; }
  [ "$PKG" = "$cp_pkg" ] || { echo "FAIL: baseline and candidate packages differ." >&2; fail=1; }
  [ "$VC" -lt "$cp_vc" ] || { echo "FAIL: candidate versionCode must be higher than the baseline." >&2; fail=1; }
fi

if [ "$fail" -ne 0 ]; then exit 1; fi
echo "PASS: signer matches the published baseline, package is $EXPECTED_PACKAGE, versionCode $cp_vc > $PUBLISHED_VERSION_CODE."
echo "Still required: a seeded in-place update test on a real device (docs/store/TEST_PLAN.md)."
