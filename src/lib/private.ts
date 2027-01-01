import { localDate, dateOf } from './dates.ts'
// This record is deliberately separate from both local journals, from chat
// and from the export path. Cryptographic operations use Web Crypto only.
export const privateKey = 'daybloom.v1.private'
export const feelings = [
  'Sleep',
  'Mood',
  'Focus',
  'Relationships',
  'Physical discomfort',
  'No clear impact',
] as const
export const kinds = ['Urge passed', 'Watched', 'No urge', 'Other'] as const
export interface Reflection {
  day: string
  kind: (typeof kinds)[number]
  effects: (typeof feelings)[number][]
  note: string
}
export type Vault = { version: 1; salt: string; iv: string; encrypted: string }
export type Session = { key: CryptoKey; salt: string; entries: Reflection[] }
const encoder = new TextEncoder()
function encode(bytes: Uint8Array) {
  let result = ''
  for (let i = 0; i < bytes.byteLength; i += 4096)
    result += String.fromCharCode(...bytes.subarray(i, i + 4096))
  return btoa(result)
}
function decode(s: string) {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
async function derive(password: string, salt: string) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, [
    'deriveKey',
  ])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: decode(salt), iterations: 600000 },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function newSession(password: string): Promise<Session> {
  if (password.trim().length < 10 || password.length > 256) throw new Error('Choose at least 10 characters.')
  const salt = encode(crypto.getRandomValues(new Uint8Array(16)))
  return { key: await derive(password, salt), salt, entries: [] }
}
export async function seal(session: Session): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const blob = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    session.key,
    encoder.encode(JSON.stringify(session.entries)),
  )
  return JSON.stringify({
    version: 1,
    salt: session.salt,
    iv: encode(iv),
    encrypted: encode(new Uint8Array(blob)),
  } satisfies Vault)
}
export async function unlock(password: string, source: string): Promise<Session> {
  const vault = JSON.parse(source) as Vault
  if (
    !vault ||
    vault.version !== 1 ||
    typeof vault.salt !== 'string' ||
    typeof vault.iv !== 'string' ||
    typeof vault.encrypted !== 'string' ||
    decode(vault.salt).length !== 16 ||
    decode(vault.iv).length !== 12
  )
    throw new Error('Invalid record')
  const key = await derive(password, vault.salt)
  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: decode(vault.iv) },
    key,
    decode(vault.encrypted),
  )
  const entries = JSON.parse(new TextDecoder().decode(raw)) as Reflection[]
  if (
    !Array.isArray(entries) ||
    !entries.every(
      (e) =>
        e &&
        typeof e.day === 'string' &&
        localDate(dateOf(e.day)) === e.day &&
        kinds.includes(e.kind) &&
        Array.isArray(e.effects) &&
        e.effects.every((x) => feelings.includes(x)) &&
        typeof e.note === 'string' &&
        e.note.length <= 500,
    )
  )
    throw new Error('Invalid check-in')
  return { key, salt: vault.salt, entries }
}
