# Component parity

Every reusable component and screen surface, where it came from, and its
status. Status vocabulary is defined in `docs/FEATURE_PARITY.md`.

Design language: one token set in `src/os.css` (`--accent`, `--accent-soft`,
`--radius-sm`, `--radius-md`, `--gap`, `--motion-*`), layered on top of the
existing Daybloom tokens in `src/styles.css`. New surfaces never introduce a
second palette; the accent swatches only re-point `--accent`/`--accent-soft`.

## Shared components (`src/components/`)

| Component | Origin | Notes | Status |
| --- | --- | --- | --- |
| `Button` | Daybloom | Tones: default, outline, text; size `small` | tested (pre-existing tests + rendered) |
| `IconButton` | Daybloom | Always carries an accessible label | tested |
| `SymbolTile` | Daybloom | Icon in a tinted tile | implemented |
| `CardTitle` | Daybloom | Title + optional action slot | tested |
| `LinkButton` | Daybloom | Text link with optional arrow | tested |
| `DropSelect` | Daybloom | Typed `<select>` wrapper | implemented |
| `Empty` | Daybloom | Empty state with icon, title, body | implemented |
| `Sheet` | Daybloom | Native `<dialog>`, focus trap, restores focus, `locked` mode | tested (pre-existing) |
| `DateSwitch` | Daybloom | Day navigation with today limit | tested |
| `Progress` | Daybloom | Simple progress bar | tested |
| `Segments` | Daybloom | Segmented control, `role="group"` | exercised in jsdom |
| `Face` | Daybloom | Mood face SVG, 1–5 | tested |
| `TotalTime` | Daybloom | `h m` formatter | tested |
| `DeleteControl` | Daybloom | Two-step delete | tested |
| `Chart` | Daybloom | Accessible bar chart with `role="group"`, grid and labels | implemented |
| `AppIcon` | Daybloom | Per-app tinted glyph from package name | implemented |

## Life OS surfaces (new, share one CSS language in `src/os.css`)

| Surface | Classes | Used by | Status |
| --- | --- | --- | --- |
| Segmented tab row | `.segmented` | Bloom capture, Knowledge, Study, Skin, Plan 2027, Settings | implemented |
| Capture bar | `.assistant-capture` | `BloomCapture.tsx`, mounted in `App.tsx` | exercised in jsdom |
| Review panel | `.review-panel` | capture review, unsaved batch | exercised in jsdom |
| Quick-add row | `.quick-add` | Plan 2027, Planning, Recovery, Skin, Study | implemented |
| Info card | `.info-card` | every new page | implemented |
| Row card | `.row-card` | Knowledge, Study, Wearables, Sleep | implemented |
| Note list / cards | `.note-list`, `.note-card` | Knowledge | implemented |
| Event list | `.event-list` | Calendar, Plan 2027 | implemented |
| Timeline | `.timeline` | Study timetable, Plan 2027 | implemented |
| Urge wave bars | `.urge-wave` | Recovery | rendered |
| Progress bar | `.progress-bar`, `.bar-track` | Sleep, Habits, Food, Plan 2027 | rendered |
| Habit loop / streak rows | `.streak-list`, `.check-btn` | Habits, Plan 2027 | rendered |
| Habit schedule line | `.habit-schedule` | Habits | implemented |
| Goal control | `.goal-control` | `HabitLogSheet` (`HabitGoalControl`) | implemented |
| Education art | `.edu-art` | Recovery, Sleep, Skin, Wearables, Habits | implemented |
| Accent row | `.accent-row` | Settings → Look & modules | implemented |
| Module list | `.module-list` | Settings → Look & modules | implemented |
| Legal notices | `.legal-notices` | `LegalSheet` | implemented |
| Chart bars | `.chart-bars`, `.bar-col` | `Chart.tsx` | implemented |
| Toast | `.toast` | `context.tsx` notice | implemented |

## Pages

All nineteen page ids are registered in `navIcons` in `src/App.tsx`: `today`,
`screen`, `tasks`, `plan`, `health`, `sleep`, `bloom`, `focus`, `tally`,
`food`, `habits`, `recovery`, `skin`, `knowledge`, `study`, `wearables`,
`calendar`, `year`, `life`. Each rendered in jsdom through an SSR build of
`<App/>`; every page produced between 15k and 42k characters of DOM.

| Page | Screen file | Origin | Key surfaces | Status |
| --- | --- | --- | --- | --- |
| Today | `App.tsx` + `Health.tsx` cards | Daybloom | check-in card, day plan, tasks | rendered |
| Screen time | `Screen.tsx` | Daybloom (+ curbox behaviour) | usage by app/hour, limits | rendered (Android-only data) |
| Tasks | `Tasks.tsx` | Daybloom + Tiqo | detail sheet, repeat, status, subtasks | rendered |
| Plan | `Planning.tsx` | Tiqo behaviour | List / Board / Matrix / Templates | rendered |
| Health | `Health.tsx` | Daybloom + HC import | check-in sheet, Health Connect import | rendered (import platform-limited) |
| Sleep | `Sleep.tsx` | new | stages, regularity, bedtime suggestion | rendered |
| Bloom AI | `Bloom.tsx` | Daybloom | question box, suggestions, feedback | rendered + jsdom interaction |
| Focus | `Focus.tsx` | Daybloom + new `FocusPage` | timer, locked view, recent sessions | rendered |
| Tally | `Tally.tsx` | Daybloom (GymMane-informed categories) | budgets, savings, review, CSV | rendered |
| Food diary | `Food.tsx` | Daybloom + GymMane concepts | search, recipes, nutrition estimates | rendered |
| Habits | `Habits.tsx` | Daybloom + Streak behaviour | schedule, reminder, snooze, archive, goal | rendered |
| Recovery | `Recovery.tsx` | new (curbox-informed) | urge log, coping plans, education | rendered |
| Skin | `Skin.tsx` | new | routine, inventory, 14-day trend | rendered |
| Knowledge | `Knowledge.tsx` | new (Tiqo behaviour) | vault, links, backlinks, cards | rendered |
| Study | `Study.tsx` | new (Tiqo behaviour) | subjects, topics, exams, timetable | rendered |
| Devices | `Wearables.tsx` | new | vendor cards, connections, metrics, CSV import | rendered (Android import platform-limited) |
| Calendar | `Calendar.tsx` | Daybloom | tasks and notes by day | rendered |
| New Year plan | `Year.tsx` | Daybloom | ideas, goals, reflection | rendered |
| 2027 plan | `Plan2027.tsx` | new | areas, quarters, milestones, streaks | rendered |

## Dialogs and sheets

| Sheet | File | Status |
| --- | --- | --- |
| Settings | `Settings.tsx` | rendered |
| Start / welcome | `Settings.tsx` | rendered |
| Access | `Settings.tsx` | rendered |
| Erase | `Settings.tsx` | rendered |
| Restore | `Settings.tsx` | rendered |
| Legal notices | `Settings.tsx` (`LegalSheet`) | rendered |
| About Bloom | `Bloom.tsx` | rendered |
| Task sheet | `Tasks.tsx` | rendered |
| Habit sheet / habit log sheet | `Habits.tsx` | rendered |
| Check-in | `Health.tsx` | rendered |
| Health import (inline disclosure) | `HealthImport.tsx` | rendered |
| Food sheet / recipe / nutrition profile | `Food.tsx` | rendered |
| Transaction / budget / savings | `Tally.tsx` | rendered |
| Note sheet | `Calendar.tsx` | rendered |
| Plan / review | `Year.tsx` | rendered |
| Focus sheet / session complete | `Focus.tsx` | rendered |
| Private check-in | `Private.tsx` | rendered (pre-existing, encrypted) |
| App limits / pause | `Limits.tsx` | rendered |
| Usage detail | `Screen.tsx` | rendered |

## Unchanged surfaces

The pre-existing Daybloom components, sheets and pages keep their behaviour,
markup and styles. The new work adds classes and pages; it does not rename or
remove an existing component. `src/styles.css`, `src/details.css`,
`src/mobile.css`, `src/life.css` and `src/legacy.css` were left intact.
