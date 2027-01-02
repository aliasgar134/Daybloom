// A transparent focus score and paired correlations. Nothing here is a health claim.
//
// Focus score for one day, 0 to 100:
//   100 × focused minutes ÷ (focused minutes + distracted minutes)
// - focused minutes: focus sessions you logged that day.
// - distracted minutes: minutes of apps you labelled "distracted" that day.
// The score is unknown (null) when either side is unknown, when no labels exist, or
// when both sides are zero. Unknown is never turned into a number.
//
// Correlation: Pearson r between two sets of paired days. Needs at least 7 paired
// days. It describes association only, not cause, and uses the same day only.
import type { Data, Usage } from './model.ts'
import { labelOf, labelTotals } from './appLabels.ts'
import {sameApp} from './limits.ts'
import {localDate} from './dates.ts'

export const minPairedDays = 7

export type FocusDay = {
  stamp: string
  focusedMinutes: number
  distractedMinutes: number | null
  score: number | null
  // Why the score is unknown, for the screen text.
  reason?: 'no-labels' | 'no-phone-data' | 'no-focus-and-no-distraction' | 'partial' | 'overlap' | 'no-session'
}

export function focusDay(data: Data, stamp: string): FocusDay {
  // Sessions have a completion and a duration, not a continuous history of
  // pauses. Only use comparable local completion dates to detect conflicts.
  let focusedMinutes=0, latest=-Infinity, conflict=false
  const ids=new Set<string>()
  const sessions=data.sessions.filter(s=>s.day===stamp && Number.isFinite(s.minutes)&&s.minutes>0)
    .sort((a,b)=>a.finished-b.finished)
  for(const s of sessions) {
    const id=s.finished+'|'+s.minutes+'|'+(s.taskId??'')
    if(ids.has(id))continue
    ids.add(id)
    if(Number.isSafeInteger(s.finished) && localDate(new Date(s.finished))===stamp){
      if(s.finished-s.minutes*60000<latest) conflict=true
      latest=s.finished
    }
    focusedMinutes+=s.minutes
  }
  const usage: Usage | undefined = data.usage[stamp]
  const missing=(reason:FocusDay['reason']):FocusDay=>({stamp,focusedMinutes,distractedMinutes:null,score:null,reason})
  if (!usage) return missing('no-phone-data')
  if(usage.partial || (usage.source==='device' && usage.apps.length>=40))return missing('partial')
  if(conflict || usage.apps.reduce((sum,r)=>sum+r.minutes,0)>usage.minutes)return missing('overlap')
  const labels = data.appLabels ?? {}
  const essential=data.limits.filter(l=>l.essential)
  const apps=usage.apps.filter(app=>!essential.some(l=>sameApp(l,app)))
  if(!apps.some(app=>labelOf(labels,app)))return missing('no-labels')
  const distractedMinutes=labelTotals({...usage,apps},labels).distracted
  if(!sessions.length && distractedMinutes>0)return {stamp,focusedMinutes,distractedMinutes,score:null,reason:'no-session'}
  const total = focusedMinutes + distractedMinutes
  if (total === 0) return { stamp, focusedMinutes, distractedMinutes, score: null, reason: 'no-focus-and-no-distraction' }
  return { stamp, focusedMinutes, distractedMinutes, score: Math.round((100 * focusedMinutes) / total) }
}

export type Pair = { x: number; y: number }
export type Correlation =
  | { status: 'insufficient'; n: number; need: number }
  | { status: 'flat'; n: number }
  | { status: 'ok'; n: number; r: number; strength: 'weak' | 'moderate' | 'strong'; direction: 'positive' | 'negative' | 'none' }

/** Pearson r for paired values. Never returns a value for too few or flat data. */
export function correlate(pairs: Pair[]): Correlation {
  const clean = pairs.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y))
  const n = clean.length
  if (n < minPairedDays) return { status: 'insufficient', n, need: minPairedDays }
  const mx = clean.reduce((s, p) => s + p.x, 0) / n
  const my = clean.reduce((s, p) => s + p.y, 0) / n
  let sxy = 0
  let sxx = 0
  let syy = 0
  for (const p of clean) {
    sxy += (p.x - mx) * (p.y - my)
    sxx += (p.x - mx) ** 2
    syy += (p.y - my) ** 2
  }
  if (sxx === 0 || syy === 0) return { status: 'flat', n }
  const r = sxy / Math.sqrt(sxx * syy)
  const size = Math.abs(r)
  const strength = size < 0.3 ? 'weak' : size < 0.6 ? 'moderate' : 'strong'
  const direction = Math.abs(r) < 0.05 ? 'none' : r > 0 ? 'positive' : 'negative'
  return { status: 'ok', n, r: Math.round(r * 100) / 100, strength, direction }
}

/** Days where both focus score and sleep are known. Same-day pairs only. */
export function focusSleepPairs(data: Data, stamps: string[]): Pair[] {
  const pairs: Pair[] = []
  for (const stamp of new Set(stamps)) {
    const f = focusDay(data, stamp)
    const sleep = data.health[stamp]?.sleep
    if (f.score !== null && data.usage[stamp]?.source!=='sample' && typeof sleep === 'number' && sleep > 0) pairs.push({ x: sleep, y: f.score })
  }
  return pairs
}

/** Plain text for a correlation. States the sample and that this is not a cause. */
export function describeCorrelation(c: Correlation, label: string) {
  if (c.status === 'insufficient')
    return `Not enough paired days yet for ${label}: ${c.n} of the ${c.need} needed. Keep logging both to see a pattern.`
  if (c.status === 'flat') return `${label}: ${c.n} paired days, but one side did not change, so no pattern can be read.`
  const dir = c.direction === 'none' ? 'no clear direction' : c.direction === 'positive' ? 'rise together' : 'move in opposite directions'
  return `${label}: ${c.strength} association (r = ${c.r}), ${dir}, over ${c.n} paired days. This is association only. It does not show that one causes the other.`
}
