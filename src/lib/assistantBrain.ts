// The single Bloom brain. One text layer parses free speech or typing into a
// validated, reviewable plan. Deterministic code applies the plan, records a
// receipt and can undo it. A language model never mutates records directly.
import { dateOf, offset, localDate, minsOf } from './dates.ts'
import { makeTask, newId, type Category, type Data } from './model.ts'
import { logFood, mealNow, type Food, type Meal, type MealEntry } from './food.ts'
import { spendKinds, type MoneyEntry, type SpendKind } from './money.ts'
import { logHabit } from './growth.ts'
import { parseFoodItems } from './nutrition.ts'
import type { ActionReceipt, LifeData, SleepRecord, UrgeEvent } from './life.ts'

export type SearchFoods = (query: string) => Food[]

export type DraftKind =
  | 'task'
  | 'food'
  | 'expense'
  | 'income'
  | 'sleep'
  | 'habit-done'
  | 'focus'
  | 'note'
  | 'checkin'
  | 'urge'

export type FoodItem = { foodId: string; foodName: string; grams: number; quantity: number; unit: string }

export type DraftEvent = {
  kind: DraftKind
  label: string
  day?: string
  time?: string
  minutes?: number
  duration?: number
  amount?: number
  title?: string
  category?: Category
  entryKind?: 'expense' | 'income'
  spendKind?: SpendKind | 'Income'
  meal?: Meal
  foodName?: string
  foodItems?: FoodItem[]
  habitId?: string
  habitValue?: number
  noteBody?: string
  slot?: 'morning' | 'evening'
  mood?: number
  energy?: number
  urgeIntensity?: number
  resisted?: boolean
  trigger?: string
  uncertain?: boolean
  question?: string
  // A portion or a time that the sentence did not make clear. The event is only
  // saved after the user picks a real one; no default is assumed.
  portionOptions?: FoodItem[]
  timeCandidate?: string
  // The plan this event belongs to, stamped by resolvePlan.
  planId?: string
  ambiguousTime?: boolean
  timeOptions?: string[]
}

export type BloomPlan = {
  summary: string
  events: DraftEvent[]
  questions: string[]
  conflicts: string[]
  // Stable id of this reviewed plan, derived from the sentence and the day.
  // Re-parsing the same sentence gives the same id; editing it gives a new one.
  planId?: string
  confidence: 'high' | 'medium' | 'low'
}

export const emptyPlan = (): BloomPlan => ({
  summary: '',
  events: [],
  questions: [],
  conflicts: [],
  confidence: 'low',
})

const weekdayNames = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']

const numberWords: Record<string, string> = {
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8',
  nine: '9', ten: '10', eleven: '11', twelve: '12', thirteen: '13', fourteen: '14', fifteen: '15',
  sixteen: '16', seventeen: '17', eighteen: '18', nineteen: '19', twenty: '20', thirty: '30',
  forty: '40', fifty: '50', sixty: '60', seventy: '70', eighty: '80', ninety: '90',
}
// Spoken numbers become digits before parsing. The transcript keeps the
// original wording, so nothing the user said is lost.
export function normalizeNumbers(text: string) {
  return text
    .replace(/\bhalf an hour\b/gi, '30 minutes')
    .replace(/\ban hour and a half\b/gi, '90 minutes')
    .replace(/\ban hour\b/gi, '1 hour')
    .replace(/\b(a|one) and a half hours?\b/gi, '90 minutes')
    .replace(/\b(\w+)\s+minutes?\b/gi, (word, w) => (numberWords[w.toLowerCase()] !== undefined ? `${numberWords[w.toLowerCase()]} minutes` : word))
    .replace(/\b(\w+)\s+hours?\b/gi, (word, w) => (numberWords[w.toLowerCase()] !== undefined ? `${numberWords[w.toLowerCase()]} hours` : word))
    .replace(/\b(?:at|around|by)\s+(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/gi, (_m, w) => 'at ' + numberWords[w.toLowerCase()])
    .replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\b/gi, (m, w) => numberWords[w.toLowerCase()] ?? m)
}

export function parseDayToken(token: string | undefined, fallback: string) {
  if (!token) return fallback
  const t = token.toLowerCase().trim().replace(/^on\s+/, '')
  if (t === 'today' || t === 'tonight' || t.startsWith('this ')) return fallback
  if (t === 'tomorrow') return offset(fallback, 1)
  if (t === 'yesterday') return offset(fallback, -1)
  if (t.includes('day after tomorrow')) return offset(fallback, 2)
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t
  const next = t.replace(/^next\s+/, '')
  const idx = weekdayNames.findIndex((n) => n === next || n.startsWith(next) || next.startsWith(n.slice(0, 3)))
  if (idx >= 0) {
    const todayIdx = dateOf(fallback).getDay()
    let diff = (idx - todayIdx + 7) % 7
    if (diff === 0) diff = 7
    return offset(fallback, diff)
  }
  return fallback
}

const monthNames = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const monthRx = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)'
// "3 jan", "3rd january", "jan 3", "january 3rd". Year defaults to the year of today.
// Numeric forms such as 3/1 are not read: they could be day-first or month-first.
export function explicitDate(text: string, today: string): { day: string; span: string } | undefined {
  const a = text.match(new RegExp('\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?' + monthRx + '\\b(?:\\s+(\\d{4}))?', 'i'))
  const b = text.match(new RegExp('\\b' + monthRx + '\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?:,?\\s+(\\d{4}))?', 'i'))
  const m = a ?? b
  if (!m) return undefined
  const dayNum = Number(a ? m[1] : m[2])
  const monName = (a ? m[2] : m[1]).slice(0, 3).toLowerCase()
  const month = monthNames.indexOf(monName) + 1
  const year = Number((a ? m[3] : m[3]) || today.slice(0, 4))
  if (!month || dayNum < 1 || dayNum > 31) return undefined
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`
  // Reject 31 Feb and similar: the round trip must give the same date back.
  if (dateOf(iso).getDate() !== dayNum) return undefined
  return { day: iso, span: m[0] }
}

export function parseTimeToken(hour: string, minute: string | undefined, ampm: string | undefined, hint?: string) {
  let h = Number(hour)
  const m = minute ? minute.padStart(2, '0') : '00'
  const ap = ampm?.toLowerCase()
  if (ap === 'pm' && h < 12) h += 12
  if (ap === 'am' && h === 12) h = 0
  if (!ap && hint === 'evening' && h < 12) h += 12
  if (h < 0 || h > 23) return undefined
  return String(h).padStart(2, '0') + ':' + m
}

export function parseClock(phrase: string, hint?: string) {
  const m = phrase.match(/\b(?:at\s+|around\s+|by\s+|@\s*)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a\.m\.|p\.m\.)?\b/i)
  if (!m) return undefined
  if (m.index && /(minutes?|mins?)\s*$/i.test(phrase.slice(Math.max(0, m.index - 12), m.index))) return undefined
  if (!m[2] && !m[3] && hint === 'loose') return undefined
  return parseTimeToken(m[1], m[2], m[3]?.replace(/\./g, ''), hint)
}

export function parseDurationMinutes(phrase: string): number | undefined {
  const hours = phrase.match(/\b(\d{1,2}(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i)
  const mins = phrase.match(/\b(\d{1,3})\s*(?:minutes?|mins?|m)\b/i)
  let total = 0
  if (hours) total += Math.round(Number(hours[1]) * 60)
  if (mins) total += Number(mins[1])
  return total > 0 ? total : undefined
}

// Deterministic amount parsing: the first number that is not a time or a duration.
export function parseAmount(phrase: string): number | undefined {
  const cleaned = phrase
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\b\d{1,2}(?::[0-5]\d)?\s*(am|pm)\b/gi, '')
    .replace(/\b\d{1,3}\s*(?:minutes?|mins?|m)\b/gi, '')
    .replace(/\b\d{1,2}\s*(?:hours?|hrs?|h)\b/gi, '')
  const m =
    cleaned.match(/(?:₹|rs\.?\s*|inr\s*)(\d+(?:\.\d{1,2})?)/i) ||
    cleaned.match(/\b(\d+(?:\.\d{1,2})?)\s*(?:rupees|rs|rupaye|bucks)\b/i) ||
    cleaned.match(/\b(\d+(?:\.\d{1,2})?)\b/)
  if (!m) return undefined
  const value = Number(m[1])
  return Number.isFinite(value) && value > 0 ? Math.round(value * 100) : undefined
}

const splitRx =
  /\s*(?:[.;]\s+|,\s*(?=[^,]*?\b(?:ate|had|drank|spent|paid|bought|studied|slept|woke|want to|plan to|need to|did|felt|will|read|logged|walked|received|got|remind|reminded|study|call|email|send|buy|book|finish|complete|submit|attend|meet|revise|practi[cs]e|prepare|write|work|review|visit|go|clean|wash|fix)\b)|\s+(?:and then|and i|then)\s+|\s+and\s+(?=\d*\s*(?:i\s+)?(?:ate|had|drank|spent|paid|bought|studied|slept|woke|want|plan|need|did|felt|will|read|log|walk|run|receive|get|work|study|call|send|buy|finish|complete|prepare|write|submit|make|do|go|check|review|revise|practise|practice|attend|meet|fix|clean|watch|learn|exercise|meditate|start|begin)\b))/i
export function clauseSplit(text: string): string[] {
  const parts = text
    .split(splitRx)
    .map((p) => p.replace(/^and\s+/i, '').trim())
    .filter(Boolean)
  return parts.length ? parts : [text.trim()]
}

export function parsePlan(input: string, today: string): BloomPlan {
  const original = normalizeNumbers(input.trim())
  const events: DraftEvent[] = []
  const questions: string[] = []
  const conflicts: string[] = []
  if (!original)
    return { summary: 'Nothing was said yet.', events, questions, conflicts, confidence: 'low', planId: planIdFor(input, today) }
  const lower = original.toLowerCase()
  const dayMatch = original.match(
    /\b(?:on\s+)?(the day after tomorrow|day after tomorrow|tomorrow|today|tonight|yesterday|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d{4}-\d{2}-\d{2})\b/i,
  )
  // A day word sets the default only when it is in the opening clause ("tomorrow I
  // want to study and work"). Otherwise it must not leak backwards: in "spent 150 on
  // lunch, study physics tomorrow" the lunch is today, not tomorrow.
  const openingClause = clauseSplit(original)[0] ?? ''
  const openingDay = dayMatch && openingClause.includes(dayMatch[0]) ? dayMatch : undefined
  const globalDay = parseDayToken(openingDay?.[1], today)
  const isFuture =
    /\btomorrow\b|\bwant to\b|\bplan to\b|\bgoing to\b|\bi will\b|\bneed to\b|\bhave to\b/.test(lower)

  // Wake-up time
  const woke = lower.match(/\bwoke(?:\s+up)?\s+(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?/)
  if (woke) {
    const time = parseTimeToken(woke[1], woke[2], woke[3] || 'am')
    if (time) events.push({ kind: 'checkin', label: `Woke up at ${time}`, day: globalDay, slot: 'morning', time })
  }

  // A day token stays in force for the rest of that sentence: "tomorrow I want
  // to study and work on the website" puts both tasks tomorrow. clauseSplit
  // strips conjunctions, so carry the last explicit day token forward within
  // the same original message.
  let carriedDay: string | undefined
  for (const rawClause of clauseSplit(original)) {
    const clause = rawClause.replace(/^(?:i|then|also)\s+/i, '').trim()
    if (!clause) continue
    const c = clause.toLowerCase()
    const dayInClause = clause.match(
      /\b(the day after tomorrow|day after tomorrow|tomorrow|today|tonight|yesterday|next\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d{4}-\d{2}-\d{2})\b/i,
    )
    // A day token inside a clause is relative to today, never to the
    // message-level day (otherwise "tomorrow" would move twice). A written date
    // such as "3 jan" wins over the relative words.
    const written = explicitDate(clause, today)
    const day = written ? written.day : dayInClause ? parseDayToken(dayInClause[1], today) : (carriedDay ?? globalDay)
    if (dayInClause || written) carriedDay = day

    // 1. Urge / setback
    if (/\b(urges?|cravings?|cravings?|tempted|temptation|relapsed?|slipped)\b/.test(c)) {
      const resisted = !/\b(relapse|relapsed|slipped|gave in|gave up)\b/.test(c)
      const intensityMatch = c.match(/\b([1-5])\s*(?:\/5|out of 5)?\b/)
      events.push({
        kind: 'urge',
        label: resisted ? 'Urge resisted' : 'Setback logged',
        day: globalDay,
        time: parseClock(clause),
        urgeIntensity: intensityMatch ? Number(intensityMatch[1]) : 3,
        resisted,
        trigger: c.match(/\b(?:trigger(?:ed)?(?: by)?|because of|when)\s+([a-z ]{3,40})/)?.[1]?.trim(),
      })
      continue
    }

    // Habit completion ("I walked for 30 minutes", "finished my reading habit")
    const habitDone = /^(?:i\s+)?(?:did|completed|finished|done with|ticked|checked off|practi[sc]ed|walked|ran|meditated|stretched)\b/.test(c)
      ? c.match(/\b(?:did|completed|finished|done with|ticked|checked off|practi[sc]ed|walked|ran|meditated|stretched)\b\s*(.*)/)
      : null
    if (habitDone && !isFuture && !/\b(ate|spent|paid|bought|studied|slept|woke)\b/.test(c)) {
      // "walked for 30 minutes and feel great": the feeling is its own clause.
      // Split the mood tail off so it is not read as part of the habit name.
      const tail = clause.split(/\b(?:and|but)\s+(?=(?:i\s+)?(?:feel|felt|am|was|mood|had)\b)/i)
      const action = tail[0]
      if (tail.length > 1) {
        const rest = tail.slice(1).join(' ')
        const mood = rest.match(/\b(?:feel|felt|feeling|am|was)\s+(great|good|okay|ok|fine|low|rough|bad|happy|sad|tired|stressed|anxious)\b/i)
        if (mood) {
          const value =
            { great: 5, happy: 5, good: 4, okay: 3, ok: 3, fine: 3, low: 2, bad: 2, sad: 2, rough: 1, stressed: 2, tired: 2, anxious: 2 }[
              mood[1].toLowerCase()
            ] ?? 3
          events.push({ kind: 'checkin', label: `Mood: ${mood[1].toLowerCase()}`, day, slot: 'morning', mood: value })
        }
      }
      const title = ((action.match(/\b(?:did|completed|finished|done with|ticked|checked off|practi[sc]ed|walked|ran|meditated|stretched)\b\s*(.*)/)?.[1]) || action)
        .replace(/\bfor \d+\s*(minutes?|mins?|m|hours?|h|hrs?)\b/i, '')
        .trim()
      const actionName = title || action
      events.push({ kind: 'habit-done', label: actionName, day, title: actionName, minutes: parseDurationMinutes(clause) })
      continue
    }

    // 2. Money
    const spendMatch = c.match(/\b(?:spent|paid|bought|purchased?|cost me|gave)\b\s*(.*)/)
    const incomeMatch = c.match(/\b(?:received|got|earned|allowance|salary|refund|cashback|paid me)\b\s*(.*)/)
    if (spendMatch || incomeMatch) {
      const income = !!incomeMatch && !spendMatch
      const rest = (income ? incomeMatch![1] : spendMatch![1]) || clause
      const amount = parseAmount(rest) ?? parseAmount(clause)
      const note = (written ? rest.replace(written.span, ' ') : rest)
        .replace(/(?:₹|rs\.?\s*|inr\s*)?\d+(?:\.\d{1,2})?\s*(?:rupees|rs|rupaye|bucks)?/i, '')
        .replace(/\b(on|for|to|at|from)\b/gi, ' ')
        .replace(/\s+/g, ' ')
        .trim()
      if (amount === undefined) {
        questions.push(`How much did you ${income ? 'receive' : 'spend'}?`)
        events.push({ kind: income ? 'income' : 'expense', label: clause, day, uncertain: true, question: 'amount' })
      } else {
        const kind = income ? 'Income' : classifySpend(note || clause)
        events.push({
          kind: income ? 'income' : 'expense',
          label: `${income ? '+' : '−'}₹${amount / 100}${note ? ' · ' + note : ''}`,
          day,
          amount,
          entryKind: income ? 'income' : 'expense',
          spendKind: kind,
          title: note || (income ? 'Income' : 'Expense'),
        })
      }
      continue
    }

    // 3. Food
    const foodMatch = c.match(/\b(?:ate|eat|had|drank|drink|log|logged)\s+(.+)/)
    if (foodMatch) {
      const phrase = foodMatch[1]
        .replace(/\bfor (breakfast|lunch|dinner|a snack|snack)\b/gi, '')
        .replace(/\bin the (morning|evening|afternoon)\b/gi, '')
        .replace(/\bin (breakfast|lunch|dinner)\b/gi, '')
        .trim()
      const mealHint: Meal | undefined = /\bbreakfast\b/.test(c)
        ? 'Breakfast'
        : /\blunch\b/.test(c)
          ? 'Lunch'
          : /\bdinner\b/.test(c)
            ? 'Dinner'
            : /\b(snack|evening)\b/.test(c)
              ? 'Snack'
              : undefined
      events.push({
        kind: 'food',
        label: phrase,
        day,
        meal: mealHint ?? mealNow(new Date()),
        foodName: phrase,
      })
      continue
    }
    if (
      !isFuture &&
      /\b(roti|rotis|chapati|chapatti|dal|chawal|idli|dosa|banana|apple|milk|chai|curd|dahi|bread|egg|eggs|samosa|poha|upma|khichdi|rajma|chana|ladoo|biscuit|cake|juice|lassi|sabzi|paneer|tea|coffee|oats|salad|sambar|paratha)\b/.test(c) &&
      !/^(?:study|work|make|cook|prepare|buy|finish|write|read|revise)\b/.test(c)
    ) {
      events.push({ kind: 'food', label: clause, day, meal: mealNow(new Date()), foodName: clause })
      continue
    }

    // 4. Sleep
    const slept = c.match(/\b(?:slept|sleep|nap(?:ped)?)\b(?:\s+(?:for\s+)?(\d{1,2}(?:\.\d+)?)\s*(?:hours?|hrs?|h))?(?:\s+and\s+(\d{1,3})\s*(?:minutes?|mins?|m))?/)
    if (slept && /\b(\d|hour|minute)\b/.test(c)) {
      const total = Math.round((slept[1] ? Number(slept[1]) * 60 : 0) + (slept[2] ? Number(slept[2]) : 0))
      if (total > 0) {
        events.push({ kind: 'sleep', label: `${Math.floor(total / 60)}h${total % 60 ? ' ' + (total % 60) + 'm' : ''} sleep`, day: globalDay, minutes: total })
        continue
      }
    }

    // 5. Focus
    if (/\b(start|begin|beginning|let'?s|give me|want|focus|pomodoro|timer)\b/.test(c) && /\b(focus|timer|pomodoro|study session|deep work|session)\b/.test(c)) {
      const mins = parseDurationMinutes(clause) ?? (c.includes('pomodoro') ? 25 : undefined)
      if (mins) events.push({ kind: 'focus', label: `Focus for ${mins} minutes`, day, minutes: mins, time: parseClock(clause) })
      else questions.push('How many minutes should the focus session be?')
      continue
    }


    // 7. Future plan / task
    const remindMatch = c.match(/^(?:please\s+)?remind(?:\s+me)?\s+(?:to\s+)?(.+)/)
    const planMatch = remindMatch ? remindMatch : c.match(/\b(?:want to|plan to|going to|will|need to|have to|should|must|gonna)\s+(.+)/)
    const taskVerb = /^(?:study|work|finish|complete|call|email|send|buy|book|clean|wash|read|revise|practi[cs]e|prepare|make|write|submit|attend|meet|fix|review|plan|start|do|go|visit|watch|learn|code|design|exercise|meditate)\b/.test(c) || Boolean(remindMatch)
    if (planMatch || taskVerb) {
      let body = planMatch ? planMatch[1] : c
      const time = parseClock(body) ?? parseClock(clause, 'loose')
      // "study at 10" is a whole hour with no am/pm, so it could be 10:00 or
      // 22:00. Both are offered in review; neither is assumed.
      const bareHour = clause.match(/\bat\s+(1[0-2]|[1-9])(?::00)?\s*(?:\b(?!am|pm))(?![\d:])/i)
      const explicit = /\b(?:\d{1,2}:\d{2}|\d{1,2}\s*(?:am|pm))\b/i.test(clause)
      const ambiguousTime = Boolean(time && bareHour && !explicit && /\b(1[0-2]|[1-9])\b/.test(bareHour[1] ?? ''))
      const duration = parseDurationMinutes(clause) ?? 30
      body = body
        .replace(/\bat\s+\d{1,2}(?::[0-5]\d)?\s*(am|pm)?\b/i, '')
        .replace(/\bfor\s+\d{1,2}(?:\.\d+)?\s*(?:hours?|hrs?|h|minutes?|mins?|m)\b/i, '')
        .replace(/\b(?:tomorrow|today|tonight|on\s+\w+day|next\s+\w+|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday))\b/i, '')
        .replace(/\b(?:on\s+)?(?:\d{1,2}(?::[0-5]\d)?\s*(?:am|pm)|\d{1,2}\s*(?:st|nd|rd|th)\s+(?:of\s+)?[a-z]+|[a-z]+\s+\d{1,2}(?:st|nd|rd|th)?)\b/gi, '')
        .replace(/^(?:to|that|i should|i need to)\s+/i, '')
        .replace(/\s+/g, ' ')
        .trim()
      body = body.charAt(0).toUpperCase() + body.slice(1)
      if (body.length > 2) {
        const hh = time ? Number(time.slice(0, 2)) : -1
        events.push({
          kind: 'task',
          label: `${body}${time ? ' at ' + time : ''}${day !== today ? ' on ' + day : ''}`,
          day,
          time: time ?? '',
          duration,
          title: body,
          category: classifyCategory(body),
          ...(ambiguousTime && hh >= 1 && hh <= 12
            ? {
                ambiguousTime: true,
                timeOptions: [String(hh).padStart(2, '0') + ':00', String((hh % 12) + 12).padStart(2, '0') + ':00'],
              }
            : {}),
        })
      }
      continue
    }

    // 8. Note / reflection
    if (/\b(note|journal|diary|remember|reflection|write down|thought)\b/.test(c)) {
      const body = clause.replace(/^(?:note|journal|diary|remember|write down|reflection|thought)\s*[:\-]?\s*/i, '')
      events.push({ kind: 'note', label: body.slice(0, 80) || 'Note', day: globalDay, title: (body.slice(0, 60) || 'Note'), noteBody: body || clause })
      continue
    }

    // 9. Mood check-in
    const mood = c.match(/\b(?:feeling|felt|i am|i'm|im|mood is?)\s+(great|good|okay|ok|fine|low|rough|bad|happy|sad|tired|stressed|anxious)\b/)
    if (mood) {
      const value =
        { great: 5, happy: 5, good: 4, okay: 3, ok: 3, fine: 3, low: 2, bad: 2, sad: 2, rough: 1, stressed: 2, tired: 2, anxious: 2 }[mood[1]] ?? 3
      events.push({ kind: 'checkin', label: `Mood: ${mood[1]}`, day: globalDay, slot: c.includes('evening') || c.includes('night') ? 'evening' : 'morning', mood: value })
      continue
    }
  }

  // A night's sleep shares the wake-up time when the user mentioned one.
  const wakeEvent = events.find((e) => e.kind === 'checkin' && e.time)
  if (wakeEvent) for (const e of events.filter((x) => x.kind === 'sleep' && !x.time)) e.time = wakeEvent.time

  // Overlap check between proposed tasks
  const timed = events.filter((e) => e.kind === 'task' && e.time)
  for (let i = 0; i < timed.length; i++)
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i],
        b = timed[j]
      if (a.day !== b.day) continue
      const startA = minsOf(a.time!)
      const startB = minsOf(b.time!)
      if (startA < startB + (b.duration ?? 30) && startB < startA + (a.duration ?? 30))
        conflicts.push(`“${a.title}” and “${b.title}” overlap on ${a.day} at ${a.time}.`)
    }
  if (isFuture) for (const e of events.filter((x) => x.kind === 'task' && !x.time)) questions.push(`What time should “${e.title}” start?`)

  const summary = events.length
    ? `${events.length} item${events.length > 1 ? 's' : ''} ready to review`
    : 'Nothing to save yet.'
  if (!events.length && !questions.length)
    questions.push('I could not find a record in that. Try a verb like “ate”, “spent”, “studied” or “woke up”.')
  return { summary, events, questions, conflicts, confidence: events.length === 0 ? 'low' : questions.length ? 'medium' : 'high', planId: planIdFor(input, today) }
}

// A plan id identifies one reviewed reading of one sentence on one day. It is
// derived from the text, so a reload that re-parses the same sentence produces
// the same id, while an edited plan produces a different one.
export function planIdFor(text: string, day: string) {
  // Normalise number words the same way parsePlan does, so the id does not
  // depend on whether the user typed "two" or "2" after a reload.
  const clean = normalizeNumbers(text.trim()).toLowerCase().replace(/\s+/g, ' ')
  return 'p' + stableId(day + '|' + clean)
}

export function classifyCategory(text: string): Category {
  if (/\b(study|revise|read|class|assignment|exam|homework|practi[cs]e|learn|subject|notes?)\b/i.test(text)) return 'Study'
  if (/\b(work|project|email|client|meeting|report|code|website|design|submit|deadline|invoice)\b/i.test(text)) return 'Work'
  if (/\b(run|walk|stretch|water|exercise|sleep|meditat|breath|yoga|gym)\b/i.test(text)) return 'Health'
  if (/\b(meditat|journal|reflect|gratitude|breathe|calm)\b/i.test(text)) return 'Mindfulness'
  return 'Personal'
}

export function classifySpend(text: string): SpendKind {
  const t = text.toLowerCase()
  const map: [RegExp, SpendKind][] = [
    [/food|lunch|dinner|breakfast|snack|chai|tea|coffee|cafe|restaurant|pizza|burger|swiggy|zomato|grocery|groceries|vegetables|milk|bread/, 'Food'],
    [/bus|auto|cab|uber|ola|petrol|fuel|train|metro|travel|ticket|flight|parking/, 'Travel'],
    [/game|skin|battle pass|steam|playstation|in-app|v-bucks|uc\b/, 'Games'],
    [/shopping|clothes|shirt|shoes|amazon|flipkart|myntra|bag|watch|gift/, 'Shopping'],
    [/bill|electricity|water bill|wifi|internet|recharge|rent|mobile|gas|subscription/, 'Bills'],
    [/medicine|doctor|hospital|pharmacy|dental|health|gym fee|checkup/, 'Health'],
    [/book|course|tuition|fees|stationery|notebook|pen|study|exam fee/, 'Study'],
    [/movie|cinema|concert|netflix|spotify|outing|party|fun|ticket/, 'Entertainment'],
    [/home|cleaning|repair|furniture|kitchen/, 'Home'],
  ]
  for (const [rx, kind] of map) if (rx.test(t)) return kind
  return spendKinds.find((k) => t.includes(k.toLowerCase())) ?? 'Other'
}

// Resolve food phrases against the real catalogue and match habits.
export function resolvePlan(plan: BloomPlan, catalog: Food[], data?: Data): BloomPlan {
  const events = plan.events.map((event) => ({ ...event }))
  const questions = [...plan.questions]
  const conflicts = [...plan.conflicts]
  for (const event of events) {
    if (event.kind === 'food' && event.foodName) {
      const items = parseFoodItems(event.foodName, catalog)
      const matched = items.filter((i) => i.matched && i.grams > 0)
      const ambiguous = items.filter((i) => i.ambiguous && i.options?.length)
      const unmatched = items.filter((i) => !i.matched && !i.ambiguous)
      if (matched.length && !unmatched.length && !ambiguous.length) {
        event.foodItems = matched.map((m) => ({
          foodId: m.foodId!,
          foodName: m.foodName!,
          grams: Math.round(m.grams),
          quantity: m.quantity,
          unit: m.unit,
        }))
        event.label = matched.map((m) => `${m.quantity} × ${m.unit} ${m.foodName}`).join(', ')
        delete event.uncertain
        delete event.portionOptions
        delete event.question
      } else {
        if (matched.length) {
          event.foodItems = matched.map((m) => ({
            foodId: m.foodId!,
            foodName: m.foodName!,
            grams: Math.round(m.grams),
            quantity: m.quantity,
            unit: m.unit,
          }))
        }
        event.uncertain = true
        if (ambiguous.length) {
          // A dish with no stated amount: the user picks a real portion from the
          // food's own options. Nothing is logged until they do.
          event.question = 'portion'
          event.portionOptions = ambiguous.slice(0, 2).flatMap((a) =>
            (a.options ?? []).map((o) => ({
              foodId: a.foodId!,
              foodName: a.foodName!,
              grams: Math.round(o.grams * a.quantity),
              quantity: a.quantity,
              unit: o.unit,
            })),
          )
          for (const a of ambiguous.slice(0, 2)) {
            const q = `How much ${a.text} did you have?`
            if (!questions.includes(q)) questions.push(q)
          }
        } else {
          event.question = 'grams'
          for (const u of unmatched.slice(0, 2)) {
            const q = `How much ${u.text} did you have?`
            if (!questions.includes(q)) questions.push(q)
          }
        }
        if (!unmatched.length && !ambiguous.length) {
          const q = `About how many grams was that?`
          if (!questions.includes(q)) questions.push(q)
        }
        event.label = event.foodName
      }
    }
    if (event.ambiguousTime && event.timeOptions?.length) {
      event.uncertain = true
      event.question = 'time'
      const base = (event.time ?? '').slice(0, 5)
      const other = event.timeOptions.find((t) => t !== base) ?? event.timeOptions[0]
      const q = `Did “${event.title ?? event.label}” start at ${base} or ${other}?`
      if (!questions.includes(q)) questions.push(q)
    }
    if (event.kind === 'habit-done' && data) {
      const needle = (event.title ?? '').toLowerCase()
      const stem = (v: string) =>
        v
          .toLowerCase()
          .replace(/^(?:i\s+)?(?:did|completed|finished|done with|ticked|checked off|practi[sc]ed|walked|ran|meditated|stretched)\b/, '')
          .replace(/\bfor\s+\d+.*$/, '')
          .trim()
      const words = (v: string) => v.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 4).map((w) => w.replace(/(?:ing|ed|s)$/, ''))
      const target = words(stem(event.title ?? '') + ' ' + needle)
      const found = data.growth.habits.find((h) => {
        const have = words(h.name)
        return have.some((w) => target.includes(w))
      })
      if (found) {
        event.habitId = found.id
        event.habitValue =
          found.kind === 'count'
            ? event.minutes && /min/i.test(found.unit)
              ? event.minutes
              : found.target
            : 1
        event.label = `${found.name} · ${event.habitValue} ${found.unit || ''}`.replace(/\s+$/, '')
        delete event.uncertain
      } else {
        event.uncertain = true
        event.question = 'habit'
        const q = `Which habit was “${event.title}”?`
        if (!questions.includes(q)) questions.push(q)
      }
    }
  }
  return {
    ...plan,
    events,
    questions,
    conflicts,
    confidence: questions.length ? 'medium' : plan.confidence,
    planId: plan.planId ?? planIdFor(plan.summary, ''),
  }
}

// A stable id for one record, derived only from its content and day. Saying
// the same thing twice produces the same id, which is how duplicates are
// stopped without blocking a genuinely different entry.
export function stableId(key: string) {
  let h1 = 0x811c9dc5
  let h2 = 0x1b873593
  for (let i = 0; i < key.length; i++) {
    const c = key.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0
    h2 = Math.imul(h2 ^ c, 0x85ebca6b) >>> 0
  }
  return 'r' + h1.toString(36) + h2.toString(36)
}

export type ApplyResult = { data: Data; receipts: ActionReceipt[]; message: string; skipped: number; confirmationId: string }

// A confirmation is one save of one reviewed plan. The id is random and is
// generated once, before the records are written, so a double tap or a replay
// after a reload carries the same id and is recognised instead of saving twice.
// Two separate confirmations of the same sentence carry different ids, which is
// how two identical meals or two identical ₹50 expenses on one day both get in.
export function confirmationIdFor(plan: BloomPlan) {
  const random = newId().slice(0, 12)
  return 'c' + stableId((plan.planId ?? '') + '|' + random + '|' + Date.now())
}

// Replaying the same confirmation is a no-op. Recognising it only looks at the
// receipts already stored in the journal, which survive a reload, so this works
// across sessions without any in-memory state.
export function findConfirmation(data: Data, confirmationId: string): ActionReceipt[] | undefined {
  const found: ActionReceipt[] = []
  for (const entry of data.life?.transcript ?? []) {
    if (entry.confirmationId !== confirmationId) continue
    for (const action of entry.actions ?? []) if (!action.undone) found.push(action)
  }
  return found.length ? found : undefined
}

// Apply a confirmed plan. Every event produces one receipt. Records use random
// ids within the confirmation, so they never collide with an earlier record;
// the confirmation id is what stops a replay from writing them again.
export function applyPlan(
  input: Data,
  plan: BloomPlan,
  day: string,
  catalog: Food[],
  now = new Date(),
  confirmationId = confirmationIdFor(plan),
): ApplyResult {
  const already = findConfirmation(input, confirmationId)
  if (already) {
    return {
      data: input,
      receipts: already,
      message: 'This was already saved. Nothing was added twice.',
      skipped: plan.events.length,
      confirmationId,
    }
  }
  const data: Data = { ...input, life: input.life }
  let life: LifeData = data.life ?? ({} as LifeData)
  const receipts: ActionReceipt[] = []
  let skipped = 0
  const stamp = Date.now()
  // What existed before this batch, captured the first time a day is touched,
  // so undo can put the previous check-in or habit value back.
  const healthBefore = new Map<string, unknown>()
  const habitBefore = new Map<string, unknown>()
  // Stamp the value this receipt actually wrote, so a later undo can tell
  // whether anything has been edited since.
  const markAfter = (receipt: ActionReceipt, day: string, habitId?: string) => {
    if (habitId) {
      const habit = data.growth.habits.find((h) => h.id === habitId)
      receipt.after = JSON.stringify({ habit: { id: habitId, entry: habit?.entries[day] ?? null } }).slice(0, 4000)
    } else {
      receipt.after = JSON.stringify({ health: data.health[day] ?? null }).slice(0, 4000)
    }
    return receipt
  }
  const snapshot = (day: string, habitId?: string) => {
    if (!healthBefore.has(day)) healthBefore.set(day, input.health[day] ? { ...input.health[day] } : null)
    if (habitId && !habitBefore.has(habitId + '|' + day)) {
      const habit = input.growth.habits.find((h) => h.id === habitId)
      habitBefore.set(habitId + '|' + day, habit?.entries[day] ? { ...habit.entries[day] } : null)
    }
    const patch: { health?: unknown; habit?: { id: string; entry: unknown } } = {}
    patch.health = healthBefore.get(day)
    if (habitId) patch.habit = { id: habitId, entry: habitBefore.get(habitId + '|' + day) }
    return JSON.stringify(patch).slice(0, 4000)
  }

  for (const event of plan.events) {
    // Anything the sentence left ambiguous stays out until the user resolves it.
    if (event.uncertain) {
      skipped++
      continue
    }
    const eventDay = event.day ?? day
    const recordsBefore = countRecords(data, life)
    if (event.kind === 'task') {
      const task = makeTask(
        {
          title: event.title ?? event.label,
          day: eventDay,
          time: event.time ?? '',
          duration: event.duration ?? 30,
          category: event.category ?? 'Personal',
          important: false,
        },
        eventDay,
      )
      task.id = newId()
      data.tasks = [...data.tasks, task]
      receipts.push(receiptFor(event, eventDay, 'task', task.title, confirmationId, 'task:' + task.id, stamp))
    } else if (event.kind === 'food') {
      // If any part of the meal is still a portion question, save the known
      // parts and leave the ambiguous part for the user to answer. Nothing with
      // an unknown amount is ever written.
      const items = event.foodItems ?? []
      if (!items.length) {
        skipped++
        continue
      }
      for (const item of items) {
        const food = catalog.find((f) => f.code === item.foodId)
        if (!food) {
          skipped++
          continue
        }
        const entryId = newId()
        const entry: MealEntry = { id: entryId, day: eventDay, meal: event.meal ?? mealNow(now), code: food.code, grams: item.grams }
        data.diet = logFood(data.diet, food, entry)
        receipts.push(receiptFor(event, eventDay, 'food', `${item.foodName} · ${item.grams} g`, confirmationId, 'diet:' + entryId, stamp))
      }
    } else if (event.kind === 'expense' || event.kind === 'income') {
      if (event.amount === undefined) {
        skipped++
        continue
      }
      const entryId = newId()
      const entry: MoneyEntry = {
        id: entryId,
        day: eventDay,
        kind: event.entryKind ?? 'expense',
        amount: event.amount,
        category: event.entryKind === 'income' ? 'Other' : ((event.spendKind as SpendKind) ?? 'Other'),
        method: event.entryKind === 'income' ? 'Bank' : 'UPI',
        note: event.title ?? '',
      }
      if (event.entryKind === 'income')
        entry.category = (['Allowance', 'Pay', 'Gift', 'Cashback', 'Other'] as const).includes((event.spendKind ?? 'Other') as never)
          ? (event.spendKind as MoneyEntry['category'])
          : 'Other'
      data.ledger = { ...data.ledger, entries: [...data.ledger.entries, entry] }
      const receipt = receiptFor(
        event,
        eventDay,
        event.kind,
        `${event.entryKind === 'income' ? '+' : '−'}₹${event.amount / 100} · ${String(entry.category)}`,
        confirmationId,
        'ledger:' + entryId,
        stamp,
      )
      receipts.push(receipt)
    } else if (event.kind === 'sleep' && event.minutes) {
      // A sleep length with no measured end time is stored as a duration only.
      const recordId = newId()
      let record: SleepRecord
      if (event.time) {
        const endMinutes = minsOf(event.time)
        const startMinutes = endMinutes - event.minutes
        const startDay = startMinutes < 0 ? offset(eventDay, -1) : eventDay
        const wrapped = ((startMinutes % 1440) + 1440) % 1440
        const startTime = String(Math.floor(wrapped / 60)).padStart(2, '0') + ':' + String(wrapped % 60).padStart(2, '0')
        record = {
          id: recordId,
          day: eventDay,
          start: `${startDay}T${startTime}:00`,
          end: `${eventDay}T${event.time}:00`,
          minutes: event.minutes,
          source: 'manual',
        }
      } else {
        record = { id: recordId, day: eventDay, minutes: event.minutes, source: 'manual' }
      }
      const before = snapshot(eventDay)
      life = { ...life, sleep: { ...life.sleep, [eventDay]: [...(life.sleep[eventDay] ?? []), record] } }
      data.health = { ...data.health, [eventDay]: { ...data.health[eventDay], sleep: event.minutes } }
      receipts.push(
        markAfter({ ...receiptFor(event, eventDay, 'sleep', event.label, confirmationId, 'sleep:' + recordId, stamp), before }, eventDay),
      )
    } else if (event.kind === 'habit-done' && event.habitId) {
      const habit = data.growth.habits.find((h) => h.id === event.habitId)
      if (!habit) {
        skipped++
        continue
      }
      const before = snapshot(eventDay, habit.id)
      const value = event.habitValue ?? (habit.kind === 'count' ? habit.target : 1)
      const updated = logHabit(habit, eventDay, { value })
      data.growth = { ...data.growth, habits: data.growth.habits.map((h) => (h.id === habit.id ? updated : h)) }
      receipts.push(
        markAfter(
          {
            ...receiptFor(event, eventDay, 'habit-done', `${habit.name} · ${eventDay}`, confirmationId, 'habit:' + habit.id + ':' + eventDay, stamp),
            before,
          },
          eventDay,
          habit.id,
        ),
      )
    } else if (event.kind === 'focus' && event.minutes) {
      data.timer = { seconds: event.minutes * 60, endsAt: null, remaining: event.minutes * 60 }
      receipts.push(receiptFor(event, eventDay, 'focus', event.label, confirmationId, undefined, stamp))
    } else if (event.kind === 'note') {
      const noteId = newId()
      life = {
        ...life,
        notes: [
          ...life.notes,
          {
            id: noteId,
            title: (event.title ?? 'Note').slice(0, 80),
            body: event.noteBody ?? event.label,
            folder: 'Journal',
            tags: [],
            pinned: false,
            cover: 0,
            created: eventDay,
            updated: eventDay,
          },
        ],
      }
      receipts.push(receiptFor(event, eventDay, 'note', (event.title ?? 'Note').slice(0, 80), confirmationId, 'note:' + noteId, stamp))
    } else if (event.kind === 'checkin') {
      const existing = data.health[eventDay] ?? {}
      const patch: typeof existing & { wake?: string } = { ...existing }
      if (event.mood !== undefined && patch.mood === undefined) patch.mood = event.mood
      if (event.time && patch.wake === undefined) patch.wake = event.time
      const changed =
        patch.mood !== existing.mood || patch.wake !== (existing as { wake?: string }).wake
      data.health = { ...data.health, [eventDay]: patch }
      if (changed) {
        const before = snapshot(eventDay)
        receipts.push(
          markAfter({ ...receiptFor(event, eventDay, 'checkin', event.label, confirmationId, 'checkin:' + eventDay, stamp), before }, eventDay),
        )
      } else skipped++
    } else if (event.kind === 'urge') {
      const urgeId = newId()
      const record: UrgeEvent = {
        id: urgeId,
        day: eventDay,
        time: event.time ?? String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0'),
        intensity: event.urgeIntensity ?? 3,
        resisted: event.resisted ?? true,
        trigger: event.trigger,
      }
      life = { ...life, recovery: { ...life.recovery, urges: [...life.recovery.urges, record] } }
      receipts.push(receiptFor(event, eventDay, 'urge', event.label, confirmationId, 'urge:' + urgeId, stamp))
    }
    // A receipt is only kept if it really created (or changed) something. Mood
    // and wake check-ins do not change the record count, so they are judged by
    // whether they pushed a receipt of their own.
    if (
      receipts.length &&
      countRecords(data, life) === recordsBefore &&
      event.kind !== 'checkin' &&
      event.kind !== 'focus' &&
      !(event.kind === 'habit-done' && receipts[receipts.length - 1].kind === 'habit-done')
    ) {
      receipts.pop()
      skipped++
    }
  }
  // The confirmation itself is written into the journal, so a replay after a
  // reload is recognised from stored data and never depends on component state.
  if (receipts.length) {
    life = {
      ...life,
      transcript: [
        ...life.transcript.slice(-400),
        {
          id: newId(),
          day,
          at: stamp,
          text: `Saved ${receipts.length} record${receipts.length > 1 ? 's' : ''}.`,
          role: 'bloom' as const,
          planId: plan.planId,
          confirmationId,
          actions: receipts,
        },
      ],
    }
  }
  data.life = life
  const message = receipts.length
    ? `Saved ${receipts.length} record${receipts.length > 1 ? 's' : ''}.`
    : skipped
      ? `Nothing was saved yet — ${skipped} item${skipped > 1 ? 's need' : ' needs'} more detail.`
      : 'Nothing was saved.'
  return { data, receipts, message, skipped, confirmationId }
}

function receiptFor(
  event: DraftEvent,
  eventDay: string,
  kind: string,
  label: string,
  confirmationId: string,
  target: string | undefined,
  stamp: number,
): ActionReceipt {
  const key = [kind, eventDay, event.title ?? event.label, event.foodName ?? '', event.amount ?? '', event.time ?? '', event.habitId ?? '']
    .join('|')
    .slice(0, 200)
  return {
    id: stableId(confirmationId + '|' + key + '|' + (target ?? '') + '|' + newId().slice(0, 6)),
    key,
    kind,
    label,
    day: eventDay,
    appliedAt: stamp,
    planId: event.planId,
    confirmationId,
    ...(target ? { target } : {}),
  }
}

// Counts the records a plan touches, so a receipt is never issued for a write
// that did not happen.
function countRecords(data: Data, life: LifeData) {
  return (
    data.tasks.length +
    data.diet.entries.length +
    data.ledger.entries.length +
    life.notes.length +
    life.recovery.urges.length +
    Object.values(life.sleep).reduce((a, b) => a + b.length, 0) +
    data.growth.habits.reduce((a, h) => a + Object.keys(h.entries).length, 0)
  )
}

// Undo a batch of applied receipts. Each receipt names the exact record it
// created, so undo removes that record and leaves anything else alone — even a
// second identical record saved in a different confirmation.
// Undoing a batch must never roll back work done after that batch. Each receipt
// stores the value it wrote (`after`) next to the value it replaced (`before`).
// A restore only happens while the stored value still equals what the receipt
// wrote; once anything has been edited since, that value is left alone and the
// record the receipt created (if any) is still removed by its target id only.
export function undoReceipts(data: Data, receipts: ActionReceipt[]): Data {
  const byTarget = new Map<string, string[]>()
  const ids = new Set<string>()
  for (const r of receipts) {
    ids.add(r.id)
    if (!r.target) continue
    const [kind, ...rest] = r.target.split(':')
    const value = rest.join(':')
    byTarget.set(kind, [...(byTarget.get(kind) ?? []), value])
  }
  const hit = (kind: string, id: string) => (byTarget.get(kind) ?? []).includes(id)
  const next: Data = {
    ...data,
    tasks: data.tasks.filter((t) => !hit('task', t.id)),
    diet: { ...data.diet, entries: data.diet.entries.filter((e) => !hit('diet', e.id)) },
    ledger: { ...data.ledger, entries: data.ledger.entries.filter((e) => !hit('ledger', e.id)) },
  }
  if (data.life) {
    const sleep: Record<string, SleepRecord[]> = {}
    for (const [key, list] of Object.entries(data.life.sleep)) {
      const kept = list.filter((r) => !hit('sleep', r.id))
      if (kept.length) sleep[key] = kept
    }
    next.life = {
      ...data.life,
      sleep,
      recovery: { ...data.life.recovery, urges: data.life.recovery.urges.filter((u) => !hit('urge', u.id)) },
      notes: data.life.notes.filter((n) => !hit('note', n.id)),
      transcript: data.life.transcript.map((t) => ({
        ...t,
        actions: t.actions?.map((a) => (ids.has(a.id) ? { ...a, undone: true } : a)),
      })),
    }
  }
  // Put back the values that existed before this batch touched them, but only
  // where the value is still exactly what this batch wrote.
  const health = { ...data.health }
  const habits = data.growth.habits.map((h) => ({ ...h }))
  let touched = false
  for (const r of receipts) {
    if (!r.before || !r.day) continue
    let parsed: { health?: unknown; habit?: { id: string; entry: unknown } } | undefined
    try {
      parsed = JSON.parse(r.before) as typeof parsed
    } catch {
      continue
    }
    let wrote: { health?: unknown; habit?: { id: string; entry: unknown } } | undefined
    if (r.after) {
      try {
        wrote = JSON.parse(r.after) as typeof wrote
      } catch {
        wrote = undefined
      }
    }
    const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
    if (parsed?.health !== undefined) {
      // No `after` snapshot (an older receipt): refuse to restore once the day
      // holds anything beyond the value this receipt recorded as before.
      const current = health[r.day] ?? null
      const untouched = wrote ? same(current, wrote.health) : same(current, parsed.health)
      if (untouched) {
        if (parsed.health === null) delete health[r.day]
        else health[r.day] = parsed.health as (typeof health)[string]
        touched = true
      }
    }
    if (parsed?.habit) {
      const habit = habits.find((h) => h.id === parsed!.habit!.id)
      if (habit) {
        const entries = { ...habit.entries }
        const current = entries[r.day] ?? null
        const untouched = wrote ? same(current, wrote.habit?.entry) : same(current, parsed.habit.entry)
        if (untouched) {
          if (parsed.habit.entry === null) delete entries[r.day]
          else entries[r.day] = parsed.habit.entry as (typeof entries)[string]
          habit.entries = entries
          touched = true
        }
      }
    }
  }
  if (touched) {
    next.health = health
    next.growth = { ...data.growth, habits }
  }
  return next
}

export const currentDay = () => localDate(new Date())

// ------------------------------------------------------------- questions --
export function answerQuestion(q: string, data: Data, list: Food[]): string {
  const lower = q.toLowerCase()
  const today = localDate(new Date())
  const health = data.health
  const sleepMin = (day: string) => health[day]?.sleep
  if (/sleep|slept|bedtime|wake/.test(lower)) {
    const recent = Object.keys(health)
      .filter((d) => sleepMin(d))
      .sort()
      .slice(-7)
    if (!recent.length) return 'I have no sleep records yet. Say “I slept 7 hours” or log it in Sleep.'
    const avg = recent.reduce((a, d) => a + (sleepMin(d) || 0), 0) / recent.length
    return `Over the last ${recent.length} logged night${recent.length > 1 ? 's' : ''} you averaged ${(avg / 60).toFixed(1)} h of sleep.`
  }
  if (/spent|spend|money|budget|balance/.test(lower)) {
    const month = today.slice(0, 7)
    const entries = data.ledger.entries.filter((e) => e.day.startsWith(month))
    const spent = entries.filter((e) => e.kind === 'expense').reduce((a, e) => a + e.amount, 0)
    const income = entries.filter((e) => e.kind === 'income').reduce((a, e) => a + e.amount, 0)
    const by = new Map<string, number>()
    for (const e of entries.filter((x) => x.kind === 'expense')) by.set(String(e.category), (by.get(String(e.category)) || 0) + e.amount)
    const top = [...by].sort((a, b) => b[1] - a[1])[0]
    return `This month you logged ₹${(spent / 100).toFixed(2)} of spending and ₹${(income / 100).toFixed(2)} of income.` + (top ? ` The biggest category is ${top[0]} at ₹${(top[1] / 100).toFixed(2)}.` : '')
  }
  if (/ate|eaten|food|calorie|kcal|meal/.test(lower)) {
    const entries = data.diet.entries.filter((e) => e.day === today)
    if (!entries.length) return 'Nothing is logged for today yet. Tell me what you ate and how much.'
    const by = new Map(data.diet.foods.map((f) => [f.code, f]))
    const kcal = entries.reduce((a, e) => a + ((by.get(e.code)?.nut.kcal ?? 0) * e.grams) / 100, 0)
    const names = entries.slice(0, 3).map((e) => by.get(e.code)?.name ?? e.code)
    return `Today you logged ${entries.length} item${entries.length > 1 ? 's' : ''} (${names.join(', ')}) — about ${Math.round(kcal)} kcal from the foods recorded.`
  }
  if (/step|walk|movement/.test(lower)) {
    const steps = health[today]?.steps
    return steps === undefined ? 'No steps recorded for today yet.' : `You have ${steps} steps recorded today (goal ${data.goals.steps}).`
  }
  if (/task|todo|due|overdue/.test(lower)) {
    const open = data.tasks.filter((t) => !t.done)
    const overdue = open.filter((t) => t.day < today)
    return open.length
      ? `You have ${open.length} open task${open.length > 1 ? 's' : ''}${overdue.length ? `, ${overdue.length} past due` : ''}. The next one is “${(open.filter((t) => t.day >= today).sort((a, b) => a.day.localeCompare(b.day))[0] ?? open[0]).title}”.`
      : 'Your task list is clear.'
  }
  if (/habit|streak/.test(lower)) {
    const habits = data.growth.habits.filter((h) => !h.archived)
    if (!habits.length) return 'No habits set up yet.'
    return `${habits.length} habit${habits.length > 1 ? 's' : ''}: ` + habits.slice(0, 4).map((h) => `${h.name} (${Object.values(h.entries).filter((e) => e.value).length} logged days)`).join(', ') + '.'
  }
  if (/screen|phone|app/.test(lower)) {
    const usage = data.usage[today]
    if (!usage) return 'No screen time recorded for today yet.'
    return `Today’s recorded screen time is ${Math.floor(usage.minutes / 60)}h ${usage.minutes % 60}m.`
  }
  // Anything the rule layer cannot answer honestly.
  const food = list.find((f) => lower.includes(f.name.toLowerCase().slice(0, 8)))
  if (food) return `${food.name}: ${Math.round(food.nut.kcal)} kcal per 100 g, protein ${food.nut.protein ?? '—'} g, carbs ${food.nut.carb ?? '—'} g, fat ${food.nut.fat ?? '—'} g. Source: USDA FoodData Central.`
  return 'I can only answer from your own records here. I did not find a matching record, so I will not guess — you can log it, or ask about sleep, spending, food, steps, tasks or habits.'
}
