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
| Voice input is browser-only | the capture bar uses the browser SpeechRecognition where one exists; the Android app does not request `RECORD_AUDIO`, so dictation is reported as unavailable in the app. Typing is the working route there. See *Voice capture* below. |
| Watch and offline model | no smartwatch app; no on-device LLM. Not built, not claimed. |
| PDF and EPUB reading | not supported: no licensed renderer is installed. The Library registers them and says so. |
| Optional local model missing | no on-device LLM; the rules engine is the default and needs none |
| Tiqo features not ported | canvas, note graph, EPUB/PDF reader, Obsidian/Notion import |
| Motion not observed in a browser | listed as implemented, not tested |
| Health Connect raw-data API shapes | written from the published docs, not compiled |
| Node version | this sandbox had Node 22; `README.md` asks for Node 24 for a clean `npm ci` |

## Voice capture (this round)

What runs, and where:

* `src/lib/dictation.ts` holds the capability status, the error mapping and the
  session. It is pure and tested in `tests/dictation.test.ts`.
* `src/features/BloomCapture.tsx` shows the status line. Network dictation needs an
  explicit "Allow once and dictate" tap first, so audio is never sent silently.
* Android WebView is detected from the user agent and reported as
  `in-app-blocked`. The app requests no microphone permission, so it cannot listen.
* Stale callbacks are dropped by a per-session token. Typed text is never
  overwritten by late speech; heard text waits on its own line ("Use heard text").
* Sending stops any live session.

Parser fixes in the same round (all covered by `tests/voiceCapture.test.ts`):

* A comma before a task verb or "remind" starts a new item, so a study task is no
  longer folded into an expense note.
* A day word sets the default only when it is in the opening clause. Before this,
  "spent 150 on lunch, study tomorrow" saved the lunch for tomorrow.
* Written dates ("3 jan", "jan 3", "3rd January") are read. Numeric dates such as
  `3/1` are not guessed.
* The paneer alias pointed at cucumber (code 168409) and has been removed, so
  paneer asks for an amount.

Not yet verified on a device: dictation in Chromium-based browsers with a real
microphone. The consent and session logic is unit-tested with fake recognizers,
not with a live recogniser.

## APK build audit (this round)

**Result: no APK was built.** Every tool the build needs is missing from this
sandbox:

| Needed by `scripts/android.sh` | Found here |
| --- | --- |
| `ANDROID_HOME` with Platform 36 and Build-Tools 36.0.0 (`aapt2`, `d8`, `zipalign`, `apksigner`) | no |
| JDK (`javac`, `java`) | no |
| `keytool` | no |
| `adb` (device smoke) | no |
| `zip`, `openssl` | yes |

The Android SDK download host is not on this sandbox's allowed list, so the tools
cannot be fetched here.

What was checked at source level, without a compiler:

* All 12 Java files under `android/` parse with `javalang` (syntax only, no types).
* `AndroidManifest.xml` and the 4 resource XML files are well-formed.
* Package `app.daybloom`, versionName `1.2.0`, versionCode `5`.
* 13 permissions, and none is `RECORD_AUDIO`.

Reproducible steps on a machine that has the SDK (not run here):

```sh
# 1. Build the web bundle, then the Android package.
npm ci && npm run build
export ANDROID_HOME=/path/to/Android/Sdk   # Platform 36, Build-Tools 36.0.0
export JAVA_HOME=/path/to/jdk-21
npm run android            # writes build/Daybloom.apk, signed with a local key

# 2. Host tests for the Java logic.
npm run test:android

# 3. Device smoke (a physical Android 14+ phone, USB debugging on).
adb install -r build/Daybloom.apk
adb shell am start -n app.daybloom/.MainActivity
```

Signing note: `scripts/android.sh` creates a personal key under `build/keys/`
(git-ignored) if none exists. Keep that key private. Do not share the APK as a
release without the owner's distribution licence decision, which is still pending.

Device smoke checklist (to be run by a person with a phone; none of it is done):

1. App opens to the home screen and the capture bar is visible.
2. The dictate control says "Dictation is not available in the app"; typing a
   sentence still reviews and saves it.
3. Notes, Library and Streak screens open and scroll.
4. Export a JSON backup, delete the app data, import the backup, and check the
   records return.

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

## Round 8: Streak gestures, linked-note graph, upgrade gate

Code (all in this branch):

* **Habit card gestures** (`src/lib/gesture.ts`, `src/features/Habits.tsx`). Tap keeps
  its action (complete, or add one). A long press (480 ms) opens the habit detail
  sheet. Moving more than 10 px, a `pointercancel`, or leaving the card cancels the
  press, so a scroll never toggles or opens anything. The click that follows a long
  press is ignored. Shift+Enter is the keyboard route, announced with
  `aria-keyshortcuts`. Tests: `tests/gesture.test.ts` (6), flow
  `tests/flow/streak-gestures.flow.mjs` (13 checks, jsdom).
* **Undo everywhere on the card.** Completing, clearing and logging a slip all offer
  Undo. Before, a logged slip had no undo.
* **Empty states.** With zero habits the page says "No habits yet" and offers
  New habit. It no longer says "No habits due on this day".
* **Chart labels.** The stat chart is a labelled group. Each bar is a labelled image
  with its date and value (or "not yet" for future days). Week bars show the weekday
  letter and the date. Year bars show the month name.
* **Press feedback and reduced motion.** A press shows a ring at once. The squeeze
  is under `prefers-reduced-motion: no-preference` only.
* **Linked-note graph** (`src/lib/noteGraph.ts`, Knowledge → Graph). The Graph tab was
  a text list of links. It is now an SVG node-and-edge view. Nodes are keyboard
  buttons that open their note. The text list stays as the accessible alternative.
  Bounded to 200 notes with truncation reported. Tests: `tests/noteGraph.test.ts`
  (6). Flow: `tests/flow/graph.flow.mjs` (8 checks, jsdom).

Signing and upgrade gate (`scripts/android.sh`, `scripts/apk-identity.sh`):

* `DAYBLOOM_BUILD_MODE` is one of three modes. It is checked before any compile.
  * `establish`: creates the key once and records only its public SHA-256
    fingerprint in `build/keys/identity.txt`. Refuses to replace an existing key.
  * `upgrade` (default): fails closed unless the key, the passphrase file and the
    recorded fingerprint all exist and match. A new key cannot update an installed
    app.
  * `fresh-test`: a separate throwaway key and output name
    (`build/Daybloom-fresh-test.apk`). This APK cannot update an installed Daybloom.
* Checked here with fake SDK stubs: upgrade with no identity exits 1 with
  FAIL CLOSED; an unknown mode exits 1; `establish` with an existing key exits 1.
  `apksigner` and `keytool` were not run, because the SDK and JDK are absent.
* `scripts/apk-identity.sh baseline.apk candidate.apk` compares the signer
  certificate SHA-256 digest, the package name and the versionCode (candidate must
  be greater). It reads only public certificate data and installs nothing. Not run
  here, for the same reason.
* Still required before calling an APK an update: a seeded in-place update test on a
  device with the baseline installed (a phone with data in the app, then update,
  then check records survive). Not done; no device.

Renderer check for PDF and EPUB (verified, not installed):

* `pdfjs-dist` 6.5.438 on npm, licence Apache-2.0, which is compatible with
  GPL-3.0-only. It needs a worker file and canvas for rendering. Neither can be
  checked in jsdom, so it stays out until it can be tested in a real browser.
* `epubjs` 0.3.93, licence BSD-2-Clause. Same situation: not installed.
* Both labels stay "unsupported" in the Library.

Not done this round:

* Palette and appearance behaviour were not reworked. No new tests were written for them.
* Swipe-to-act on habit cards was not added. Streak does not use swipe on its cards, so it is
  not in the reference.
* Watch and native voice: no tool, device or permission here. The capability
  detection from the previous round stays as it is.
* Offline on-device AI: not present, not built, not claimed.
* A real browser check (Chromium) of gestures, the graph and motion. Jsdom only.

## Round 9: Play Store readiness (offline, free, no accounts)

* Version candidate: 1.2.1, versionCode 6. Published baseline: 1.2.0, versionCode 5, signer `2edd49c1cddd98c1143896adfefa0b476222c21beb98636e12d4dc6a5028235b` (README at `9cb28f2`).
* `src/lib/privacyFacts.ts` is the single source for Health Connect types (11), phone permissions and offline facts. Used by the in-app privacy notice (`src/features/PrivacyNotice.tsx`, Settings → Data & privacy), the Wearables card and the store drafts.
* `PrivacyActivity.java` lists all 11 types. A test prevents the old incomplete wording from returning.
* `scripts/apk-identity.sh` fails closed: it checks the published signer, package and versionCode (must be above 5). Tested only for the failure path, because no signed APK exists in this sandbox.
* `scripts/android-bundle.sh` builds and signs an AAB with an existing upload key, and it refuses to run without a recorded upload identity. It was not run: no JDK, bundletool or SDK is available in this sandbox. Failure path tested.
* `docs/store/` holds drafts only: signing, listing, data safety, health apps, content rating, privacy policy, test plan, licence, assets. Nothing is registered, uploaded or published. No screenshots exist.
* Checks: `npm test` 218/218, `tsc` clean, `npm run build` (includes notices) passes, `npm run test:flow` 6/6 (jsdom, not visual QA).
* Not done: AAB built, device tests, seeded upgrade test, Play App Signing decision, palette UI, PDF/EPUB.

## Round 10: usage accuracy, opens, labels

Done, with tests:
* `src/lib/usageLedger.ts` is the reference rules for usage. `ForegroundLedger.java` is a port of it (runtime path on Android). Device time is the wall-clock union of visible time. App time is per app, so overlap is kept. Repeated transitions are deduped, and switching activities within one app is not a new open. Screen-off, locked, out-of-window and reboot time is never counted. An unknown starting state marks the first day `partial`.
* Bug fixed in the Java path: app minutes were forced to add up to the device total, which removed legitimate overlap. Each app is now rounded on its own, and the hourly bars keep the device total.
* Opens: estimated from real app transitions. `limits.ts` has an `opens` threshold. An opens-only limit is minutes 0 with opens above 0. A zero-minute limit without opens keeps its meaning as a day away. Unknown opens never fire.
* Labels: `productive`, `neutral` or `distracted` per app, stored in `data.appLabels`, validated, and editable on the Screen tab. Labelled minutes are shown with an overlap caveat.
* `block` is still never reported as supported (MainActivity returns block:false), so it stays a warning.

Tests: `tests/usageLedger.test.ts` (16), `tests/usageLimits.test.ts` (8). `android/test/app/daybloom/LedgerTest.java` was rewritten (10 scenarios) and is NOT executed: no JDK compiler exists in this sandbox.

Not done in this round: time-of-day study allowlists (beyond existing limit windows), progressive pause and challenge, replacement task, streak grace, emergency access and owner override, focus score, cross-domain insights, and true chart redesign (text summaries only).

## Round 11: focus guard, hourly per-app data, focus score

Implemented with tests:
* `src/lib/focusRules.ts`: guarded by default. A break is asked for, waits 20 seconds, then needs a correct quiz answer. Breaks are 5 to 60 minutes, with at most 4 per local day. Each break takes at most 2 extensions of 5 or 10 minutes. Expiry, reload, a clock moved backwards, and stale asks all return to guarded. An emergency or essential override lasts 10 minutes, is logged by time only, and does not count as a break. Loosening a limit, or removing one, waits 10 minutes to 12 hours and can be undone. Tightening applies at once. Tests: `tests/focusRules.test.ts` (17) and the end-to-end flows in `tests/focusFlows.test.ts` (9).
* Hourly per-app data: `usageLedger.ts` now produces `appHourlyMs`, and `ForegroundLedger.java` has an `appHours` port. ActivityReader emits an hourly array for the 40 largest apps per day. `limits.ts` has `hourMinutes`. The hour check fires only when every matched app reports hours. Otherwise it stays unknown. Java host test NOT executed.
* `src/lib/focusScore.ts`: score = 100 × focused ÷ (focused + distracted), from logged sessions and user-labelled apps. Unknown when anything is missing. Correlation is Pearson r, needs 7 or more paired days, and reports association only. Tests: `tests/focusScore.test.ts` (6).
* UI: `src/features/FocusGuard.tsx` (guard card, hour strip, score card). The limit sheet has an hour field, a delay choice for loosening, and a queued removal. Screen shows the score card and hour strips. Every external-limit surface says the limits are reminders that cannot block other apps.
* Records: `focus` state validated (`validFocus`), `hourly` validated, `hourMinutes` validated.

Checks: `npm test` 275/275, tsc clean, build, notices, flow 6/6.

Not done: study-time allowlist enforcement, progressive pause reflections, wind-down and water shortcut, earned breaks, minimalist mode, study proof, streak grace changes, and cross-domain insights beyond sleep. The FocusGuard React controls are compiled but not exercised in a browser or jsdom test.

## Round 12: ledger cursor fix, replacement cards, essential limits, export

Done, with tests:
* Java ledger cursor fixed in `ForegroundLedger.java`: `finish(end)` now moves `last` to `end`, so a later event at the same timestamp no longer counts the final span again. `LedgerTest` gained an incremental-cursor scenario (repeated finish, backwards event). No expected value was changed. `LedgerTest` is now labelled 11 scenarios.
* `src/lib/usageLedger.ts` is now an incremental ledger (`createLedger`: `event`, `finish`, `days`). `replayUsage` is a wrapper. Tests: repeated finish, backwards timestamps, hourly parity, and the same 13-minute shape as `unprotectedBootTest`, with all split points equal to one-shot replay. `tests/usageLedger.test.ts` is 22.
* Replacement cards (`src/lib/friction.ts`, `ReplacementCards` in `FocusGuard.tsx`): most important open task (real task list, mark done), water step (250 ml, capped), offline parking lot (plain text, links never opened, reviewed and remove), wind-down card (after 21:00, or after 18:00 when the check-in energy is 1 or 2), optional break-reason tag, and a weekly tag summary that says "not enough" below 5 tags and never claims cause. `tests/friction.test.ts` is 6.
* Essential utility limits: `AppLimit.essential`. An essential limit is never paused or blocked, and at most it reminds. Marking essential counts as a weakening, so it waits like other loosening (`classifyChange`). `AppLimitJob.java` keeps the flag and drops block and nudge for essential apps (Java, not compiled).
* Minimal view: `data.minimalView` hides the replacement cards on Limits and changes nothing else.
* Package-name continuity: limits match by package when both sides have one. Tested as a model property only. Not tested on a reinstalled device.
* Export (browser build only): `src/lib/exportData.ts` and `ExportPanel.tsx` in Settings. CSV (one file per kind) or JSON. Formula-leading cells are neutralised. Private check-ins and habit photos are excluded and listed. Android cannot save these files yet. `tests/additions.test.ts` is 6.
* 24-hour timeline: `src/lib/timeline.ts`. Unknown hours are null, never zero. Overlap is flagged when app minutes in an hour exceed 60. Tested, but NOT yet rendered on Screen.
* Privacy page: new "App limits and focus" section (no overlay, accessibility, or notification interception; limits are reminders unless the phone reports support; essential apps are never paused). Export paragraph added.
* Flow: `tests/flow/focus.flow.mjs` (wait, quiz, wrong answer, break, reload, extension, override, expiry, delayed loosening with undo, persistence, tightening) and `tests/flow/replacement.flow.mjs`.

Checks run: `npm test` 292/292. `npm run typecheck` clean. `npm run build` passes. `node scripts/notices.mjs` passes. `npm run test:flow` 8/8 files. Java: `javalang` parse only for the three changed Java files. No JDK compiler in this sandbox, so Java was not compiled or executed.

Not done or unverified:
* Java compile and run of `LedgerTest`, `HealthWindowTest`, and `AppLimitJob` (owner's cloud javac run is the evidence for the ledger; the new cursor test and AppLimitJob change are not yet run).
* No Android compile, AAB, signer, or device result.
* The 24-hour timeline is not rendered in the UI yet.
* Progressive non-punitive cues beyond the replacement cards, and Android export, are not done.
* Track A wording (`docs/store/LISTING.md` line 19, `docs/store/TEST_PLAN.md` lines 15–16 "Erase everything") is still open.

## Round 13: fresh-test APK via free GitHub Actions

Owner approved 00:12 IST. Fresh-test only: a separate key, output name `Daybloom-1.2.1-fresh-test`, never an upgrade. Install only on a clean test device or profile.

* Workflow `.github/workflows/fresh-test-apk.yml`: push trigger on `arena/c22770c3-daybloom` only, `contents: read`, ubuntu-24.04, no secrets, no key files uploaded, 1-day artifact containing only the APK, SHA256SUMS, SOURCE.txt, verification.log and WARNING.txt.
* Verification `scripts/verify-fresh-test.sh`: apksigner, zipalign, aapt2 badging, baseline-signer rejection, SHA256SUMS and SOURCE.txt. Publishes the APK hash, size, signer and source SHA as a `fresh-test APK evidence` notice.
* Java fixes for the CI javac on platform 36: `HealthReader.java` (Health Connect API names, checked `JSONException`), `MainActivity.java` (`JSONException` catch).
* Run history on this branch (all push events): 53182631463 (`0d6a32c`) failed at build; 53182849124, 53183029166, 53183128528, 53183268657, 53183547865, 53183763966, 53183900872, 53184061707 failed at verify, with the javac errors fixed in between; 53184216058 (`1b130cd`) success; 53184373406 (`7e35689`) success; **53184631219 (`ae511e0`) success, all steps green.**
* The build step was reporting success while javac failed under run 53183268657, because the `tee` pipe hid the exit status. `ae511e0` sets `pipefail` on both piped steps.
* Artifact of run 53184631219: `Daybloom-1.2.1-fresh-test`, 1,578,387 bytes, expires 2027-01-02T19:02:01Z. APK SHA-256 `6145e4088e3dccb5eac72ba9cba02690afe7d196d961faff3967c9a2eb8a67f1`, 1,621,127 bytes, package `app.daybloom`, versionCode 6, versionName 1.2.1, fresh-test signer `35163abbd0eed35ca3485f3b380854ed554841ff3b77499407df8d49c5176ba9`. Values are from the CI notice. The artifact zip was not downloaded, so they are not independently checked here.

Not verified: no device install, no upgrade path, no Play or AAB, and no runtime check of the APK. The Java ledger test has not been run here, since there is no JDK compiler in this sandbox. Track A and Track B gates remain open as listed in round 12.
