# Source audit

Which upstream project was read, at which revision, what was taken from it and
under which licence. The corresponding licence texts are committed next to this
file in `docs/upstream/`.

## Summary

| Project | Licence | Pinned revision | What Daybloom took |
| --- | --- | --- | --- |
| [InlitX/streak](https://github.com/InlitX/streak) | GPL-3.0-only + `ADDITIONAL_TERMS.md` §2 attribution | `d56a97926efde7ed0a31ecfc23ac9450d876420d` | Habit schedule model, statistics, reminder + snooze behaviour |
| [Tiqotiqo/Tiqo](https://github.com/Tiqotiqo/Tiqo) | GPL-3.0-only | `96a1ae6e809db7dbd0b9b5fca7c351b754de153d` | Task engine behaviour, quick-add parsing, notes/flashcards behaviour |
| [curbox-app/curbox-android](https://github.com/curbox-app/curbox-android) | GPL-3.0-only | `aadf3ee09e21a8716911ea3a990ff371987ed58d` | Digital-wellbeing behaviour studied; no code copied |
| [InlitX/GymMane](https://github.com/InlitX/GymMane) | GPL-3.0-only + `ADDITIONAL_TERMS.md` §7(b) attribution | `49eb6b755437059d57a3552016897bec30600644` | Nutrition/portion/macro concepts; no gym code |

Revisions were re-checked against the GitHub API on 2027-01-01 and are still
the head of each default branch.

## Licensing position

* All four upstream projects are **GPL-3.0-only**. Daybloom is now also
  **GPL-3.0-only**: `LICENSE` holds the verbatim GPLv3 text and `package.json`
  declares `"license": "GPL-3.0-only"`. There is no licence conflict.
* GPLv3 §5 requires that a work based on a GPLv3 program carries prominent
  notices that it has been modified. Daybloom is a modified work in spirit for
  the four projects above and states this in `README.md`, in the in-app
  **Legal notices & credits** sheet (`LegalSheet` in `src/features/Settings.tsx`)
  and in the bundled `dist/notices.txt`.
* **Streak** carries an extra attribution term under §7(b): a work that
  contains Streak or is based on it must display **"Based on Streak by InlitX"**
  wherever it shows its Appropriate Legal Notices. Daybloom's habit model and
  statistics follow Streak's behaviour, so the in-app legal sheet and
  `dist/notices.txt` both print that exact sentence. Streak's
  `ADDITIONAL_TERMS.md` §4 also requires every source copy to retain the
  copyright notices and a copy of that document, so
  `docs/upstream/streak-ADDITIONAL_TERMS.md` and
  `docs/upstream/streak-LICENSE.txt` are committed.
* **GymMane**'s §7(b) term requires **"Based on GymMane by InlitX"** in the
  Appropriate Legal Notices, which for an interactive app means an About or
  legal screen. The string is on the in-app legal sheet, in `README.md` and in
  `dist/notices.txt`. Its additional terms and licence are committed in
  `docs/upstream/gymmane-ADDITIONAL_TERMS.md` and
  `docs/upstream/gymmane-LICENSE.txt`.
* **Tiqo** and **curbox-android** have no additional terms. Their licence texts
  are committed in `docs/upstream/` for completeness. Neither is a base of this
  work, and the in-app sheet says so.
* Because Daybloom is GPL-3.0-only, the corresponding source of any distributed
  APK must be available. The repository on this branch is that source; see
  `HANDOFF.md` for how a build is produced.
* No upstream file was copied verbatim. Every behaviour listed below was
  re-implemented in TypeScript by reading the upstream source and docs. No
  Flutter/Dart, Kotlin or (non-gym) Dart asset was imported. This is a
  deliberate choice: it keeps the existing Daybloom identity, avoids a mixed
  runtime, and keeps the licence position simple.

## What was actually read in each project

Clones were shallow (`--depth 1`) at the revisions above.

### Streak

Read: `lib/` habit and statistics code, `lib/services/` reminder scheduling,
`lib/pages/` habits/settings screens, `README.md`, `ADDITIONAL_TERMS.md`.

Ported (behaviour only, into `src/lib/growth.ts`):

* the four schedule shapes — every day, chosen weekdays, every N days, every N
  weeks/months — and the `schedule` record on `Habit`;
* rest days (`entries[day].rest`), pause/resume (`paused()`), archive;
* goal anchors and history (`goalHistory`, `goalOn`, `setGoal`);
* `habitStats()`: current streak, best streak, completion rate over a window;
* reminder time + snooze choices as data (`Habit.reminder`), expanded to the
  next seven days for Android one-shot alarms.

Round 5 added the habit behaviour from the same checkout, rewritten in
`src/lib/streak.ts` and surfaced in `src/features/HabitStats.tsx`:

* `CompletionOps`-style `toggleToday`, `setStep` (checklist steps stored as a
  fraction of the steps needed) and `addProgress` for quantitative habits;
* `strength()` (90-day window, 12-day half-life, partial quantitative credit,
  skips off/pause/unscheduled days) and `consistency()`;
* `quantBuckets()` for week/month/year with future columns kept, `quantTotals()`,
  `yearHeat()` (52-week grid), `avoidMonth()`, `weekTallies()`, `quantProgress()`.

Not taken: Streak's Flutter widgets, its theme, its onboarding, its Room
schema, cover images, daily-cost totals and cloud sync.

### Tiqo

Read: `README.md`, `ROADMAP.md`, task/quick-add parsing, task statuses and
dependencies, the Eisenhower view, notes vault and flashcard code, the study
and timetable screens.

Ported (source-level for the modules named below; behaviour-level for the rest):

* `quickParse()` — inline times ("at 10:00"), dates ("on 2027-01-02",
  "tomorrow", "friday"), priorities, `#tags`, `!` flags;
* task statuses todo/doing/waiting/done, subtasks with their own check state
  and derived progress, blockers, Eisenhower quadrants, smart lists, templates;
* note folders, `[[wiki links]]` with backlinks, headings extraction;
* gap-fill flashcards generated from a note and an update rule for review
  grades (0–3) in `reviewCard`, `dueCards`.

Round 5 added these as source-level ports from the same checkout (each file header cites `Tiqotiqo/Tiqo @ 96a1ae6`, GPL-3.0-only):

* `src/lib/ics.ts` — a rewrite of `lib/logic/ics.dart`: line unfolding,
  VEVENT sub-block skipping, `parseIcsDate`, DURATION fallback, RRULE map,
  RECURRENCE-ID moves, `expandIcs` (DAILY/WEEKLY/MONTHLY/YEARLY with INTERVAL,
  COUNT, UNTIL, BYDAY, BYMONTHDAY, EXDATE, iteration guard) and `exportIcs`;
* `src/lib/icsImport.ts` — preview, window and duplicate-aware import planner;
* `src/lib/noteHtml.ts` — a rewrite of `note_html.dart`/`note_table.dart`/
  `note_gaps.dart`/`note_refs.dart` producing structured blocks instead of an
  HTML string, rendered by `src/features/NoteRender.tsx` with no `innerHTML`;
* saved Plan view/filter, section grouping and `reorderTask` (stored `rank`).

Not taken: Tiqo's canvas, graph view, EPUB/PDF reader, Obsidian/Notion import,
sync service, translations, note inks/columns, books and the `tiqo-kind:`
reference syntax. These are listed as **missing** in `docs/FEATURE_PARITY.md`.

### curbox-android

Read: `README.md`, the app-blocking service and limit database schema, the
cooldown/mindful-unlock flow, the NFC and anti-uninstall modules, the API
layer.

Outcome: Daybloom **already** had a limit engine, a pause flow and usage
statistics from its own history. Those were kept and extended with the
recovery page (urge logging, coping plans). curbox's anti-uninstall and
device-admin modules were deliberately not ported: they conflict with the
brief's ban on hiding the app or abusing device administration, and with
Google Play policy. No Kotlin source was copied.

### GymMane

Read: `README.md`, `CREDITS.md`, `WEAR.md`, `ADDITIONAL_TERMS.md`, the food
library, portion and macro code, the measures model.

Ported (concepts only, into `src/lib/nutrition.ts` and `src/features/Food.tsx`):

* a meal model of named meals per day with per-item portions;
* portion units with gram multipliers and a "natural portion" preference;
* per-meal and per-day macro aggregation with honest partial totals
  (a dash for an unknown nutrient, not a zero).

The nutrient values themselves come from the public-domain USDA FoodData
Central SR Legacy release that Daybloom already bundled — not from GymMane.

Not taken: any gym, workout programme, exercise library, body-measurement or
progress-photo code. Those are outside the brief ("non-gym only").

## Third-party data sources

| Source | Licence | Use |
| --- | --- | --- |
| USDA FoodData Central, SR Legacy (April 2018) | Public domain (CC0) | 7,448 foods and nutrient values in `src/data/` |
| Health Canada Dietary Reference Intakes | Government of Canada open content | Adult energy and reference intakes used in the optional "Estimate my daily needs" sheet |
| CDC sleep guidance | Public domain (US Government) | The 7–9 hour adult reference in `sleepGuidance` |

## What is *not* verified

* The Android Java in this branch (`HealthReader.java`, `HealthWindow.java`,
  `MainActivity.java`, `ReminderReceiver.java`) has **never been compiled** in
  this environment and never run on a device. The Health Connect permission
  strings and record/aggregation constants were checked against the published
  Android documentation, but a compiler has not confirmed the imports.
* No APK was produced or signed here. `HANDOFF.md` explains what that means
  for release.
* The Playwright e2e specs in `tests/*.spec.ts` were not run (no Chromium).
