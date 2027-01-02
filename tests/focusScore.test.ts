import { test } from 'node:test'
import assert from 'node:assert/strict'
import { focusDay, correlate, focusSleepPairs, describeCorrelation, minPairedDays } from '../src/lib/focusScore.ts'
import { emptyData } from '../src/lib/model.ts'

const STAMP = '2027-01-05'
const withDay = (over: Record<string, unknown>) => ({ ...emptyData('T'), ...over }) as ReturnType<typeof emptyData>

test('focus score is 100 × focused ÷ (focused + distracted), from real sessions and labels', () => {
  const data = withDay({
    sessions: [{ minutes: 30, day: STAMP, finished: 1 }, { minutes: 30, day: STAMP, finished: 2 }],
    appLabels: { 'pkg:com.v': 'distracted' },
    usage: {
      [STAMP]: {
        minutes: 60,
        source: 'device',
        apps: [{ name: 'Reels', pkg: 'com.v', minutes: 20 }],
      },
    },
  })
  const f = focusDay(data, STAMP)
  assert.equal(f.focusedMinutes, 60)
  assert.equal(f.distractedMinutes, 20)
  assert.equal(f.score, 75)
})

test('missing pieces stay unknown, never zero', () => {
  const noPhone = focusDay(withDay({ sessions: [{ minutes: 30, day: STAMP, finished: 1 }] }), STAMP)
  assert.equal(noPhone.score, null)
  assert.equal(noPhone.reason, 'no-phone-data')
  const noLabels = focusDay(
    withDay({
      sessions: [{ minutes: 30, day: STAMP, finished: 1 }],
      usage: { [STAMP]: { minutes: 10, source: 'device', apps: [{ name: 'Reels', pkg: 'com.v', minutes: 10 }] } },
    }),
    STAMP,
  )
  assert.equal(noLabels.score, null)
  assert.equal(noLabels.reason, 'no-labels')
  const nothing = focusDay(
    withDay({
      appLabels: { 'pkg:com.v': 'distracted' },
      usage: { [STAMP]: { minutes: 0, source: 'device', apps: [{ name: 'Reels', pkg: 'com.v', minutes: 0 }] } },
    }),
    STAMP,
  )
  assert.equal(nothing.score, null)
})

test('correlation needs at least seven paired days and never reports a flat series', () => {
  const few = correlate([{ x: 1, y: 2 }, { x: 2, y: 4 }])
  assert.equal(few.status, 'insufficient')
  assert.equal(minPairedDays, 7)
  const flat = correlate(Array.from({ length: 8 }, (_, i) => ({ x: i, y: 5 })))
  assert.equal(flat.status, 'flat')
})

test('a perfect positive pattern is r = 1 and describes association, not cause', () => {
  const c = correlate(Array.from({ length: 8 }, (_, i) => ({ x: i, y: 2 * i + 1 })))
  assert.equal(c.status, 'ok')
  if (c.status !== 'ok') return
  assert.equal(c.r, 1)
  assert.equal(c.strength, 'strong')
  assert.equal(c.direction, 'positive')
  const text = describeCorrelation(c, 'Sleep and focus')
  assert.match(text, /association only/)
  assert.match(text, /over 8 paired days/)
})

test('sleep pairs only use days where both sides are known, same day', () => {
  const stamps = Array.from({ length: 9 }, (_, i) => `2027-01-${String(i + 1).padStart(2, '0')}`)
  const data = withDay({
    sessions: stamps.map((s, i) => ({ minutes: 10 + i * 5, day: s, finished: i })),
    appLabels: { 'pkg:com.v': 'distracted' },
    usage: Object.fromEntries(
      stamps.map((s) => [s, { minutes: 60, source: 'device', apps: [{ name: 'Reels', pkg: 'com.v', minutes: 30 }] }]),
    ),
    health: Object.fromEntries(stamps.slice(0, 8).map((s, i) => [s, { sleep: 400 + i * 10 }])),
  })
  const pairs = focusSleepPairs(data, stamps)
  assert.equal(pairs.length, 8)
  assert.equal(pairs[0].x, 400)
})

test('a missing sleep value is skipped, not read as zero', () => {
  const data = withDay({
    sessions: [{ minutes: 30, day: STAMP, finished: 1 }],
    appLabels: { 'pkg:com.v': 'distracted' },
    usage: { [STAMP]: { minutes: 30, source: 'device', apps: [{ name: 'Reels', pkg: 'com.v', minutes: 30 }] } },
    health: {},
  })
  assert.equal(focusSleepPairs(data, [STAMP]).length, 0)
})

test('essential utilities stay in raw time, separate from labelled distraction; overlap and partial days cannot score',()=>{
  const data=emptyData()
  const usage={minutes:60,source:'device' as const,apps:[
    {name:'Clips',pkg:'org.clips',minutes:20},
    {name:'Maps',pkg:'org.map',minutes:40},
  ]}
  data.usage[STAMP]=usage
  data.appLabels={'pkg:org.map':'distracted','pkg:org.clips':'distracted'}
  data.limits=[{id:'1',name:'Maps',pkg:'org.map',minutes:30,essential:true}]
  data.sessions=[{minutes:20,day:STAMP,finished:Date.parse(STAMP+'T11:20:00')}]
  data.health[STAMP]={sleep:450}
  const f=focusDay(data,STAMP)
  assert.equal(f.distractedMinutes,20)
  assert.equal(f.score,50)
  assert.equal(data.usage[STAMP].minutes,60)
  assert.equal(focusSleepPairs(data,[STAMP,STAMP]).length,1)
  data.usage[STAMP]={...usage,partial:true}
  assert.equal(focusDay(data,STAMP).score,null)
  assert.equal(focusSleepPairs(data,[STAMP]).length,0)
  data.usage[STAMP]={...usage,minutes:45}
  assert.equal(focusDay(data,STAMP).score,null)
})
test('known overlapping focus sessions have no score and an exact duplicate cannot double a receipt',()=>{
  const data=emptyData()
  data.usage[STAMP]={source:'device',minutes:12,apps:[{name:'Clips',minutes:12,pkg:'org.clips'}]}
  data.appLabels={'pkg:org.clips':'distracted'}
  const session={minutes:20,day:STAMP,finished:Date.parse(STAMP+'T11:20:00')}
  data.sessions=[session,{...session}]
  assert.equal(focusDay(data,STAMP).focusedMinutes,20)
  data.sessions=[session,{...session,finished:session.finished+60000}]
  assert.equal(focusDay(data,STAMP).score,null)
})
