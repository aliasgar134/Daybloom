# Daybloom for Android

A private planner for everyday life. See where your phone time and money went, track meals and sleep, and choose a few realistic tasks for the day. The Android app works offline, needs no account and has no Internet permission.

[**Download Daybloom 1.2.0 for Android**](https://raw.githubusercontent.com/aliasgar134/Daybloom/downloads/v1.2.0/Daybloom.apk) · [SHA-256 checksum](https://raw.githubusercontent.com/aliasgar134/Daybloom/downloads/v1.2.0/SHA256SUMS.txt) · [Release notes](https://github.com/aliasgar134/Daybloom/releases/latest) · [Build from source](#build-from-source)

<p align="center">
  <img src="docs/today.png" alt="Sample daily dashboard with screen time and tasks" width="30%">
  <img src="docs/food.png" alt="Sample meals, calories and nutrients in the food diary" width="30%">
  <img src="docs/tally.png" alt="Sample monthly spending, income and savings in Tally" width="30%">
</p>

## Getting started

1. Open **Daybloom.apk** on Android 10 or later. This is a personally signed build outside Google Play. If Android asks for permission to install from the app you opened the file in, you can turn that permission off again afterwards. Keep Android System WebView or Chrome up to date.
2. Choose **Start my journal** and pick your daily screen time goal. A name is optional. The browser starts with Alex’s sample day. Tap **Sample** to switch. The sample and personal spaces are separate.
3. To measure your phone automatically, grant **Usage Access** to Daybloom and come back to the app. You can do this later under **Settings → Profile → Phone tracking**. If you prefer, enter time by hand. The web version uses manual entries.
4. Try **Check in** on Today. Record as much or as little as you like. Sleep, energy and mood help Bloom suggest a realistic workload. Tap your avatar to change goals, reminders or data settings.

To update, save a backup first and install the new APK over the existing app. Both builds must have the same signing identity. Uninstalling or clearing app storage erases local entries.

The signed APK and checksum live on the [downloads branch](https://github.com/aliasgar134/Daybloom/tree/downloads/v1.2.0). To verify a download on Linux, save both files in one folder and run `sha256sum --check SHA256SUMS.txt` there. The Android signing certificate has SHA-256 fingerprint `2edd49c1cddd98c1143896adfefa0b476222c21beb98636e12d4dc6a5028235b`.

## A few things to try

### Review a game purchase

Open **Tally → Add entry**. Enter the amount and actual purchase date, pick **Games** and the payment method, and tick **Needs review** if you still need to check the receipt or talk to someone. If a total covers many purchases, log the individual amounts on their actual dates for accurate daily reports. Leave out any combined entry to avoid counting the same purchases twice.

Alternatively, tell Bloom **“I spent ₹1,250 on games yesterday.”** This creates a draft. Check **Review expense** before saving. Your journal starts empty. The example is never recorded automatically.

- Switch between **Day**, **Week**, **Month** and **Year**. Weeks run from Monday through Sunday. Tap a month or category to investigate the totals. You can search, edit and delete entries and export a CSV.
- Set a monthly budget and a separate Games cap. A cap of ₹0 makes any game spending stand out. A blank field removes that cap. The Games amount is included in overall spending.
- Use **To review → Plan a review** to add a task. Clear the flag on an entry when you have reviewed it. For a shared payment method, check the receipts with its owner and enable purchase verification in the store.
- Use **Savings & wishes** to set a target and optional date. Deposits and withdrawals update the amount saved and the remaining pace. Net savings means deposits minus withdrawals. Income minus expenses is shown separately.
- Try telling Bloom **“I got ₹2,500 as pocket money”**, **“I want to collect ₹7,000 for a new bike”** or **“I saved ₹350 for my new bike”**. Review each draft before saving it. Ask **“How much have I saved this week?”** to check your progress.
- Amounts default to Indian rupees and are stored in paise. Choose another currency before adding records. Tally does not connect to banks, convert currencies, move money, lend money or block purchases.

### Turn a New Year idea into a routine

Choose the year on **My plan**. Pick a New Year idea or write your own goal and why it matters. Make the first step small, then choose **Plan next step**. Completing that task also updates the goal. Use **Make a habit** for an action you want to repeat. Return for a yearly reflection.

**Habits** lets you build a routine, keep an avoidance goal or count something such as pages. Select weekdays, mark a rest day or pause. You can correct older days and add short notes. Unmarked days don't count as completed avoidance goals. On **Tasks**, flag priorities, move unfinished work, search the list or start a focus session. The calendar keeps dated tasks and notes together.

For a recurring task, choose **Add task → Repeat** or tell Bloom **“Remind me to review Tally every Sunday at 7 pm for 4 weeks.”** Review the first and last dates, then save. You can create 2 to 52 tasks, daily, on weekdays, weekly, every two weeks or monthly. A January 31 series moves to the last day of February and then March 31. Each date can be edited and completed independently. Open a task to apply edits to later unfinished dates or remove the remaining tasks in that series. A reminder to review money never creates a transaction.

### Track meals and nutrition

In **Food diary**, tap the plus beside a meal. Try “dal chawal”, “roti”, “curd rice” or “egg”. Pick the closest preparation and adjust the serving or enter grams. Search works offline across 7,448 USDA foods and 20 example recipes. Recipe estimates use only the ingredients and weights shown. Oil, brands and bowl sizes can change the result.

- Save favourites, repeat a previous day’s meal or enter package values with **Custom food**.
- After logging two or more ingredients in one meal, use **Save as recipe**. Choose ingredients and the number of servings. Find it under **Mine** next time. Saving a recipe leaves today's intake unchanged.
- The diary adds energy, protein, carbohydrate, fat, fibre, sodium, calcium, iron, potassium and vitamin C. A dash means an unknown amount. A partial total uses only foods that reported that nutrient.
- **Estimate my daily needs** is optional. The adult equations use age, height, weight, activity level and the sex category used in the published formula. They estimate maintenance energy and general reference values for healthy adults. People under 19 can log meals without a calorie target. If pregnant, breastfeeding, managing a medical condition or concerned about eating, ask a qualified professional for individual guidance. Do not use these estimates as a prescription or diagnosis.

### Understand phone use and wellbeing

- **Screen time** shows time by app and hour, recent days, and unlocks where Android reports them. Usage Access reads recent foreground activity when you return to the app. Estimated time can differ from Digital Wellbeing due to device-specific events, multi-window use and event history. The app does not read your messages or browsing history.
- Add **Daily app limits** for individual apps, including a zero-minute goal. Try a one-minute pause. Optional limit alerts use Android’s background scheduler and may arrive late. Use your phone’s Digital Wellbeing app timers if you need enforced limits. Daybloom cannot stop another app from opening.
- Enable **Task and timer reminders** in Profile if wanted. The next 40 timed tasks are scheduled as you use the app. Battery rules may delay alerts. Reopen Daybloom after restarting the phone to refresh schedules.
- **Health → Check in** supports manual health logs. On a compatible Android 14+ phone, expand **Import from Health Connect**, choose permissions and review the available values. Select what to fill, then save. Import requires an existing source of records and works for the last 30 days. Steps and hydration use the selected day. Sleep uses the previous evening from 6 pm through noon. Daybloom reads selected totals in the foreground and writes nothing to Health Connect.
- **Health → Private check-in** has an optional guide on pornography and health, a one-minute pause and a separate, locked journal for observations about sleep, mood, concentration and discomfort. You can read the guide without keeping a log. Your observations cannot establish a cause or diagnose physical harm. A clinician can help with persistent symptoms, distress or behaviour that feels hard to control.

### Ask Bloom

Try “Plan my day”, “Make today easier”, “How much did I spend on games this month?”, “Log 2 eggs for breakfast” or “What habits are left?”. A question such as “How much vitamin C is in 100 g of papaya?” looks up a match in the offline food library. Check the matched food, action and amounts before saving. Bloom uses an on-device text classifier, a feedback model for recommendations, and rules for calculations and suggested actions. It understands common English requests about the journal. Its answers are limited to supported topics and the information you enter. There is no cloud chat service or API key.

## Privacy and backups

- The APK bundles the interface, fonts, illustrations and food library. The journal lives in local app storage. The browser saves its own copy in that browser profile. There is no automatic sync, advertising or analytics.
- Ordinary journal data is readable in local storage. Lock your device. **Settings → Data & privacy → Save a backup** produces a readable JSON file including financial and health records. Keep it private. **Restore from backup** previews the file and replaces the selected space after confirmation. Export the existing space first. Tally CSV files are readable reports, separate from the JSON restore format.
- Private check-ins use a separate passphrase with the Web Crypto API, PBKDF2-SHA-256 and AES-256-GCM. They stay out of ordinary backups, Bloom’s suggestions, reminders and exports. They lock when the panel is closed, the app is hidden or the session is idle. Choose a unique, memorable passphrase. There is no recovery service or transfer of these entries. Removing app data, deleting the private log or losing the passphrase can make them permanently unavailable.
- To stop future readings, turn off Usage Access or Health Connect permissions in Android settings. Remove existing records separately if desired. The app’s data settings can erase all local spaces, including private entries, after confirmation.

## Build from source

The source includes the app, the offline food catalogue and tests. Build output, personal records and private signing keys are excluded.

### Web and offline app

Use Node.js 24 and npm. From the extracted project directory run

```sh
npm ci
npm run build
npm start
```

Open `http://localhost:3000`. For development use `npm run dev`. The production web build caches the app and food library after the first successful load on HTTPS or localhost. For an installed web app, use a stable origin and avoid private browsing.

### Signed Android APK

On Linux, install JDK 21, Android SDK Platform 36, Build-Tools 36.0.0, Platform-Tools, Bash, zip and OpenSSL. Set `JAVA_HOME` and add the JDK’s `bin` to your path. Set `ANDROID_HOME` to the SDK directory. After `npm ci` run

```sh
npm run android
```

The builder compiles the web app and Java shell, packages assets, aligns the APK and verifies the signature. Find it at `build/Daybloom.apk`. Each fresh checkout creates its own signing identity under `build/keys`. Back up the key and password privately outside the project if you need to release updates. You can set `DAYBLOOM_KEYS` to a separate private directory. Android requires the same signing identity for in-place upgrades. A newly generated key cannot update the APK supplied here.

### Checks

```sh
npm test
npm run test:android
npm run build
npm run test:e2e
```

The browser suite covers touch and desktop viewports, accessibility checks, offline loading, data isolation, date boundaries, nutrition, money and native bridge behaviour. Playwright uses `CHROMIUM_PATH` or `/usr/bin/chromium` if present. Otherwise install its browser with `npx playwright install chromium`. The web tests use port 4317.

For optional device checks on a disposable emulator, install the built APK with `adb -s emulator-5554 install -r build/Daybloom.apk` and run `ANDROID_SERIAL=emulator-5554 npm run test:device`. Substitute your emulator’s serial and enable the relevant test permissions to exercise allowed paths. Set `DAYBLOOM_EXPECT_USAGE=true` after granting Usage Access and using an app for a minute to verify that recent activity is nonempty and that the app, hourly and daily totals agree. The test package is separate from the release APK.

## Life OS work on this branch

This branch adds a wider private life OS on top of the planner above, and
documents exactly how far each part is verified. Read `HANDOFF.md` first.

- **One capture bar** on every page turns a sentence into reviewed records —
  a meal, an expense, a task, a habit check-in, a note — keeps the full
  transcript, asks a clarifying question only when it must, never invents a
  number, and can undo a whole batch. There is no cloud chat and no API key.
- **New pages:** Sleep, Recovery, Skin, Knowledge, Study, Devices, and a 2027
  plan, alongside the existing planner. Habits gain flexible schedules
  (every N days/weeks/months), rest days, a goal value, reminders with snooze
  and archiving.
- **Devices:** reads the health data your watch app already wrote to Health
  Connect — steps, sleep and stages, hydration, heart rate, resting heart rate,
  HRV, blood oxygen, active and total calories, distance and exercise — only
  for the permissions you granted, with the source and time kept with every
  value. It never pairs Bluetooth itself and shows a missing metric as missing
  rather than as zero. CSV exports can be imported too.
- **HONOR Watch and Redmi Watch / Mi Fitness** data reaches Daybloom through
  HONOR Health or Mi Fitness writing to Health Connect. Whether a model or
  region shares that data is decided by those apps, not by Daybloom.
- **Look & modules:** five accent colours, text size, a Reduce motion switch
  that works without changing the system setting, and per-module visibility.
- **Legal notices & credits** in Settings lists the licences, the upstream
  attribution and the data sources.

Daybloom is free software under the **GNU General Public Licence, version 3
only**; see `LICENSE`. The nutrition, portion and macro handling is **Based on
GymMane by InlitX**, and the habit scheduling is **Based on Streak by
InlitX**; both notices appear in the app.

Everything that needs a compiler, a browser or a phone was **not** run while
this branch was written. `HANDOFF.md` lists what is verified (type check, 70
unit tests, the web build, a jsdom render of every page and a scripted capture
flow) and what is not (the Android Java was never compiled, no APK was built,
no device or browser test ran).

The full status and the written record are in `docs/`:

- [`docs/FEATURE_PARITY.md`](docs/FEATURE_PARITY.md) — every capability with its status
- [`docs/SOURCE_AUDIT.md`](docs/SOURCE_AUDIT.md) — what came from which upstream project
- [`docs/COMPONENT_PARITY.md`](docs/COMPONENT_PARITY.md) — the component inventory
- [`docs/MOTION_PARITY.md`](docs/MOTION_PARITY.md) — every animation and how it is disabled
- [`docs/THIRD_PARTY_NOTICES.md`](docs/THIRD_PARTY_NOTICES.md) — licences and attribution
- [`docs/TOOL_USAGE.md`](docs/TOOL_USAGE.md) — which tools were used and which were missing

## Data and design references

- [USDA FoodData Central](https://fdc.nal.usda.gov/) supplies the public-domain SR Legacy nutrient and portion data. To regenerate the bundled catalogue, download the [April 2018 CSV archive](https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_csv_2018-04.zip) and run `python3 scripts/usda.py /path/to/archive.zip`. The script verifies the source checksum. Local dish examples are estimates computed from the listed ingredients.
- Health Canada publishes the US/Canada Dietary Reference Intakes used here, including [estimated energy requirements](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/equations-estimate-energy-requirement.html), [macronutrients](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/reference-values-macronutrients.html), [elements](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/reference-values-elements.html) and [vitamins](https://www.canada.ca/en/health-canada/services/food-nutrition/healthy-eating/dietary-reference-intakes/tables/reference-values-vitamins.html).
- The private guide draws on [Mayo Clinic’s discussion of compulsive sexual behaviour](https://www.mayoclinic.org/diseases-conditions/compulsive-sexual-behavior/symptoms-causes/syc-20360434) and [Grubbs and Gola, Journal of Sexual Medicine, 2019](https://pubmed.ncbi.nlm.nih.gov/30621919/).
- [GymMane](https://github.com/InlitX/GymMane), [curbox-android](https://github.com/curbox-app/curbox-android), [streak](https://github.com/InlitX/streak) and [Tiqo](https://github.com/Tiqotiqo/Tiqo) informed the ideas for everyday logging, phone boundaries, habit history and planning. Daybloom implements its own interface and behaviour.
- The production build includes third-party licence notices in `dist/notices.txt` for React, Lucide and the bundled fonts.
