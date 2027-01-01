#!/usr/bin/env bash
# Verifies a fresh-test APK and writes the CI evidence files. Read-only on the APK.
# Fails closed on any mismatch. It never contacts a device and never installs anything.
#
#   Usage: ANDROID_HOME=... bash scripts/verify-fresh-test.sh build/Daybloom-fresh-test.apk out-dir <source-sha>
#
# A fresh-test APK is signed with a throwaway key. It can never update an installed
# Daybloom, so this script also checks that its signer is NOT the published baseline.
set -euo pipefail
apk="${1:?usage: verify-fresh-test.sh apk out-dir source-sha}"
out="${2:?usage: verify-fresh-test.sh apk out-dir source-sha}"
source_sha="${3:?usage: verify-fresh-test.sh apk out-dir source-sha}"
: "${ANDROID_HOME:?Set ANDROID_HOME}"
tools="$ANDROID_HOME/build-tools/36.0.0"
baseline_signer="2edd49c1cddd98c1143896adfefa0b476222c21beb98636e12d4dc6a5028235b"
expected_package="app.daybloom"
expected_version_code="6"
expected_version_name="1.2.1"

test -s "$apk" || { echo "FAIL CLOSED: APK missing: $apk" >&2; exit 1; }
mkdir -p "$out"
log="$out/verification.log"
: > "$log"
say() { echo "$*" | tee -a "$log"; }

say "== apksigner verify (v1/v2/v3 and certificate)"
"$tools/apksigner" verify --verbose --print-certs "$apk" 2>&1 | tee -a "$log"
"$tools/apksigner" verify "$apk" >/dev/null || { say "FAIL CLOSED: signature does not verify"; exit 1; }
# Captured into variables, not piped into an early-exit reader, so pipefail cannot
# turn a harmless SIGPIPE into a silent failure.
certs="$("$tools/apksigner" verify --print-certs "$apk")"
signer="$(awk -F': ' '/Signer #1 certificate SHA-256 digest/ {print $2; exit}' <<< "$certs")"
test -n "$signer" || { say "FAIL CLOSED: no signer digest"; exit 1; }
say "signer SHA-256: $signer"
if [ "$signer" = "$baseline_signer" ]; then
  say "FAIL CLOSED: this APK has the published baseline signer. A fresh-test build must not use it."; exit 1
fi
say "signer is not the published baseline: OK (this is a fresh-test identity, not an update)"

say "== zipalign -c -p 4"
"$tools/zipalign" -c -p 4 "$apk" 2>&1 | tee -a "$log"
"$tools/zipalign" -c -p 4 "$apk" || { say "FAIL CLOSED: zipalign check failed"; exit 1; }
say "zipalign: OK"

say "== aapt2 dump badging"
dump="$("$tools/aapt2" dump badging "$apk")"
badging="${dump%%$'\n'*}"
say "$badging"
# Match whole attributes only: a bare name= also matches compileSdkVersionCodename=.
field() { printf '%s' "$badging" | sed -n -E "s/.*[[:space:]]$1='([^']*)'.*/\1/p"; }
pkg="$(field name)"; vc="$(field versionCode)"; vn="$(field versionName)"
[ "$pkg" = "$expected_package" ] || { say "FAIL CLOSED: package '$pkg'"; exit 1; }
[ "$vc" = "$expected_version_code" ] || { say "FAIL CLOSED: versionCode '$vc'"; exit 1; }
[ "$vn" = "$expected_version_name" ] || { say "FAIL CLOSED: versionName '$vn'"; exit 1; }
say "package=$pkg versionCode=$vc versionName=$vn: OK"

sha="$(sha256sum "$apk" | awk '{print $1}')"
size="$(stat -c %s "$apk")"
base="$(basename "$apk")"
say "sha256=$sha size_bytes=$size"
{
  echo "$sha  $base"
} > "$out/SHA256SUMS.txt"
cat > "$out/SOURCE.txt" <<TXT
Source commit built by CI: $source_sha
Repository: aliasgar134/Daybloom
Branch: arena/c22770c3-daybloom
Package: $pkg
versionName: $vn
versionCode: $vc
Signer SHA-256 (fresh-test throwaway key, NOT the published baseline): $signer
APK size (bytes): $size
APK SHA-256: $sha
TXT
say "wrote $out/SHA256SUMS.txt and $out/SOURCE.txt"
# Also published as a CI notice so the exact artifact hash can be read from the run without a download.
echo "::notice title=fresh-test APK evidence::source=$source_sha sha256=$sha size_bytes=$size package=$pkg versionCode=$vc versionName=$vn signer=$signer"
