import test from 'node:test'
import assert from 'node:assert/strict'
import { csvToWearableRecords } from '../src/lib/healthCsv.ts'
import { validWearables } from '../src/lib/life.ts'

test('native WebView strings are decoded and a grant is never inferred from an empty array or broken bridge', async () => {
  let permissions = '[]'
  let support = '{"nudge":false,"block":false}'
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window')
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: {
      Daybloom: {
        healthSupported: () => true,
        healthPermissions: () => permissions,
        limitSupport: () => support,
      },
    },
  })
  try {
    const { healthConnect, limitSupport } = await import('../src/lib/device.ts')
    assert.deepEqual(healthConnect?.permissions(), [])
    assert.deepEqual(limitSupport(), { nudge: false, block: false })
    permissions = '["SLEEP","UNRECOGNISED","SLEEP","HEART_RATE",3]'
    assert.deepEqual(healthConnect?.permissions(), ['SLEEP', 'HEART_RATE'])
    permissions = '["SLEEP"'
    assert.deepEqual(healthConnect?.permissions(), [])
    support = 'bad'
    assert.deepEqual(limitSupport(), { nudge: false, block: false })
    support = '{"nudge":true,"block":"yes"}'
    assert.deepEqual(limitSupport(), { nudge: true, block: false })
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous)
    else Reflect.deleteProperty(globalThis, 'window')
  }
})

test('metric units come from the column, including short distances and zero, never from the magnitude', () => {
  const { records } = csvToWearableRecords('date,distance (m),steps\n2026-12-20,100,0')
  assert.equal(records[0].value, 100)
  assert.equal(records[0].unit, 'm')
  assert.equal(records[1].value, 0)
  assert.equal(records[1].end, undefined)
  const km = csvToWearableRecords('date,distance (km)\n2026-12-20,1.2').records[0]
  assert.equal(km.value, 1.2)
  assert.equal(km.unit, 'km')
})

test('untrusted CSV cannot manufacture days, decimal step counts, units or values from formulas', () => {
  const text =
    'day,steps,distance (m),heart rate,spo2 (%),weight (kg)\n2026-02-30,20,,,,\n2026-02-28,2.4,=33,999,104,-3\n2026-03-01,"1,234",50,65,98,\n2026-03-02,"1,25",,0x2,,\n2026-04-01,"34'
  const report = csvToWearableRecords(text)
  assert.deepEqual(
    report.records.map((r) => [r.day, r.value]),
    [
      ['2026-03-01', 1234],
      ['2026-03-01', 50],
      ['2026-03-01', 65],
      ['2026-03-01', 98],
    ],
  )
  assert.ok(report.skipped >= 4)
  assert.equal(validWearables({ connections: [], records: report.records, enabled: true }), true)
  assert.ok(csvToWearableRecords('day,steps,step count\n2026-12-01,1,700').error)
  assert.ok(csvToWearableRecords('day,distance\n2026-12-01,10').error)
  assert.ok(csvToWearableRecords('day,steps\n2026-12-01,0\n'.repeat(150000)).error)
})

test('repeated daily totals share one stable id, reordered columns do not change identity and conflicts are held', () => {
  const file = csvToWearableRecords('day,steps,heart rate\n2026-12-01,4400,67\n2026-12-01,4400,65')
  assert.equal(file.records.length, 1)
  const again = csvToWearableRecords('heart rate,steps,day\n67,4400,2026-12-01')
  assert.equal(file.records[0].id, again.records.find((r) => r.metric === 'steps')?.id)
  assert.equal(file.records[0].value, 4400)
  assert.ok(file.skipped > 0)
})

test('each HealthReader grant and evidence key is the actual manifest suffix consumed by Devices', async () => {
  const { readFileSync } = await import('node:fs')
  const { healthPermissionFacts } = await import('../src/lib/privacyFacts.ts')
  const reader = readFileSync(
    new URL('../android/src/app/daybloom/HealthReader.java', import.meta.url),
    'utf8',
  )
  const keys = Array.from(reader.matchAll(/\b([A-Z_]+)\(HealthPermissions.READ_([A-Z_]+)\)/g))
  assert.deepEqual(keys.map((m) => m[2]).sort(), healthPermissionFacts.map((f) => f.id.slice(5)).sort())
  for (const [, wire, permission] of keys) assert.equal(wire, permission)
})

test('usage sync protects a newer device read, a complete day and explicit manual history from gaps',async()=>{
  const {mergeUsage}=await import('../src/lib/device.ts')
  const {emptyData}=await import('../src/lib/model.ts')
  const day='2026-09-19'
  const journal=emptyData()
  const known={source:'device' as const,updatedAt:Date.parse(day+'T13:00:00'),minutes:27,apps:[],partial:false}
  journal.usage[day]=known
  assert.equal(mergeUsage(journal,{[day]:{...known,updatedAt:known.updatedAt-4000,minutes:15}}).usage[day],known)
  assert.equal(mergeUsage(journal,{[day]:{...known,partial:true,updatedAt:known.updatedAt+1000,minutes:12}}).usage[day],known)
  const manual={source:'manual' as const,minutes:52,apps:[]}
  journal.usage[day]=manual
  assert.equal(mergeUsage(journal,{[day]:{...known,partial:true}}).usage[day],manual)
})
test('the typed background payload keeps opens, hourly caps and essentials without app labels',async()=>{
  const {limitWatchPayload}=await import('../src/lib/device.ts')
  const data=limitWatchPayload([
    {id:'a',name:'Maps',pkg:'org.example.map',minutes:0,essential:true,hourMinutes:10,opens:5},
    {id:'b',name:'Private',minutes:1},
    {id:'c',name:'Reader',pkg:'org.example.reader',minutes:0},
  ])
  assert.equal(data.length,2)
  assert.equal(data[0].opens,5)
  assert.equal(data[0].hourMinutes,10)
  assert.equal(data[0].essential,true)
  assert.equal(Object.hasOwn(data[0],'name'),false)
  assert.equal(data[1].hourMinutes,0)
  assert.equal(data[1].opens,0)
})
