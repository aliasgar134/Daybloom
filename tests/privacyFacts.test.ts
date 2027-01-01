// Audit tests: the privacy wording must match the manifest and the source code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { healthPermissionFacts, phonePermissionFacts, offlineFacts } from '../src/lib/privacyFacts.ts'

const manifest = readFileSync(new URL('../android/AndroidManifest.xml', import.meta.url), 'utf8')
const declared = [...manifest.matchAll(/<uses-permission android:name="android\.permission\.(?:health\.)?([A-Z_]+)"/g)].map((m) => m[1])

test('every declared Health Connect permission is explained, and nothing is explained that is not declared', () => {
  const health = declared.filter((p) => p.startsWith('READ_'))
  const facts = healthPermissionFacts.map((f) => f.id)
  assert.deepEqual([...facts].sort(), [...health].sort())
})

test('every declared phone permission is explained', () => {
  const phone = declared.filter((p) => !p.startsWith('READ_'))
  assert.deepEqual(phone.sort(), phonePermissionFacts.map((f) => f.id).sort())
})

test('no network, microphone or ad-ID permission is declared', () => {
  for (const banned of ['INTERNET', 'ACCESS_NETWORK_STATE', 'RECORD_AUDIO', 'ACCESS_FINE_LOCATION', 'ACCESS_COARSE_LOCATION', 'AD_ID', 'READ_CONTACTS', 'CAMERA']) {
    assert.ok(!declared.includes(banned), banned + ' must not be declared')
  }
  assert.ok(!/android:name="android\.permission\.INTERNET"/.test(manifest))
})

test('backup and cleartext are off in the manifest, as the privacy page says', () => {
  assert.match(manifest, /android:allowBackup="false"/)
  assert.match(manifest, /android:usesCleartextTraffic="false"/)
  assert.equal(offlineFacts.allowBackupOff && offlineFacts.cleartextOff, true)
})

// Walk src/ and collect every file that is shipped (not tests, not data).
function shipped(dir: string, out: string[] = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) shipped(p, out)
    else if (/\.(ts|tsx)$/.test(name)) out.push(p)
  }
  return out
}

test('the app source makes no network request: no fetch, XHR, WebSocket, beacon or remote import', () => {
  const files = shipped(new URL('../src', import.meta.url).pathname)
  const hits: string[] = []
  for (const f of files) {
    const text = readFileSync(f, 'utf8')
    for (const re of [/\bfetch\s*\(/, /XMLHttpRequest/, /\bWebSocket\b/, /sendBeacon/, /\bEventSource\b/, /import\(\s*['"]https?:/, /<script[^>]+src=["']https?:/i]) {
      if (re.test(text)) hits.push(f + ' ' + re)
    }
  }
  assert.deepEqual(hits, [])
})

test('the Android shell opens no network connection', () => {
  const javaDir = new URL('../android/src/app/daybloom/', import.meta.url).pathname
  const hits = readdirSync(javaDir)
    .filter((n) => n.endsWith('.java'))
    .filter((n) => /HttpURLConnection|openConnection|java\.net\.Socket|OkHttp|URL\(/.test(readFileSync(join(javaDir, n), 'utf8')))
  assert.deepEqual(hits, [])
})

test('the app never requests the accessibility service or device admin', () => {
  assert.ok(!/BIND_ACCESSIBILITY_SERVICE|BIND_DEVICE_ADMIN|accessibility-service|device-admin/.test(manifest))
})

test('the Android health rationale names every Health Connect type, not a subset', () => {
  const java = readFileSync('android/src/app/daybloom/PrivacyActivity.java', 'utf8')
  assert.equal(java.includes('steps, sleep and hydration'), false, 'stale, incomplete wording is back')
  const words = ['steps', 'distance', 'active', 'total calories', 'sleep', 'hydration', 'heart rate',
    'resting heart rate', 'heart-rate variability', 'blood oxygen', 'exercise']
  for (const w of words) assert.ok(java.toLowerCase().includes(w), `missing "${w}" in PrivacyActivity.java`)
  assert.equal(healthPermissionFacts.length, 11)
})
