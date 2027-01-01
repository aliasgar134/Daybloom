import { test } from 'node:test'
import assert from 'node:assert/strict'
import { limitDecision, matches, type AppLimit } from '../src/lib/limits.ts'
import { csvCell, toCsv, buildExport, excludedFromExport } from '../src/lib/exportData.ts'
import { dayTimeline } from '../src/lib/timeline.ts'
import { emptyData } from '../src/lib/model.ts'

const support = { block: true, nudge: true }
const now = new Date(2027, 0, 1, 14, 0).getTime()
const base: AppLimit = { id: 'l', name: 'Maps', pkg: 'com.maps', minutes: 30, rule: 'block' }
const used = (minutes: number, pkg = 'com.maps', name = 'Maps') => ({
  minutes, source: 'device' as const, partial: false, updatedAt: now, apps: [{ name, pkg, minutes, opens: 1 }],
})

test('essential apps are never paused or blocked, even when the rule asks for it', () => {
  const d = limitDecision({ ...base, essential: true }, used(45), support, now)
  assert.equal(d.enforced, 'remind')
  assert.equal(d.state, 'over')
  assert.match(d.note, /Essential app: reminders only/)
  // Without the flag, the same block rule is enforced where the phone supports it.
  assert.equal(limitDecision(base, used(45), support, now).enforced, 'block')
})

test('package name continuity: a limit keeps matching its package after a reinstall under a new label', () => {
  // The package name is the key. A renamed app with the same package still matches,
  // and a different package with the same label does not.
  assert.equal(matches(base, { name: 'Maps Pro', pkg: 'com.maps' }), true)
  assert.equal(matches(base, { name: 'Maps', pkg: 'com.other' }), false)
  const d = limitDecision(base, used(31, 'com.maps', 'Maps Pro'), support, now)
  assert.equal(d.state, 'over')
})

test('CSV: formula-looking text is neutralised, and quoting is kept', () => {
  assert.equal(csvCell('=HYPERLINK("http://x")'), `"'=HYPERLINK(""http://x"")"`)
  assert.equal(csvCell('+1'), `"'+1"`)
  assert.equal(csvCell('@SUM(A1)'), `"'@SUM(A1)"`)
  assert.equal(csvCell('-cmd'), `"'-cmd"`)
  assert.equal(csvCell('\tx'), `"'\tx"`)
  assert.equal(csvCell(-42), '-42') // numbers stay numbers
  assert.equal(csvCell('a,b'), '"a,b"')
  assert.equal(csvCell('line\nbreak'), '"line\nbreak"')
  assert.equal(toCsv([{ a: 'x' }], ['a', 'b']), 'a,b\r\nx,\r\n')
})

test('export: chosen sets only, private check-ins excluded, and a date range applies', () => {
  const data = emptyData('A')
  data.tasks = [{ id: 't1', title: '=cmd', category: 'Work', day: '2027-01-02', time: '09:00', duration: 30, important: false, done: false, notes: '' }]
  data.usage = { '2027-01-02': used(20), '2026-12-01': used(5) }
  const out = buildExport(data, { sets: ['screen', 'tasks'], from: '2027-01-01', to: '2027-01-31', format: 'csv' }, new Date(Date.UTC(2027, 0, 1)))
  assert.deepEqual(out.map((f) => f.name), ['daybloom-screen-2027-01-01.csv', 'daybloom-tasks-2027-01-01.csv'])
  assert.ok(!out[0].text.includes('2026-12-01'), 'dates outside the range are left out')
  assert.ok(out[1].text.includes("'=cmd"), 'task title is neutralised')
  const json = buildExport(data, { sets: ['screen', 'habits'], format: 'json' }, new Date(0))[0]
  const parsed = JSON.parse(json.text)
  assert.deepEqual(parsed.meta.sets, ['screen', 'habits'])
  assert.deepEqual(parsed.meta.excluded, excludedFromExport)
  assert.ok(!('tasks' in parsed))
  assert.ok(!json.text.includes('daybloom.v1.private'))
})

test('timeline: a missing hour is unknown, never zero; per-app overlap is shown', () => {
  const none = dayTimeline(undefined)
  assert.equal(none.every((r) => r.status === 'unknown' && r.deviceMinutes === null), true)
  const totalsOnly = dayTimeline({ minutes: 50, source: 'device', partial: false, updatedAt: 0, apps: [{ name: 'A', minutes: 50, opens: 1 }] })
  assert.equal(totalsOnly[3].status, 'unknown', 'a day with totals and no hourly data stays unknown by hour')
  const hourly = new Array(24).fill(0)
  hourly[9] = 40
  const other = new Array(24).fill(0)
  other[9] = 35
  const rows = dayTimeline({
    minutes: 60, source: 'device', partial: false, updatedAt: 0,
    apps: [{ name: 'Video', minutes: 40, opens: 1, hourly }, { name: 'Notes', minutes: 35, opens: 1, hourly: other }],
  })
  assert.equal(rows[9].status, 'measured')
  assert.equal(rows[9].overlap, true, '75 app minutes in one hour is overlap, not a fabricated device total')
  assert.equal(rows[9].deviceMinutes, null)
  assert.equal(rows[10].status, 'none')
})

import { classifyChange } from '../src/lib/focusRules.ts'
test('marking a limit essential counts as a weakening, so it waits like other loosening', () => {
  assert.equal(classifyChange(base, { ...base, essential: true }), 'weaker')
  assert.equal(classifyChange({ ...base, essential: true }, base), 'stronger')
  assert.equal(classifyChange(base, { ...base, essential: false }), 'same')
})
