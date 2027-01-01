import { readFileSync, writeFileSync } from 'node:fs'
const bundled = [
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/dm-sans',
  '@fontsource-variable/plus-jakarta-sans',
]
const contents = bundled
  .map((name) => {
    const dir = 'node_modules/' + name
    const version = JSON.parse(readFileSync(dir + '/package.json', 'utf8')).version
    return [name + ' ' + version, readFileSync(dir + '/LICENSE', 'utf8').trim()].join('\n\n')
  })
  .join('\n\n=======================================\n\n')
const upstream = [
  'Upstream projects studied for this build',
  '',
  'Streak by InlitX — https://github.com/InlitX/streak (GPL-3.0-only, with ADDITIONAL_TERMS.md).',
  '  Pinned revision: d56a97926efde7ed0a31ecfc23ac9450d876420d.',
  '  Ported into Daybloom (independent TypeScript implementation, no Dart source copied): flexible habit',
  '  schedules (days/weeks/months + interval), rest days, pauses, goal history, streak and completion',
  '  statistics, habit reminders with snooze, archive. The habit data model in src/lib/growth.ts and the',
  '  statistics in habitStats() follow Streak’s behaviour, so this build displays the attribution',
  '  “Based on Streak by InlitX” as ADDITIONAL_TERMS.md §2 requires.',
  '  License text and additional terms are kept in docs/upstream/streak-LICENSE.txt and',
  '  docs/upstream/streak-ADDITIONAL_TERMS.md.',
  '',
  'Tiqo by Tiqotiqo — https://github.com/Tiqotiqo/Tiqo (GPL-3.0-only).',
  '  Pinned revision: 96a1ae6e809db7dbd0b9b5fca7c351b754de153d.',
  '  Source-level ports, adapted to TypeScript: the calendar interchange (lib/logic/ics.dart into',
  '  src/lib/ics.ts and src/lib/icsImport.ts) and the note Markdown model (note_html, note_table,',
  '  note_gaps, note_refs into src/lib/noteHtml.ts). Behaviour ports: quick-add tokens, task statuses,',
  '  subtasks, dependencies, Eisenhower quadrants, templates, note links and backlinks, gap-fill',
  '  flashcards with spaced repetition. Licence text: docs/upstream/tiqo-LICENSE.txt.',
  '  The distribution licence decision is pending with the owner; this notice does not make it.',
  '',
  'GymMane by InlitX — https://github.com/InlitX/GymMane (GPL-3.0-only, with ADDITIONAL_TERMS.md).',
  '  Pinned revision: 49eb6b755437059d57a3552016897bec30600644.',
  '  “Based on GymMane by InlitX” appears in the in-app notices because the nutrition, portion and',
  '  macro concepts were adapted from GymMane’s meal model. No gym, workout-program or body-art code',
  '  was used. Licence text and additional terms are kept in docs/upstream/gymmane-LICENSE.txt and',
  '  docs/upstream/gymmane-ADDITIONAL_TERMS.md.',
  '',
  'curbox-android by curbox-app — https://github.com/curbox-app/curbox-android (GPL-3.0-only).',
  '  Pinned revision: aadf3ee09e21a8716911ea3a990ff371987ed58d.',
  '  Studied for digital-wellbeing behaviour (cooldowns, mindful unlock, limit statistics). Daybloom’s',
  '  existing limit engine and pause flow were kept and extended; no Kotlin source was copied.',
  '',
  'Licence: Daybloom is distributed under GPL-3.0-only. Corresponding source for this build is the',
  'repository that produced the APK. Full inventories are in docs/THIRD_PARTY_NOTICES.md and',
  'docs/SOURCE_AUDIT.md.',
].join('\n')
const data =
  upstream + '\n\n' + 'Food nutrient and portion data\nU.S. Department of Agriculture, Agricultural Research Service. FoodData Central, SR Legacy, April 2018. Public domain (CC0). https://fdc.nal.usda.gov/\nDaybloom computes recipe estimates from individual ingredients. Portions and aliases may differ from USDA entries.'
writeFileSync('dist/notices.txt', data + '\n\n' + contents + '\n')
