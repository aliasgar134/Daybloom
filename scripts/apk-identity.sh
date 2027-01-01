#!/usr/bin/env bash
# Compare a candidate APK with a baseline APK before calling the candidate an update.
# Checks, using apksigner and aapt2 (both from the Android SDK build-tools):
#   1. the signer certificate SHA-256 digest matches exactly (no key material is read)
#   2. the package name matches
#   3. the candidate versionCode is greater than the baseline versionCode
# It does not install anything and does not contact a device.
#
# Usage: ANDROID_HOME=... bash scripts/apk-identity.sh baseline.apk candidate.apk
set -euo pipefail
baseline="${1:?baseline APK}"
candidate="${2:?candidate APK}"
: "${ANDROID_HOME:?Set ANDROID_HOME to your Android SDK}"
tools="$ANDROID_HOME/build-tools/36.0.0"
test -x "$tools/apksigner" && test -x "$tools/aapt2" || { echo "Needs build-tools 36.0.0." >&2; exit 1; }

signer() { "$tools/apksigner" verify --print-certs "$1" | awk -F': ' '/Signer #1 certificate SHA-256 digest/ {print $2; exit}'; }
badging() { "$tools/aapt2" dump badging "$1" | head -1; }
field() { printf '%s' "$1" | sed -n "s/.*$2='\([^']*\)'.*/\1/p"; }

"$tools/apksigner" verify "$baseline" >/dev/null || { echo "FAIL: baseline does not verify." >&2; exit 1; }
"$tools/apksigner" verify "$candidate" >/dev/null || { echo "FAIL: candidate does not verify." >&2; exit 1; }

sb="$(signer "$baseline")"; sc="$(signer "$candidate")"
pb="$(field "$(badging "$baseline")" name)"; pc="$(field "$(badging "$candidate")" name)"
vb="$(field "$(badging "$baseline")" versionCode)"; vc="$(field "$(badging "$candidate")" versionCode)"

echo "baseline  package=$pb versionCode=$vb signer=$sb"
echo "candidate package=$pc versionCode=$vc signer=$sc"
fail=0
[ -n "$sb" ] && [ "$sb" = "$sc" ] || { echo "FAIL: signer differs. An installed app will refuse this as an update." >&2; fail=1; }
[ "$pb" = "$pc" ] || { echo "FAIL: package differs." >&2; fail=1; }
[ -n "$vb" ] && [ -n "$vc" ] && [ "$vc" -gt "$vb" ] || { echo "FAIL: candidate versionCode must be greater than the baseline." >&2; fail=1; }
if [ "$fail" -ne 0 ]; then exit 1; fi
echo "PASS: same signer, same package, higher versionCode. Seeded in-place update test is still required on a device."
