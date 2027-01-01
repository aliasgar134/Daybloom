# Handoff

Where this branch is, what is actually verified, and the exact steps left
before anyone should call it a release.

**Branch:** `arena/c22770c3-daybloom`, forked from `main` at `9cb28f22`.
**Licence:** GPL-3.0-only (`LICENSE`).
**Attribution shown in-app:** "Based on Streak by InlitX", "Based on GymMane by
InlitX" — see `docs/THIRD_PARTY_NOTICES.md`.

## Read this first

Nothing on this branch has been built for Android or run on a device. The Java
in `android/src/` was edited by hand and **never compiled** — there is no
`javac`, no Android SDK and no `adb` in the environment this was written in.
No APK exists for this branch.

What *was* run and passed:

| Check | Result |
| --- | --- |
| `npx tsc --noEmit` | clean |
| `npm test` | **70 pass / 0 fail** |
| `npm run build` | succeeds |
| Render all 19 pages in jsdom (SSR build of `<App/>`) | all 19 rendered |
| Drive the Bloom capture bar in jsdom (real client bundle) | review panel, two clarifying questions, Save wrote 3 records, Undo restored, journal at version 2 |

What was **not** run: Playwright e2e (`tests/*.spec.ts`), `npm run test:android`,
`npm run test:device`, `npm run android`, any browser or device.

## What changed on this branch

Three commits on top of `9cb28f22`:

1. **Add the Life OS record model, assistant brain and new screens** — the
   `Data.version = 2` model with an optional `life` block, validators, the
   assistant pipeline (`parsePlan` → `resolvePlan` → `applyPlan` →
   `undoReceipts`), and the new pages and libraries.
2. **Read real wearable metrics through Health Connect and import exports** —
   `HealthReader.java` rewritten to read per-metric values and sleep stages,
   `HealthWindow.java` metric helpers, `MainActivity.importFile`, the CSV import
   path (`healthCsv.ts`), the Devices page.
3. **Add habit schedules and reminders, legal notices and honest Health Connect
   gaps** — habit schedule/reminder/snooze/archive, `habitReminderOccurrences`,
   `ReminderReceiver` task-vs-habit notifications with a snooze action, an
   accessibility-checked `HealthReader.capability` path, the in-app
   `LegalSheet`, five original SVG illustrations, the `upstream` block in
   `dist/notices.txt`, the `LICENSE` file, and the full CSS motion system.

Plus this documentation commit.

## File map

| Area | Files |
| --- | --- |
| Model and records | `src/lib/model.ts`, `records.ts`, `life.ts`, `growth.ts` |
| Assistant | `assistant.ts`, `assistantBrain.ts`, `intent.ts`, `coach.ts`, `wording.ts`, `src/features/BloomCapture.tsx`, `Bloom.tsx` |
| Task engine (Tiqo behaviour) | `taskEngine.ts`, `repetition.ts`, `src/features/Planning.tsx`, `Tasks.tsx`, `Calendar.tsx` |
| Nutrition (GymMane concepts) | `nutrition.ts`, `food.ts`, `src/data/*`, `src/features/Food.tsx` |
| Sleep / skin / recovery | `maintenance.ts`, `src/features/Sleep.tsx`, `Skin.tsx`, `Recovery.tsx` |
| Knowledge / study | `src/features/Knowledge.tsx`, `Study.tsx` |
| Devices / health import | `healthCsv.ts`, `device.ts`, `src/features/Wearables.tsx`, `HealthImport.tsx` |
| 2027 plan | `src/features/Plan2027.tsx` |
| Focus and lockdown | `src/features/Focus.tsx` (`FocusPage`) |
| Settings, legal sheet | `src/features/Settings.tsx` |
| Styling | `src/styles.css` (unchanged), `details.css` (unchanged), `mobile.css` (unchanged), `life.css` (unchanged), `legacy.css` (unchanged), **`src/os.css`** (all new component and motion CSS) |
| Android shell | `android/src/app/daybloom/{MainActivity,HealthReader,HealthWindow,ActivityReader,ReminderReceiver,AppLimitJob,ForegroundLedger,PrivacyActivity}.java` |
| Android tests | `android/test/app/daybloom/{LedgerTest,HealthWindowTest,DeviceChecks}.java` |
| Build scripts | `scripts/{android.sh,test-android.sh,test-device.sh,notices.mjs,cache.mjs,serve.mjs}` |
| Tests | `tests/{assistant,life,domain,expanded,food,growth,money,repetition}.test.ts`, `tests/*.spec.ts` (Playwright, not run here) |

## Step 1 — compile the Android Java

This is the first thing to do anywhere with a JDK. It has never been done for
the files changed on this branch, and a compiler will find mistakes that cannot
be found by reading.

Requirements: JDK 21, Android SDK Platform 36, Build-Tools 36.0.0,
Platform-Tools, Bash, zip, OpenSSL. `JAVA_HOME` and `ANDROID_HOME` set, JDK on
`PATH`.

Fastest first check (does not need the SDK):

```sh
javac -d /tmp/jb -bootclasspath "$ANDROID_HOME/platforms/android-36/android.jar:$ANDROID_HOME/build-tools/36.0.0/core-lambda-stubs.jar" \
  $(find android/src -name '*.java')
```

Things most likely to need a fix, in order:

* `HealthReader.java` imports eleven Health Connect `datatypes` classes and the
  `HealthPermissions` constants. The permission strings were checked against the
  published documentation on 2027-01-01, but **no compiler has confirmed the
  imports, the `AggregateRecordsRequest`/`OutcomeReceiver` construction or the
  `SleepSessionRecord.STAGE_TYPE_*` switch**. Expect a small number of
  signature fixes.
* `HealthReader.capability()` deliberately uses only two documented calls
  (`getSystemService(HealthConnectManager.class)` and
  `isHealthDataAvailable()`) so it has the least risk of an API-level mismatch.
* `ReminderReceiver.java` now carries `kind` and `snooze` extras and handles an
  `app.daybloom.SNOOZE` action. Check the PendingIntent flags and that the
  notification channel ids are declared once.
* `HealthWindow.java` gained `kilocalories()` and `meters()`; `test-android.sh`
  covers them with `HealthWindowTest`.

Then run the Java unit tests that need no device:

```sh
npm run test:android
```

## Step 2 — build the APK

```sh
npm ci
npm run android        # npm run build && bash scripts/android.sh
```

The builder writes `build/Daybloom.apk` and signs it with a key in
`build/keys` (or `$DAYBLOOM_KEYS` if set). **Keep the key and its `pass` file
out of Git.** This branch never reads, writes or logs the key material, and
`.gitignore` excludes `build/`. If the key is lost, the existing published APK
can no longer be updated in place — a new signing identity means a new install.

## Step 3 — test on a real device (required before release)

1. Install on an Android 14+ phone:
   `adb install -r build/Daybloom.apk`.
2. Open every one of the 19 pages from the tools sheet.
3. Type into the capture bar: "2 rotis and dal", "spent ₹150 on food",
   "study at 10:00 tomorrow", answer the clarifying questions, Save, then Undo.
4. Grant **Usage Access** and confirm today's screen time appears.
5. Grant **Health Connect** read permissions for one metric you know your watch
   writes (steps is easiest), tap **Read from Health Connect** on Devices, and
   confirm the value matches the vendor app. Then revoke one permission and
   confirm the app says "not permitted" instead of showing a zero.
6. Import a CSV export from HONOR Health or Mi Fitness, if your region allows
   an export, and confirm the rows keep their source and day.
7. Create a habit with a reminder 2 minutes ahead, background the app, and check
   the notification arrives and **Snooze** re-posts it.
8. Turn on a focus session and confirm the back gesture always leaves the
   locked view — the overlay must never trap anyone.
9. Turn on **Reduce motion** in Settings → Look & modules and confirm the
   animations stop; turn it off again.
10. Check Settings → **Legal notices & credits** shows both attribution lines.

A disposable emulator is fine for steps 1–4 and 8–10. Steps 5–7 need real watch
data.

## Step 4 — run the browser suite (not yet run)

`npm run test:e2e` needs Chromium:

```sh
npx playwright install chromium
npm run test:e2e
```

None of the Playwright specs were executed on this branch. They are unchanged
from `main`, so they should pass as before, but that is an expectation, not a
result.

## Known gaps

| Gap | Consequence |
| --- | --- |
| Java never compiled | the APK build has not been proven on this branch |
| No APK, no device run | every Android row in `docs/FEATURE_PARITY.md` is at most **implemented**, never **tested** |
| Playwright not run | no browser check, no accessibility scan, no visual check in this session |
| Voice input missing | the capture bar is text-only |
| Optional local model missing | no on-device LLM; the rules engine is the default and needs none |
| Tiqo features not ported | canvas, note graph, EPUB/PDF reader, Obsidian/Notion import |
| Motion not observed in a browser | listed as implemented, not tested |
| Health Connect raw-data API shapes | written from the published docs, not compiled |
| Node version | this sandbox had Node 22; `README.md` asks for Node 24 for a clean `npm ci` |

## Health Connect permission strings used (for the compile check)

`READ_STEPS`, `READ_SLEEP`, `READ_HYDRATION`, `READ_HEART_RATE`,
`READ_RESTING_HEART_RATE`, `READ_HEART_RATE_VARIABILITY`,
`READ_OXYGEN_SATURATION`, `READ_ACTIVE_CALORIES_BURNED`,
`READ_TOTAL_CALORIES_BURNED`, `READ_DISTANCE`, `READ_EXERCISE` —
all under `android.permission.health.*`, matching the manifest entries in
`android/AndroidManifest.xml`. The aggregation constants used are
`StepsRecord.STEPS_COUNT_TOTAL`, `SleepSessionRecord.SLEEP_DURATION_TOTAL`,
`HydrationRecord.VOLUME_TOTAL`, `ActiveCaloriesBurnedRecord.ACTIVE_CALORIES_TOTAL`,
`TotalCaloriesBurnedRecord.TOTAL_CALORIES_BURNED_TOTAL`,
`DistanceRecord.DISTANCE_TOTAL`.

## Where to look next

* `docs/FEATURE_PARITY.md` — every capability with its status.
* `docs/SOURCE_AUDIT.md` — what came from which upstream project.
* `docs/COMPONENT_PARITY.md` — the component inventory.
* `docs/MOTION_PARITY.md` — every animation and how it is disabled.
* `docs/THIRD_PARTY_NOTICES.md` — licences and attribution duties.
* `docs/TOOL_USAGE.md` — which tools were used, and which were missing.
