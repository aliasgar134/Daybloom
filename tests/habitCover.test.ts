import { test } from 'node:test'
import assert from 'node:assert/strict'
import { coverDataUrl, imageKindOf, MAX_COVER_FILE_BYTES } from '../src/lib/habitCover.ts'
import { validCover, habitCoverMaxChars } from '../src/lib/growth.ts'

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])
const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0])
const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')

test('signatures decide the type, not the name', () => {
  assert.equal(imageKindOf(png), 'png')
  assert.equal(imageKindOf(jpg), 'jpeg')
  assert.equal(imageKindOf(webp), 'webp')
  assert.equal(imageKindOf(svg), null)
  assert.equal(imageKindOf(new Uint8Array([0x89, 0x50])), null)
})

test('SVG, empty and oversize files are refused with a reason', () => {
  const s = coverDataUrl(svg)
  assert.equal(s.ok, false)
  assert.match(s.ok ? '' : s.reason, /SVG/)
  assert.equal(coverDataUrl(new Uint8Array(0)).ok, false)
  const big = new Uint8Array(MAX_COVER_FILE_BYTES + 1)
  big.set(png)
  assert.equal(coverDataUrl(big).ok, false)
})

test('a valid PNG becomes a data URL that the validator accepts', () => {
  const r = coverDataUrl(png)
  assert.ok(r.ok)
  assert.match(r.src, /^data:image\/png;base64,/)
  assert.ok(r.src.length <= habitCoverMaxChars)
  assert.equal(validCover({ kind: 'photo', src: r.src }), true)
})

test('validCover rejects unknown art, script URLs and svg data', () => {
  assert.equal(validCover({ kind: 'art', id: 'dawn' }), true)
  assert.equal(validCover({ kind: 'art', id: 'remote-logo' }), false)
  assert.equal(validCover({ kind: 'photo', src: 'javascript:alert(1)' }), false)
  assert.equal(validCover({ kind: 'photo', src: 'data:image/svg+xml;base64,PHN2Zz4=' }), false)
  assert.equal(validCover({ kind: 'photo', src: 'https://example.com/a.png' }), false)
})
