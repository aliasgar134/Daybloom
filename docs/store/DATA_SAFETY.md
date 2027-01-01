# Data safety form (draft, for the owner to check against the build)

Play asks whether data is **collected** (sent off the device) and whether it is **shared**. Based on the source audit in this branch, the draft answers are below. Each must be checked before submission.

| Question | Draft answer | Basis in source |
| --- | --- | --- |
| Does the app collect or share any user data off the device? | **No.** | No network permission in the manifest; no network call in `src/` or `android/src/` (tests/privacyFacts.test.ts). |
| Is data encrypted in transit? | Not applicable: no data is transmitted. | same |
| Can users request deletion? | Yes, in the app: Settings → Data & privacy → Erase all Daybloom data. | `EraseSheet` in `src/features/Settings.tsx` |
| Is the app's data backed up by Android? | No. | `android:allowBackup="false"` |
| Health and fitness data | Read on the device through Health Connect, only for the types the user allows. Not collected off the device. | `HealthReader.java`; 11 read permissions, each explained in `src/lib/privacyFacts.ts` |
| Financial info | User-entered spending and budgets. Stored on the device only. | `src/lib/money.ts`; no bank or payment access |
| Messages, notes and personal content | User-written notes and journal entries. Stored on the device only. | local storage under the `daybloom.v1` prefix (`src/lib/records.ts`) |
| App activity (phone time) | Optional. Usage Access totals read on the device. Not collected off the device. | `PACKAGE_USAGE_STATS`, `ActivityReader.java` |
| Location, contacts, photos, microphone, camera | Not accessed by the app. Habit covers are chosen by the user and stored on the device only. | manifest; `src/lib/habitCover.ts` |
| Advertising ID | Not declared and not used. | manifest |

Notes for the owner:

* The draft answer "not collected" depends on the app never sending data. If any future version adds sync, this form changes. Review it before every release.
* Speech recognition is not part of the Android app (no microphone permission). In a browser, the browser's own speech service may receive audio, and Daybloom asks for consent before that network recognition starts (see the in-app privacy page).
