# Third-party notices

Daybloom is distributed under **GPL-3.0-only**. The full licence text is in
`LICENSE`. This file lists everything else that ships with, or informed, the
build.

## Licence and attribution requirements that must be honoured

If you distribute an APK built from this branch you must:

1. ship the GPL-3.0-only licence text with the source;
2. make the corresponding source available;
3. keep the copyright notices of Streak and GymMane and a copy of their
   `ADDITIONAL_TERMS.md` (they are in `docs/upstream/`);
4. display **"Based on Streak by InlitX"** and **"Based on GymMane by InlitX"**
   wherever the app shows its legal notices. Daybloom does this in
   Settings → **Legal notices & credits** and in the bundled
   `dist/notices.txt`.

## Upstream projects studied

| Project | Author | Licence | Revision | Relationship |
| --- | --- | --- | --- | --- |
| Streak | InlitX | GPL-3.0-only + additional §7(b) attribution | `d56a9792` | Based on Streak by InlitX — habit behaviour |
| GymMane | InlitX | GPL-3.0-only + additional §7(b) attribution | `49eb6b75` | Based on GymMane by InlitX — nutrition/portion/macro concepts (non-gym) |
| Tiqo | Tiqotiqo | GPL-3.0-only | `96a1ae6e` | **Based on Tiqo** — source-level ports of the calendar interchange (`lib/logic/ics.dart`) and note Markdown (`note_html`, `note_table`, `note_gaps`, `note_refs`), plus behaviour ports. Not a base app. See `docs/SOURCE_AUDIT.md`. |
| curbox-android | curbox-app | GPL-3.0-only | `aadf3ee0` | Studied; no code copied |

Distribution licence decision: pending with the owner; these notices do not decide it.

Licence texts: `docs/upstream/streak-LICENSE.txt`,
`docs/upstream/streak-ADDITIONAL_TERMS.md`,
`docs/upstream/gymmane-LICENSE.txt`,
`docs/upstream/gymmane-ADDITIONAL_TERMS.md`,
`docs/upstream/tiqo-LICENSE.txt`, `docs/upstream/curbox-LICENSE.txt`.

## Bundled runtime dependencies

These are the packages whose code is actually in `dist/`, and whose licence
texts `scripts/notices.mjs` copies into `dist/notices.txt`.

| Package | Version | Licence |
| --- | --- | --- |
| react | see `package-lock.json` | MIT |
| react-dom | see `package-lock.json` | MIT |
| scheduler | see `package-lock.json` | MIT |
| lucide-react | see `package-lock.json` | ISC |
| @fontsource-variable/dm-sans | see `package-lock.json` | SIL Open Font License 1.1 |
| @fontsource-variable/plus-jakarta-sans | see `package-lock.json` | SIL Open Font License 1.1 |

Build-only (not shipped in `dist/`): vite, typescript, prettier,
@vitejs/plugin-react, @playwright/test, playwright-core,
@axe-core/playwright, @resvg/resvg-js, @types/node, @types/react,
@types/react-dom.

`dist/notices.txt` is regenerated on every `npm run build` and begins with the
upstream attribution block above, followed by the dependency licence texts.

## Government and public-domain data

| Source | Publisher | Licence |
| --- | --- | --- |
| FoodData Central, SR Legacy (April 2018) | USDA Agricultural Research Service | Public domain, CC0 |
| Dietary Reference Intakes tables | Health Canada | Government open content |
| Sleep duration recommendations | US CDC | Public domain |

## Assets

* `public/illustrations/*.webp` and `public/illustrations/*.svg` — original
  Daybloom artwork created for this project: `habit-loop.svg`,
  `urge-wave.svg`, `sleep-regularity.svg`, `skin-barrier.svg`,
  `watch-sources.svg`, plus the existing `alex.webp`, `meadow.webp`,
  `morning.webp`, `twilight.webp`.
* `public/bloom.svg`, `public/icon-192.png`, `public/icon-512.png` — original
  Daybloom icons.
* Fonts are shipped as `@fontsource-variable` packages under the SIL OFL 1.1.

## What is not bundled

* No analytics, crash reporting, advertising or network library.
* No cloud service, no paid API, no telemetry.
* The release APK declares **no** `android.permission.INTERNET`.

## Medical content

Every health-related screen states its limits: no diagnosis, no treatment
advice, BMI and energy estimates are educational only, skincare refers severe,
painful or scarring conditions to a dermatologist, watch numbers are the
watch's own estimates and not clinical measurements. Sources for any numeric
guideline are named next to the number.
