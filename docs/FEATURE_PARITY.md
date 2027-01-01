# Feature parity and gap register

This file is the honest status of every capability that was looked at, against
four upstream projects and the requirements of the brief. Nothing here is
marked *tested* unless it was executed in this environment.

## Status vocabulary

| Status | Meaning |
| --- | --- |
| **tested** | Ran in this sandbox against real code and passed (unit tests or a jsdom render of the built app). |
| **implemented** | Code exists, type-checks and is wired into the UI, but no browser or device ran it here. |
| **platform-limited** | Code exists but an Android API, permission or vendor app decides whether it can work. |
| **in-progress** | Partly wired; the listed part is missing. |
| **missing** | Not attempted. |
| **N/A** | Deliberately excluded (gym-only, unsafe, or against the brief). |

## Verification actually performed in this environment

| Check | How | Result |
| --- | --- | --- |
| Type check | `npx tsc --noEmit` | clean |
| Unit tests | `npm test` (node `--experimental-strip-types --test`) | **70 pass / 0 fail** (assistant 9, life 13, domain 11, food 5, growth 4, money 4, repetition 3, expanded 5, plus the rest) |
| Production build | `npm run build` | succeeds; `dist/notices.txt`, `dist/sw.js` regenerated |
| Render all 19 pages | jsdom + a vite `--ssr` build of `<App/>` | every page rendered, 15k–42k characters of DOM each |
| Content probes | string assertions on rendered HTML | plan, sleep, knowledge, recovery, skin, life, focus, bloom contain their expected copy |
| Real client interaction | vite lib IIFE build in jsdom driving the Bloom capture bar | typed "2 rotis and dal", saw review panel + 2 clarifying questions, **Save** wrote 3 records, **Undo** restored, localStorage journal at **version 2** |
| Android Java | — | **never compiled** (`javac`, `adb`, `ANDROID_HOME` absent) |
| APK / device | — | **not built, not installed, not run** |
| Playwright e2e | `tests/*.spec.ts` | **not run**: no Chromium in this sandbox (`npx playwright install chromium` exits 1) |

Consequence: every row below that depends on Android is at best
*implemented*, never *tested*.

## Assistant (single voice/text front door)

| Requirement | Upstream reference | Status | Where |
| --- | --- | --- | --- |
| Single capture bar on every page (text + optional dictation) | Tiqo command palette, Streak quick add | implemented | `src/features/BloomCapture.tsx`, mounted in `App.tsx` |
| Full transcript retained, versioned | — | implemented (unit-tested in `tests/assistant.test.ts`) | `life.ts` `Transcript`, `lifeVersion = 2` |
| Structured extraction (`ParsedPlan`) | Tiqo natural-language tasks | tested (unit) | `src/lib/assistantBrain.ts` `parsePlan` |
| Deterministic arithmetic, dates, units | — | tested (unit) | `normalizeNumbers`, `resolvePlan`, `nutrition.ts` |
| Review before saving, per-item | Tiqo/Streak drafts | implemented + exercised in jsdom | `BloomCapture.tsx` review panel |
| Undo of a saved batch | — | exercised in jsdom (`Undo` restored 3 records) | `undoReceipts` in `assistantBrain.ts` |
| No duplicate records when applied twice | — | tested (unit): content-derived `stableId` receipts | `assistantBrain.ts` |
| Clarifying questions only when crucial | — | exercised in jsdom: "2 rotis and dal" asked how much roti and how much dal | `BloomCapture.tsx` |
| No invented meals/expenses/times/facts | — | unit-tested: unknown food is skipped, never guessed | `resolvePlan` `skipped` |
| Voice input | Tiqo local STT | **missing** | needs an on-device speech engine; nothing ships offline here |
| Optional local LLM with consent/checksum/RAM check | Tiqo local AI | **missing** | not shipped; the rules engine is the default and needs no model |
| No cloud chat, no API key, no silent download | — | implemented (no `fetch` in `src/lib`) | `assistant.ts`, `assistantBrain.ts` |

## Records and migration

| Item | Status | Where |
| --- | --- | --- |
| `Data.version = 2`, `Data.life` optional, v1 data still parses | tested (`tests/domain.test.ts`, `tests/life.test.ts`) | `src/lib/model.ts`, `src/lib/records.ts` |
| Every new record type has a validator before it is stored | tested | `validNote`, `validCard`, `validSubject`, `validTopic`, `validExam`, `validSlot`, `validStudy`, `validStages`, `validSleep`, `validSkin`, `validRecovery`, `validWearables`, `validBlock`, `validLife`, `validMetric`, `validMetricValue`, `validReceipt`, `validParsed`, `validTranscript`, `validSettings`, `validLifeData` |
| Unknown fields in a v1 backup are preserved | implemented | `records.ts` parse path |
| Sample space and personal space stay separate | tested | `records.ts`, `context.tsx` |

## Habits (from Streak)

| Upstream behaviour | Status | Where |
| --- | --- | --- |
| Flexible schedule: every N days / weeks / months | implemented (type-checked) | `Habit.schedule`, `isScheduled` in `growth.ts`, controls in `HabitSheet` |
| Rest days, pause/resume, archive | implemented | `mark`, `togglePause`, `archived` |
| Goal value + history per habit | implemented | `HabitGoalControl`, `goalOn`/`setGoal` |
| Streak + completion statistics | tested (unit) | `habitStats`, `tests/growth.test.ts` |
| Habit reminder with snooze (5/10/15 min) | platform-limited | `device.ts` `habitReminderOccurrences`, `ReminderReceiver.java` (uncompiled) |
| Year heatmap, 4-week view | implemented | `HabitsPage` |

## Tasks (from Tiqo)

| Upstream behaviour | Status | Where |
| --- | --- | --- |
| Quick-add token parsing ("Study at 10:00 on 2027-01-02") | tested (unit + jsdom) | `quickParse` in `taskEngine.ts` |
| Statuses todo/doing/waiting/done | implemented | `taskStatuses`, `effectiveStatus` |
| Subtasks with own progress | implemented | `toggleSubtask`, `progressOf` |
| Dependencies / blockers | implemented | `blockers`, `hasBlocker` |
| Eisenhower matrix | implemented (unit-tested `quadrantOf`) | `quadrantOf`, Matrix view in `Planning.tsx` |
| Kanban board, list, timeline views | implemented | `Planning.tsx` |
| Templates | implemented (unit `applyTemplate`) | `templates` in `taskEngine.ts` |
| Smart lists | implemented | `smartLists` |
| Repeating series with editable individual dates | tested | `expandSeries`, `repetition.ts` |
| Task detail with time, energy, notes | implemented | `Tasks.tsx` |

## Knowledge, study and notes (from Tiqo)

| Upstream behaviour | Status | Where |
| --- | --- | --- |
| Markdown notes with folders | implemented | `noteFolders`, `Knowledge.tsx` |
| `[[wiki links]]` and backlinks | implemented (unit `backlinks`) | `noteLinks`, `backlinks` |
| Gap-fill flashcards generated from a note | implemented (unit) | `cardsFromBody` |
| Spaced repetition scheduling | tested (unit) | `reviewCard`, `dueCards`, `repetition.ts` |
| Subjects, topics, exams, timetable | implemented | `Study.tsx`, `freshStudy` |
| Grades and study sessions | implemented | `StudyState` |
| Note graph / canvas | **missing** | Tiqo's canvas and graph are not ported |
| EPUB / PDF reader | **missing** | would need a bundled reader |
| Obsidian / Notion import | **missing** | |
| Lecture player | **missing** | Tiqo lists it as not done upstream either |

## Nutrition (from GymMane, non-gym parts only)

| Upstream behaviour | Status | Where |
| --- | --- | --- |
| USDA FoodData Central SR Legacy search offline (7,448 foods) | tested (unit) | `src/lib/food.ts`, `tests/food.test.ts` |
| Portion/unit parsing ("2 rotis", "1 katori", grams) | tested (unit) | `nutrition.ts` `parseFoodItems`, `gramMultiplier` |
| Indian dish aliases | tested | `indianAliases`, `resolveAlias` |
| Meal model (breakfast/lunch/snack/dinner), per-day diary | implemented | `Food.tsx` |
| Macros and micronutrients, partial totals | tested | `food.test.ts` |
| Energy needs estimate, optional, no target for under-19 | implemented | `NutritionProfileSheet` |
| Recipes from logged ingredients | implemented | `RecipeSheet` |
| Meal plan suggestions | implemented | `suggestMeals`, `planWeek` |
| Gym programmes, workout generators, body-art | **N/A** | excluded by the brief; no GymMane gym code was used |
| Weight-loss/calorie-restriction coaching | **N/A** | excluded: unsafe framing |

## Sleep, energy and schedule

| Requirement | Status | Where |
| --- | --- | --- |
| Sleep log with stages (as reported by a device) | implemented | `SleepRecord`, `sleepMinutes`, `nightOf` |
| Night window: 18:00 the day before to noon | implemented | `HealthWindow.java`, `maintenance.ts` |
| Regularity and duration insights | tested (unit) | `sleepInsights`, `tests/life.test.ts` |
| Suggested bedtime from wake time | tested | `suggestedBedtime` |
| 7–9 hour reference with its source | implemented (copy) | `sleepGuidance` |
| Day plan with sleep/focus/meal blocks | implemented | `TimeBlock`, `Planning.tsx` |
| Device sleep time drives "energy" scheduling | implemented | `Health` sleep feeds the Today planner |
| Clinical sleep diagnosis | **N/A** | never claimed anywhere in the copy |

## Recovery (digital wellbeing, from curbox)

| Upstream behaviour | Status | Where |
| --- | --- | --- |
| App limits (already in Daybloom) kept and extended | implemented | `limits.ts`, `Limits.tsx` |
| Urge wave logging with intensity over time | tested (unit `urgeWaves`) | `Recovery.tsx`, `maintenance.ts` |
| Coping plans and strategies | implemented | `CopingPlan`, `urgeStrategies` |
| Private-by-design view | implemented | `Recovery.tsx` privacy card |
| Anti-uninstall / device-admin / accessibility trickery | **N/A** | excluded by the brief and by policy |
| NFC tag flow | **N/A** | not ported; needs hardware |
| Screen-time enforcement against other apps | platform-limited | Daybloom can only notify and pause itself; Android decides the rest |
| Any diagnosis claim | **N/A** | copy is educational only, `recoveryEducation` |

## Skincare

| Requirement | Status | Where |
| --- | --- | --- |
| Skin type, concerns, product inventory | implemented | `Skin.tsx`, `SkinState` |
| Morning/evening routine check-off | implemented | `SkinRoutine` |
| 14-day trend | tested (unit `skinTimeline`) | `maintenance.ts` |
| Education cards, gentle and non-diagnostic | implemented | `skincareGuide` |
| Severe/painful/scarring → see a dermatologist | implemented (copy) | `Skin.tsx` |
| Any diagnosis from a photo | **N/A** | no image analysis exists |

## Wearables and health data

| Requirement | Status | Where |
| --- | --- | --- |
| HONOR Watch via HONOR Health → Health Connect | platform-limited | `Wearables.tsx`, `HealthReader.java` (uncompiled, untested on device) |
| Redmi Watch / Mi Fitness via Health Connect | platform-limited | same |
| Health Connect metric reads: steps, sleep, hydration, heart rate, resting HR, HRV, SpO₂, active/total calories, distance, exercise | platform-limited | `HealthReader.Metric`; permission strings verified against Android docs, the Java is uncompiled |
| Only granted permissions are read; missing metrics are absent, never zero | implemented | per-metric `allowed()` checks; `HealthImport` "No readings found" rather than zeros |
| CSV/JSON export import with source + day kept | tested (unit `csvToWearableRecords`) | `healthCsv.ts` |
| Paired Bluetooth, credential interception, watch unpairing | **N/A** | never attempted |
| Watch estimates presented as clinical facts | **N/A** | labels say "vendor estimate"; `stress` is named as such |
| 30-day history window | platform-limited | `HealthWindow` refuses older dates; Health Connect blocks >30 days without extra permission |

## Focus Mode

| Requirement | Status | Where |
| --- | --- | --- |
| Session timer with pause/resume, task link | implemented | `Focus.tsx`, `FocusPage` |
| Locked focus view that dims the app | implemented | `FocusPage` overlay |
| Safe recovery: back gesture always works, emergency dialling untouched | implemented | documented in `HANDOFF.md`; the overlay is a web overlay, not a device lock |
| Never hides the app, never uses accessibility/device-admin to block other apps | **N/A** | explicitly not done |
| Promising total phone lockdown | **N/A** | copy states the boundary |

## 2027 life plan

| Requirement | Status | Where |
| --- | --- | --- |
| Year areas, quarterly milestones, check-ins | implemented | `Plan2027.tsx`, `LifeState` |
| Habit streak roll-up, month and quarter views | implemented | `Plan2027Page` |
| Calendar of tasks and notes | implemented | `Calendar.tsx` |
| Optional local metrics with manual or assistant source | implemented | `MetricDef`, `MetricValue` |
| Life settings: accent, text size, reduced motion, module visibility | implemented (type-checked) | `Settings.tsx` "Look & modules", `App.tsx` effect |

## Privacy, data and platform

| Requirement | Status | Notes |
| --- | --- | --- |
| Offline-first, no account, no analytics, no paid API | implemented | the APK has **no INTERNET permission**; `src/lib` makes no network call |
| Private log encryption (PBKDF2-SHA-256 + AES-256-GCM) | implemented | pre-existing `private.ts`, untouched |
| Backups: readable JSON, preview + confirm before replace | implemented | `Settings.tsx` |
| Legal notices in-app | implemented | `LegalSheet` in `Settings.tsx` |
| GPL-3.0-only licence file and `package.json` field | done | `LICENSE`, `package.json` |
| Low-RAM (2–3 GB) behaviour | implemented | no images above 460 px, no animation library, lists are plain DOM |
| Separate release signing key handling | documented | keys stay outside the repo, see `HANDOFF.md` |

## Canvas boards, recurring tasks and habit import (round 3)

| Requirement | Status | Notes |
| --- | --- | --- |
| Note canvas with pan and zoom | implemented | `src/features/Canvas.tsx`, opened from **Knowledge → Canvas**; pan by dragging the stage, zoom 40–200 % by buttons or Ctrl/⌘ + wheel, view stored per board |
| Movable cards that persist | implemented | pointer-drag with bounds, editable title, tint from the note cover, positions/zoom/pan saved to `life.boards` |
| Linked cards | implemented | each card has a link control; links render as SVG lines and are dropped when either card is deleted |
| Board limits | implemented | `validBoard` in `src/lib/life.ts`: ≤ 60 boards, ≤ 400 cards, ≤ 800 links, no self-links, `x/y` ±20 000, `w` 80–800, `h` 40–600, zoom 0.3–2.5 |
| Older journals keep loading | implemented | a journal with no `boards` is accepted and upgraded to an empty list (`upgradeData`) |
| Recurring tasks visible in the calendar | implemented | **Calendar** now lists the next five dates of each series from the selected day; series creation itself was already in `Tasks.tsx` / `src/lib/repetition.ts` |
| Habit import | implemented | **Habits → Import habits from a file** reads CSV or JSON, previews before saving, carries schedule/reminder/snooze, skips unusable rows, never rewrites existing check-ins |
| In-browser verification | partially verified | a jsdom run of the production bundle exercised create board → add cards → rename → drag → link → zoom → delete, and import preview → confirm. Gesture feel on a real touch screen is **not** verified |
| Android build / device | **not verified** | no JDK, Android SDK or device in this environment; `HealthReader.java` API signatures were re-checked against the published Health Connect reference (`AggregateRecordsResponse.get(AggregationType)`, `HealthConnectManager.aggregate(request, executor, OutcomeReceiver)`) but the file is **uncompiled** |

## Safe limit rules, meal planning and honest wearable totals (round 4)

| Requirement | Status | Notes |
| --- | --- | --- |
| User-selected app-limit schedule (days + time windows) | implemented | `AppLimit.days`/`windows`, `limitActiveAt()` in `src/lib/limits.ts`, edited in the limit sheet and honoured by `AppLimitJob.scheduled()` |
| Rule strength: remind / pause screen / block | implemented | `limitRules` + `ruleFor()` + `limitDecision()`; the effective rule is reported, never stronger than the phone can apply |
| Honest "supported vs warning-only" enforcement | implemented | `device.limitSupport()` (Android bridge) reports what this build can enforce; the UI and Android both say when a block is only a warning. This build reports `block:false, nudge:false`, so limits are reminders on device today |
| Persistent expiry and cooldown | implemented | `releasedUntil` (own expiry stamp, ends by itself, dropped if the rule changes) and `cooldownMinutes` held for a window after the limit is passed |
| Owner override / emergency access | implemented | **Release for 10 minutes** in the limit sheet plus "end the release now"; nothing resists uninstall or permission changes — there is no anti-uninstall or security-bypass code |
| Reboot / permission / deny tests | partially verified | unit tests cover schedule, release expiry, cooldown and schema; `AppLimitJob` re-arms after an app update through `BootReceiver` (no BOOT_COMPLETED, no new permission) and re-arms when Daybloom is opened. **Not compiled or run on a device** — no JDK/SDK here, so denial paths and reboot behaviour are unverified |
| Recipe with cooked yield and portions | implemented | `src/features/MealPlanning.tsx` + `src/lib/mealPlan.ts`; `cookedYield()`/`portionGrams()`/`recipeNutrients()`; cooked weight optional (blank = raw), stated on screen |
| Meal planning per slot | implemented | Plan a recipe into a meal for a day, then "Log it" writes a real diary entry (verified in jsdom) |
| Grocery list | implemented | `groceryList()` sums each planned recipe's ingredients for the shown week |
| Water goal | implemented | Plan water against `goals.water`; "Move to health log" writes it into the day's health record without double counting |
| Favourite foods | implemented | Starred in the food sheet, stored by food code in `diet.favorites`, shown in a Favourites card for one-tap logging (verified in jsdom) |
| Undo cannot overwrite later edits | implemented | receipts now carry `after`; `undoReceipts()` restores a `health`/habit value only when the stored value still equals what the receipt wrote |
| Wearable aggregation by source priority | implemented | `wearableDaily()` picks by priority, counts held-back sources, keeps source labels; heart rate/HRV/stress/SpO2 are never summed |
| Source labels, missing stages, unknown timestamps | implemented | each table value shows its source and how many readings were set aside; `untimed` flags a day total with no end time; no value is invented |
| HONOR Health export model/region specific | **unverified** | no HONOR Health export in this environment; Xiaomi Watch 6 Active documentation is not evidence for this watch, and no claim is made from it |
| Week / day / agenda calendar views | implemented | `src/features/Calendar.tsx` now has Month, Week, Day and Agenda views over the same `data.tasks`: a week grid, a day timeline splitting timed from untimed tasks, and a date-ordered agenda of what is still open |
| Android build / device | **not verified** | unchanged: no JDK, SDK or device |

## Streak and Tiqo source-level ports (round 5)

Source parity means the upstream file was read and rewritten for Daybloom's data
model, GPL-3.0-only, with the upstream attribution kept. Line counts are of the
ported Daybloom files, not copies.

| Upstream file (commit) | Daybloom path | What was ported | Verified |
| --- | --- | --- | --- |
| Streak `lib/features/habits/data/{completion.dart, completion_ops.dart}` (`InlitX/streak @ d56a979`) | `src/lib/streak.ts` (`toggleToday`, `setStep`, `addProgress`, `quantProgress`) | One-tap completion for build/avoid/quantitative habits, checklist step toggling storing a fraction of the needed steps, avoid slips kept separate from clean days, check-in time stamp (`at`) | 6 tests in `tests/life.test.ts`; jsdom: card tap writes `{value:1,at:"HH:MM"}`, avoid slip writes `value:0`, clear removes the value, ring tap raises a count to 3 of 20 |
| Streak `lib/features/statistics/widgets/{year_heatmap.dart, heatmap_path.dart, period_totals.dart}` | `src/lib/streak.ts` (`yearHeat`, `quantBuckets`, `quantTotals`, `oldestBack`) + `src/features/HabitStats.tsx` (`YearHeatmapCard`, `HabitStatsSheet`) | 52-week column heatmap with per-cell level/future/rest/slip state, week/month/year bar buckets with future columns kept for alignment, totals per period | tests for week (7 columns incl. `future`), month/year buckets, totals and heatmap boundaries; jsdom: 182 heat cells with exactly one `today`, Month tab renders 31 bars |
| Streak `lib/features/habits/widgets/{today_week_strip.dart, quantitative_progress.dart, check_progress.dart}` | `src/features/HabitStats.tsx` (`WeekStrip`), `src/features/Habits.tsx` (`quickAdvance`, progress ring) | Seven-day strip of per-day done/partial/due bars, progress ring with step-aware tap (small goals step by 1, large goals by an eighth) | jsdom: 7 strip days, ring label `Read pages: 0 of 20 pages` → `3 of 20 pages` after a tap |
| Streak `lib/features/habits/data/{avoid_month.dart, substep.dart}` + `strength`/`consistency` model | `src/lib/streak.ts` (`strength`, `consistency`, `avoidMonth`, `stepsOf/hasSteps/checkedSteps/stepsNeeded/stepsDone`) | 90-day weighted strength with a 12-day half-life that skips off/pause/unscheduled days and credits partial quantitative days, avoid-month clean/slip counts clamped to the habit start and today, checklist math | tests for strength weighting, checklist partial day (`value` = fraction), avoid month clean/slip vs start+today |
| Streak `lib/features/habits/pages/*` (habit card, list, filter, archive) | `src/features/Habits.tsx` | Pinned→active→paused ordering, category chips, archived section, per-habit accent colour, checklist editor (add/remove/rename, steps needed), quantify cap (`atMost`), focus shortcut | jsdom: checklist created in the sheet saves `steps` + `stepsNeeded`, inline steps persist, archived/category filters render |
| Tiqo `lib/logic/ics.dart` (`Tiqotiqo/Tiqo @ 96a1ae6`) | `src/lib/ics.ts` | RFC 5545 line unfolding, VEVENT sub-block skipping (VALARM), `parseIcsDate` with UTC→local, DURATION fallback, RRULE map, RECURRENCE-ID moves, expansion for DAILY/WEEKLY(BYDAY)/MONTHLY(BYMONTHDAY, positional BYDAY)/YEARLY with INTERVAL/COUNT/UNTIL, EXDATE filter, 200000-iteration guard, `exportIcs` | tests: parse/unfold/cancel, weekly BYDAY + EXDATE + COUNT, month-end skips, positional BYDAY (`nthWeekday`), moved instance replaces its slot |
| Tiqo calendar import flow | `src/lib/icsImport.ts` + `src/features/CalendarImport.tsx` | Preview of real tasks before writing, import window, duplicate detection by day/time/title plus stable ids so a second import adds nothing, event count read/skipped | jsdom: 3 weekly occurrences previewed and imported as real tasks (`duration` 90 from DTEND), second import shows "0 new … 3 already in your tasks" and the confirm button is disabled |
| Tiqo `lib/logic/{note_html.dart, note_table.dart, note_gaps.dart, note_refs.dart}` | `src/lib/noteHtml.ts` + `src/features/NoteRender.tsx` | Structured Markdown blocks (headings, lists, task lists, fences, `> [!kind]` callouts, GFM tables with alignment marks, `==mark==`, `{{gap}}`, `[[Note\|alias]]`, `![[embed]]`), rendered as React nodes with no `innerHTML`; `javascript:`/`data:` link targets dropped | tests: block types, aligned/padded table, inline span kinds, unsafe href rejection, missing-note links, outline, backlinks, unique titles; jsdom: preview renders heading, 2 marks, 1 gap, callout `tip`, table cells with left/right alignment, tasks, code |
| Tiqo saved views, sections and reorder | `src/features/Planning.tsx`, `src/lib/taskEngine.ts` (`reorderTask`, `taskRank`) | Plan view + filter persist in `localStorage`, list grouped by section, keyboard "Move up/down" with a stored `rank` (validated by `records.ts`), board drag and drop between columns with the buttons kept as the keyboard route | test: `reorderTask` moves inside a section only, ends are no-ops, ranks survive `parseRecords` and a negative rank is rejected; jsdom: view persists after reload, board move button sets status `doing` |

Round 6 (hardening and depth, stated after the round-5 list):

- Calendar import: `TZID` and `+hhmm` times are converted with the runtime's IANA data; an unknown zone skips that event and is counted in the preview, never read as device-local. Timed events with no end keep `durationKnown: false` and get a 30-minute placeholder that is written into the task notes. Identity is the UID plus occurrence, so two events with the same title and time both import; title matching is used only for events without a UID. Input size, event count and occurrence count are capped.
- Streak: the heatmap has a 6-month and a 1-year view; a check-in can record money spent that day (typed by hand, summed only where entered, never estimated). Saving the check-in no longer wipes the day's checklist or check-in time.
- Tiqo: checklist lines in notes link to Plan tasks by a trailing `^t-<id>`. Ticking the line completes the task and ticks that line in the note; a task completed in the Plan shows ticked in the note. "Add to Plan" creates a task from an unlinked line and writes its id back.

Round 6 update (later commits on this branch):

- Calendar import: a cancelled single instance (`RECURRENCE-ID` with `STATUS:CANCELLED`) now removes its slot from the series; before this it was dropped but the occurrence still appeared. Imported events with no end, and all-day events, are flagged `durationEstimated` and left out of the Tasks page's "planned" total, which says so.
- Streak covers: a habit can use one of four built-in original vector covers, or a photo the user picks. Photos must be PNG, JPEG or WebP, judged by file signature (SVG is refused), under about 250 KB, and are stored only on this device. An icon picker offers a fixed list of 12 icons. Validation rejects unknown art, non-image data URLs and remote URLs.
- Tiqo canvas: JSON Canvas import shows a preview before anything is written (duplicate warning, merge into an existing board or new board). Import never overwrites existing cards and gives imported cards fresh ids. Export downloads the board. Card links are http/https only; card bodies are plain text capped at 5,000 characters.
- Tiqo command palette: Ctrl/Cmd+K or the header button. Searches tasks, notes, habits and pages; quick add for a task or a note; arrow keys, Enter and Escape; focus returns to the opener; recent commands are remembered (bounded, malformed storage ignored).

Still not done (stated, not hidden):

- Streak weekly strip and stat-chart polish, and a mobile layout pass, are not done beyond the existing views. Reduced motion follows the app's existing setting.
- Tiqo's book/document library and reading progress are not built. No PDF or EPUB viewer exists, and none is claimed.
- The Plan-side tick updates the note's rendered view but not its raw `[ ]` text until the note is edited.
- Markdown "linear progress" is not a feature in the Tiqo reference, so it is not ported and has no test.
- The Android shell is still uncompiled and untested on a device.
- Checks are jsdom DOM flows (a harness kept under the git-ignored `.tmp/`), not a real browser; no screenshots or mobile visual QA were run.

- Streak's cloud/sync features are not ported: they need a network the app does not use. Cover images and daily-cost totals are ported as described above (cost is user-entered only).
- Tiqo's note inks/columns, books/EPUB and the reference syntax (`tiqo-kind:` links) are not ported; `> [!columns]` callouts render as ordinary callouts. Canvas import/export is ported as described above.
- The Android shell is still uncompiled and untested on a device; nothing in this round claims APK or watch behaviour.
- No Chromium in this environment, so the visual checks are jsdom DOM checks, not screenshots.
