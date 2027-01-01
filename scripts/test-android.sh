#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p build/test-classes
javac -encoding UTF-8 -d build/test-classes android/src/app/daybloom/{ForegroundLedger,HealthWindow}.java android/test/app/daybloom/{LedgerTest,HealthWindowTest}.java
java -cp build/test-classes app.daybloom.LedgerTest
java -cp build/test-classes app.daybloom.HealthWindowTest
