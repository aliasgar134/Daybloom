// Checks a user-picked habit cover photo before it is stored. Only PNG, JPEG
// and WebP are accepted, judged by their file signature rather than the file
// name. SVG is refused because it can carry scripts. Nothing is uploaded.
import { habitCoverMaxChars } from './growth.ts'

export const MAX_COVER_FILE_BYTES = Math.floor(((habitCoverMaxChars - 64) * 3) / 4 / 1.05)

export type CoverKind = 'png' | 'jpeg' | 'webp'

export function imageKindOf(bytes: Uint8Array): CoverKind | null {
  const b = bytes
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'png'
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'webp'
  return null
}

const mime: Record<CoverKind, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' }

/** Turns picked file bytes into a data URL, or says why it cannot be used. */
export function coverDataUrl(bytes: Uint8Array): { ok: true; src: string } | { ok: false; reason: string } {
  if (bytes.length === 0) return { ok: false, reason: 'That file is empty.' }
  if (bytes.length > MAX_COVER_FILE_BYTES) return { ok: false, reason: 'Choose an image under about 250 KB.' }
  const kind = imageKindOf(bytes)
  if (!kind) return { ok: false, reason: 'Choose a PNG, JPEG or WebP image. SVG files are not accepted.' }
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  const src = `data:${mime[kind]};base64,${btoa(binary)}`
  if (src.length > habitCoverMaxChars) return { ok: false, reason: 'Choose an image under about 250 KB.' }
  return { ok: true, src }
}
