import {
  clock,
  dateOf,
  dayMinutes,
  duration,
  hhmm,
  labelDay,
  localDate,
  minsOf,
  offset,
  prettyCount,
  waterAmount,
} from './dates.ts'
import { lowEnergy, planDay, sortedTasks, type PlanItem } from './coach.ts'
import { classify } from './intent.ts'
import {
  dailyTasks,
  moods,
  energyLabels,
  type Category,
  type Day,
  type Health,
  type Task,
  type TaskDraft,
} from './model.ts'
import { averageHealth, busiest, phoneStats, sleepByScreenTime } from './stats.ts'
import { journalAnswer } from './journalAssistant.ts'
import type { Food } from './food.ts'
import { repeatDates, repeatNames, type RepeatRule, type RepeatDraft } from './repetition.ts'
import type { Panel } from './context.tsx'

export type Action =
  | {
      kind: 'draft'
      panel: Extract<
        Panel,
        {
          kind:
            | 'transaction'
            | 'savings'
            | 'budget'
            | 'food'
            | 'profileFood'
            | 'plan'
            | 'private'
            | 'limit'
            | 'pause'
        }
      >
      label: string
    }
  | { kind: 'journal'; page: 'food' | 'tally' | 'year' | 'habits' | 'calendar'; label: string }
  | { kind: 'task'; draft: TaskDraft; original?: Task; label: string }
  | { kind: 'focus'; minutes: number; taskId?: string; label: string }
  | { kind: 'checkin' | 'screen' | 'tasks' | 'health' | 'goals' | 'usage' | 'about'; label: string }
  | { kind: 'apply'; changes: PlanItem[]; label: string }
  | { kind: 'log'; date: string; changes: Health; before: Health; label: string }
export type Reply = { text: string; action?: Action }
const checkin: Action = { kind: 'checkin', label: 'Check in' }
const screens: Action = { kind: 'screen', label: 'See screen time' }
const taskList: Action = { kind: 'tasks', label: 'View tasks' }
const about: Action = { kind: 'about', label: 'How Bloom works' }
const help =
  'I can help with your to-do list, phone habits, meals, money and daily check-ins. Try “Make today easier”, “What did I eat today?” or “How much did I spend this month?”'
const minsRx = /\b(\d{1,3})\s*[- ]?\s*(?:minutes?|mins?|m)\b/i
const timeRx =
  /\b(?:at|by|until|for|to)\s+(\d{1,2})(?::([0-5]\d))?\s*(am|pm)?\b(?![:.]|\s*(?:[- ]?\s*(?:minutes?|mins?|m|hours?|hrs?|h)\b))/i
const secondTimeRx = /\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/i
const dayRx =
  /\b(?:(?:on|for|to)\s+)?(the day after tomorrow|day after tomorrow|today|tomorrow|tonight|this (?:morning|afternoon|evening)|(?:next )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|\d{4}-\d\d-\d\d)\b/i
const hoursRx = /\b(?:for )?(\d{1,2}(?:\.\d+)?)\s*[- ]?\s*(?:hours?|hrs?|h)\b/i
function targetDate(text: string, stamp: string, fallback = stamp) {
  const value = text.match(dayRx)?.[1]?.toLowerCase()
  if (!value) return fallback
  if (value.includes('after tomorrow')) return offset(stamp, 2)
  if (value === 'tomorrow') return offset(stamp, 1)
  if (/^\d/.test(value)) return localDate(dateOf(value)) === value ? value : fallback
  const weekday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(
    value.replace('next ', ''),
  )
  if (weekday !== -1) {
    const delta = (weekday - dateOf(stamp).getDay() + 7) % 7
    return offset(stamp, delta || 7)
  }
  return stamp
}
function matchTime(text: string) {
  const hit = text.match(timeRx) ?? text.match(secondTimeRx)
  if (hit) {
    let n = Number(hit[1])
    if (n > 23 || (hit[3] && (n > 12 || !n))) return ''
    if (hit[3]) n = (n % 12) + (hit[3].toLowerCase() === 'pm' ? 12 : 0)
    else if (n > 0 && n < 12 && /\b(?:tonight|evening|afternoon)\b/i.test(text)) n += 12
    return hhmm(n * 60 + Number(hit[2] || 0))
  }
  return /\bnoon\b/i.test(text) ? '12:00' : /\bmidnight\b/i.test(text) ? '00:00' : ''
}
function guessCategory(t: string): Category {
  if (/\b(?:tally|spending|savings|expenses|receipts)\b/i.test(t)) return 'Personal'
  if (/walk|exercise|run\b|swim|stretch|water|gym|cycle|yoga|lunch|sleep|doctor/i.test(t)) return 'Health'
  if (/meditat|journal|breathe|mindful|relax|screen.free|phone.free/i.test(t)) return 'Mindfulness'
  if (/work|mail|meeting|project|presentation|budget|report|client|review/i.test(t)) return 'Work'
  if (/study|exam|course|revision|class|homework|practice/i.test(t)) return 'Study'
  return 'Personal'
}
function editTask(text: string, day: Day): Reply | null {
  const start = text.match(
    /^(?:please\s+)?(?:move|shift|change|reschedule|postpone|mark|complete|finish)\s+(.+)/i,
  )
  if (!start) return null
  const normalize = (s: string) =>
    s
      .toLowerCase()
      .replace(/[“”"'’?!.]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^(?:my |the |task )+/, '')
  const title = normalize(
    start[1]
      .replace(dayRx, '')
      .replace(timeRx, '')
      .replace(secondTimeRx, '')
      .replace(/\b(?:(?:at|to) )?(?:noon|midnight)\b/i, ''),
  ).replace(/ (?:as )?(?:done|complete|completed)$/, '')
  const pool = day.data.tasks.filter((t) => !t.done)
  const exact = pool.filter((t) => normalize(t.title) === title)
  const candidates = exact.length
    ? exact
    : pool.filter((t) => title.length >= 3 && normalize(t.title).includes(title))
  if (candidates.length !== 1)
    return {
      text: candidates.length
        ? 'More than one task matches. Choose the one you meant.'
        : 'I couldn’t find an open task with that name. Use the title from your task list.',
      action: taskList,
    }
  const task = candidates[0]
  const done =
    /^(?:please\s+)?(?:complete|finish)\s/i.test(text) ||
    /^(?:please\s+)?mark\s.+\s(?:done|completed?)[.!?]?$/i.test(text)
  const when = matchTime(text)
  const nextDay = targetDate(
    text,
    day.stamp,
    /^(?:please\s+)?postpone\b/i.test(text) ? offset(task.day, 1) : task.day,
  )
  const draft = { ...task, day: nextDay, time: when || task.time, done }
  return {
    text: done
      ? `Mark “${task.title}” complete?`
      : `Review “${task.title}” for ${labelDay(draft.day, day.stamp)}${draft.time ? ' at ' + clock(draft.time) : ''}.`,
    action: { kind: 'task', draft, original: task, label: 'Review task' },
  }
}
function repeatRequest(input: string, day: Day) {
  const hit = input.match(
    /\b(?:(?:every|each) (?:two weeks|2 weeks|weekday|day|week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:on )?weekdays|(?:daily|weekly|monthly|fortnightly)(?=\s+(?:at|for|starting|from)\b|$|[.!?]))\b/i,
  )
  if (!hit) return { rest: input }
  const word = hit[0].toLowerCase()
  const rule: RepeatRule = word.includes('month')
    ? 'monthly'
    : word.includes('weekday')
      ? 'weekdays'
      : word.includes('two') || word.includes('2') || word === 'fortnightly'
        ? 'fortnightly'
        : /^(?:each day|every day|daily)$/.test(word)
          ? 'daily'
          : 'weekly'
  let rest = input.replace(hit[0], ' ')
  const times = rest.match(/\bfor (?:the next )?(\d{1,3}) (times?|days?|weeks?|months?)\b/i)
  let count = rule === 'daily' ? 7 : rule === 'weekdays' ? 5 : 4
  if (times) {
    const unit = times[2].toLowerCase()
    count = Number(times[1])
    if (unit.startsWith('week')) {
      if (rule === 'daily') count *= 7
      if (rule === 'weekdays') count *= 5
      if (rule === 'fortnightly') count = Math.ceil(count / 2)
    }
    rest = rest.replace(times[0], ' ')
  }
  const repeat: RepeatDraft = { rule, count }
  const weekday = word.match(/(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/)?.[0]
  const when = matchTime(rest)
  const today = day.now.toLocaleDateString('en-US', { weekday: 'long' }).toLowerCase()
  const start = weekday
    ? weekday === today && (!when || minsOf(when) > dayMinutes(day.now))
      ? day.stamp
      : targetDate(weekday, day.stamp)
    : targetDate(rest, day.stamp)
  const date = repeatDates(start, repeat)[0] || start
  return { repeat, rest: rest.replace(/\s+/g, ' ').trim(), date }
}

function addTask(text: string, day: Day): Reply | null {
  if (
    /^(?:(?:please|can you|could you|bloom,?)\s+)*(?:(?:add|create|schedule|make)\s+)?(?:(?:a |an )?new |a |an )?(?:task|to-?do|reminder)[.!?]?$/i.test(
      text,
    )
  )
    return { text: 'What would you like to add?', action: { kind: 'task', draft: {}, label: 'Add a task' } }
  const match = text.match(
    /^(?:(?:please|can you|could you|bloom,?)\s+)*(?:add|create|new task|remind me|schedule|put)\s+(?:(?:a |an |new )*(?:task|to-?do|reminder)(?: called| named)?(?:\s|:|$)+)?(?:for me to |me to |to )?(.+)$/i,
  )
  if (!match) return null
  const { rest, repeat, date } = repeatRequest(match[1].trim(), day)
  if (/^(?:my |the )?(?:day|tasks|to.do list)$/i.test(rest)) return null
  const when = matchTime(rest)
  const hours = rest.match(hoursRx)
  const length =
    Math.round(Number(hours?.[1] || 0) * 60) + Number(rest.match(minsRx)?.[1] || (hours ? 0 : 15))
  const nextDay = date || targetDate(rest, day.stamp)
  const raw = when
    ? rest
        .replace(timeRx, '')
        .replace(secondTimeRx, '')
        .replace(/\b(?:at )?(?:noon|midnight)\b/i, '')
    : rest
  const title = raw
    .replace(dayRx, '')
    .replace(hoursRx, '')
    .replace(/\b(?:for )?\d{1,3}\s*(?:minutes?|mins?|m)\b/i, '')
    .replace(/\bto (?:my |the )?(?:list|tasks)\b/i, '')
    .replace(/^(?:a |an |to |[: ,])+/i, '')
    .replace(/\s+(?:starting|from|for)\s*$/i, '')
    .replace(/[!?.,]$/, '')
    .replace(/\s+/g, ' ')
    .trim()
  const clean = title.charAt(0).toUpperCase() + title.slice(1)
  const draft = {
    title: clean.slice(0, 160),
    category: guessCategory(clean),
    duration: Math.max(1, Math.min(length, 720)),
    day: nextDay,
    time: when,
    ...(repeat ? { repeat } : {}),
  }
  return {
    text: clean
      ? `I’ve drafted “${draft.title}” for ${labelDay(nextDay, day.stamp)}${when ? ' at ' + clock(when) : ''}. ${repeat ? repeatNames[repeat.rule] + ' · ' + repeat.count + ' dates. ' : ''}Check the details before saving.`
      : 'What would you like to add?',
    action: { kind: 'task', label: 'Review task', draft },
  }
}
function parseLog(text: string, day: Day): Reply | null {
  if (
    /\?|how much|what|goal|should|want|tomorrow|yesterday|\b(?:task|reminder|to-?do|plan|schedule|remind|move|mark)\b/i.test(
      text,
    )
  )
    return null
  if (/-\s*\d/.test(text)) return null
  const h = day.data.health[day.stamp] || {}
  const changes: Health = {}
  const water = text.match(
    /(\d+(?:\.\d+)?)\s*(ml|millilit(?:er|re)s?|l|lit(?:er|re)s?|glass(?:es)?|cups?)\b/i,
  )
  const sleep = text.match(/(\d{1,2}(?:\.\d+)?)\s*(?:h|hr|hrs|hours?)\s*(?:(\d+)\s*m)?/i)
  const steps = text.match(/(\d[\d,]*)\s*steps?/i)
  let label = ''
  if (/\b(?:log|add|drank|had|water|hydration|drinking)\b/i.test(text) && water) {
    const unit = water[2].toLowerCase()
    const amount = Math.round(+water[1] * (unit.startsWith('l') ? 1000 : unit.startsWith('m') ? 1 : 250))
    const total = (h.water || 0) + amount
    if (amount <= 0 || total > 30000)
      return { text: 'Check the amount in milliliters in your check-in.', action: checkin }
    changes.water = total
    label =
      `Add ${waterAmount(amount)} of water? That brings today’s total to ${waterAmount(total)}.` +
      (/glass|cup/.test(unit) ? ' I used 250 ml per glass.' : '')
  } else if (/\b(?:slept|sleep)\b/i.test(text) && sleep) {
    const value = Math.round(+sleep[1] * 60 + Number(sleep[2] || 0))
    if (value > 1440 || Number(sleep[2]) > 59)
      return { text: 'Check your sleep time in hours and minutes.', action: checkin }
    changes.sleep = value
    label = `Set last night’s sleep to ${duration(value)}?`
  } else if (steps && /\b(?:log|i|walked|did|set|got)\b/i.test(text)) {
    const value = Number(steps[1].replace(/,/g, ''))
    if (value > 300000) return { text: 'Check the step count first.', action: checkin }
    changes.steps = value
    label = `Set today’s total to ${prettyCount(value)} steps?`
  } else return null
  return { text: label, action: { kind: 'log', changes, date: day.stamp, before: h, label: 'Save check-in' } }
}

export function answer(input: string, day: Day, catalogue: Food[] = []): Reply {
  const { data, stamp, now } = day
  const text = input.trim().slice(0, 400)
  if (
    /\b(?:diagnos\w*|medication|medicines?|pills?|dosage|chest pain|depressed|suicide|self.harm|disorder|sick|doctor advice)\b/i.test(
      text,
    ) &&
    !/^(?:add|schedule|remind)/i.test(text)
  ) {
    return {
      text: 'I can help manage your schedule, but I can’t assess symptoms or advise on treatment. Please reach out to a qualified health professional. If you’re in immediate danger, contact local emergency services now.',
    }
  }
  const journal = journalAnswer(text, day, catalogue)
  if (journal) return journal
  if (/(?:set|change|edit|adjust|update).*(?:goal|limit)/i.test(text))
    return {
      text: 'Review your goals for screen time, sleep, steps and water. Choose targets that fit your routine.',
      action: { kind: 'goals', label: 'Edit goals' },
    }
  if (/^(?:how do i |please )?(?:log|record|track|enter) (?:my )?(?:screen|usage|phone)/i.test(text))
    return {
      text: 'Use the total from Android Digital Wellbeing, or open Screen time to connect Android.',
      action: { kind: 'usage', label: 'Log usage' },
    }
  if (/how (?:do you|does bloom)|privacy|what data|local ai/i.test(text))
    return {
      text: 'I use this journal on your device to suggest tasks and breaks. The chat stays in memory until you close the app or clear it.',
      action: about,
    }
  const command = parseLog(text, day) || editTask(text, day) || addTask(text, day)
  if (command) return command
  if (/sleep|slept|rest at night/i.test(text) && /screen|phone|scroll/i.test(text)) {
    const pattern = sleepByScreenTime(data, stamp)
    if (!pattern)
      return {
        text: 'To compare sleep and screen time, log phone use for each day and sleep the following morning. I need at least three nights in each group over the last two weeks.',
        action: checkin,
      }
    return {
      text: `I paired ${pattern.count} nights of sleep with the previous day’s phone use.\n\nUp to ${duration(pattern.cutoff)} on screen · ${duration(pattern.shorter.sleep)} of sleep on average (${pattern.shorter.count} nights).\nMore screen time · ${duration(pattern.longer.sleep)} on average (${pattern.longer.count} nights).\n\nThis comparison can’t tell us what caused the difference.`,
      action: { kind: 'health', label: 'View sleep trends' },
    }
  }
  const intent = classify(text)
  const h = data.health[stamp] || {}
  const tasks = dailyTasks(data, stamp)
  const pending = sortedTasks(day)
  const date = /yesterday/i.test(text) && !/compar|vs|versus|today/i.test(text) ? offset(stamp, -1) : stamp
  const name = date === stamp ? 'today' : 'yesterday'
  const u = data.usage[date],
    g = data.goals
  const health = data.health[date] || {}
  const askTime = Number(text.match(minsRx)?.[1] || 0)
  const requested = askTime ? Math.max(1, Math.min(120, askTime)) : undefined
  const top = pending.find((t) => !requested || t.duration <= requested) || pending[0]
  const suggested = lowEnergy(day) ? 10 : 25
  const minutes = requested || Math.min(suggested, top?.duration || suggested)
  const focus: Action = { kind: 'focus', minutes, taskId: top?.id, label: 'Set ' + minutes + ' min timer' }
  switch (intent) {
    case 'plan':
    case 'light': {
      const plan = planDay(day, intent === 'light')
      if (!plan.plans.length)
        return {
          text: plan.tired
            ? 'Let’s keep it light. There’s nothing left on your list today, so a quiet break is a good place to start.'
            : 'Your list is clear for today. Start with one small task you’d like to finish.',
          action: { kind: 'task', draft: { duration: plan.tired ? 10 : 20 }, label: 'Add a task' },
        }
      const intro = plan.tired
        ? `I’ve left ${plan.rest} minutes between tasks and kept optional work light.`
        : `I’ve kept scheduled times where possible, with ${plan.rest}-minute breaks.`
      const overview = plan.plans
        .map((p) => plan.label(p) + '  ·  ' + p.task.title + ' (' + duration(p.task.duration) + ')')
        .join('\n')
      const action: Action = plan.changes.length
        ? {
            kind: 'apply',
            changes: plan.changes,
            label: `Apply ${plan.changes.length} ${plan.changes.length === 1 ? 'change' : 'changes'}`,
          }
        : taskList
      const later = plan.changes.filter((p) => p.day !== stamp).length
      return {
        text:
          intro +
          '\n\n' +
          overview +
          (later
            ? `\n\n${later} ${later === 1 ? 'task moves' : 'tasks move'} to tomorrow without a fixed time.`
            : plan.changes.length
              ? ''
              : '\n\nYour current schedule already fits.'),
        action,
      }
    }
    case 'next': {
      if (!top)
        return {
          text: 'No open tasks for today. Try a five-minute screen break or add a task for later.',
          action: taskList,
        }
      return {
        text: `Start with “${top.title}”. ${top.important ? 'You flagged it as important. ' : ''}${lowEnergy(day) ? 'Keep it short given your check-in. ' : ''}Try ${minutes} minutes and then pause.`,
        action: focus,
      }
    }
    case 'focus': {
      if (data.timer)
        return {
          text: 'You already have a focus timer. Open it to pause, resume or end the session.',
          action: { ...focus, label: 'Open timer' },
        }
      return {
        text: `Try a ${minutes}-minute block${top ? ' for “' + top.title + '”' : ''}. Put your phone out of reach and focus on one thing.`,
        action: focus,
      }
    }
    case 'screen': {
      if (!u)
        return {
          text: `There’s no screen time logged for ${name}. Open Screen time to enter your totals or connect Android.`,
          action: screens,
        }
      const peak = busiest(u.hourly)
      const app =
        u.apps.find((a) => text.toLowerCase().includes(a.name.toLowerCase())) ||
        [...u.apps].sort((a, b) => b.minutes - a.minutes)[0]
      const diff = data.usage[offset(date, -1)]?.minutes
      const delta =
        diff !== undefined && diff !== u.minutes
          ? ` That’s ${duration(Math.abs(diff - u.minutes))} ${diff > u.minutes ? 'less' : 'more'} than ${date === stamp ? 'yesterday' : 'the day before'}.`
          : ''
      return {
        text:
          `You logged ${duration(u.minutes)} ${name}${u.pickups === undefined ? '' : ' with ' + u.pickups + ' unlocks'}.${delta}` +
          (app ? `\n\n${app.name} took ${duration(app.minutes)}.` : '') +
          (peak ? ` Your busiest hour began at ${peak.label} (${duration(peak.value)}).` : ''),
        action: screens,
      }
    }
    case 'cut': {
      const peak = busiest(u?.hourly)
      const app = u?.apps.length ? [...u.apps].sort((a, b) => b.minutes - a.minutes)[0] : null
      const info = u
        ? u.minutes >= g.screen
          ? 'You’ve reached your ' + duration(g.screen) + ' screen goal.'
          : `You have ${duration(g.screen - u.minutes)} left before your screen goal.`
        : 'Try a short phone-free window.'
      const alternative = lowEnergy(day) ? 'a quiet screen break' : 'a short walk'
      const at = peak ? peak.hour * 60 : Math.ceil((dayMinutes(now) + 5) / 15) * 15
      const draft = {
        title: 'Phone-free break',
        category: 'Mindfulness' as const,
        duration: 10,
        day: at <= dayMinutes(now) || at >= 1440 ? offset(stamp, 1) : stamp,
        time: hhmm(at),
      }
      return {
        text:
          info +
          ` Try ${alternative}${peak ? ' at ' + peak.label + ', your busiest hour' : ''}.` +
          (app ? ` Move ${app.name} off your home screen to make it less tempting.` : ''),
        action: { kind: 'task', draft, label: 'Plan a phone-free break' },
      }
    }
    case 'week': {
      const stats = phoneStats(data, stamp, true)
      const sleep = averageHealth(data, stamp, 'sleep'),
        steps = averageHealth(data, stamp, 'steps')
      if (sleep == null && steps == null && !stats.count)
        return { text: 'I need some entries for this week first. Start with a check-in.', action: checkin }
      const lines = [
        stats.count
          ? `Screen time averaged ${duration(stats.minutes)} across ${stats.count} logged ${stats.count === 1 ? 'day' : 'days'}.`
          : '',
        sleep == null ? '' : `Average sleep was ${duration(sleep)}.`,
        steps == null ? '' : `You averaged ${prettyCount(Math.round(steps))} steps on days with entries.`,
      ].filter(Boolean)
      return {
        text: 'Over the last seven days\n\n' + lines.join('\n'),
        action: { kind: 'health', label: 'View trends' },
      }
    }
    case 'sleep': {
      const avg = averageHealth(data, date, 'sleep')
      if (health.sleep == null)
        return { text: 'Log last night’s sleep so I can compare it with your goal.', action: checkin }
      const diff = g.sleep - health.sleep
      return {
        text:
          `You logged ${duration(health.sleep)} of sleep ${name}. ${diff === 0 ? 'That meets your goal.' : 'That’s ' + duration(Math.abs(diff)) + (diff > 0 ? ' below' : ' above') + ' your goal.'}` +
          (avg == null ? '' : ` Your average for recorded nights this week is ${duration(avg)}.`),
        action: { kind: 'health', label: 'See sleep trend' },
      }
    }
    case 'water': {
      const value = health.water
      return {
        text:
          value == null
            ? 'No water logged ' + name + '. You can tell me “I drank 250 ml” to log a glass.'
            : `You logged ${waterAmount(value)} of water ${name}. ${value < g.water ? waterAmount(g.water - value) + ' left to your personal goal.' : 'You’ve reached your water goal.'}`,
        action: checkin,
      }
    }
    case 'steps': {
      const value = health.steps
      return {
        text:
          value == null
            ? 'No steps logged ' + name + '. Add a step count to compare with your goal.'
            : `You logged ${prettyCount(value)} steps ${name}. ${value < g.steps ? prettyCount(g.steps - value) + ' steps left to your goal.' : 'You met your step goal.'}`,
        action: checkin,
      }
    }
    case 'health': {
      const items = [
        h.mood ? 'Mood · ' + moods[h.mood - 1] : '',
        h.energy ? 'Energy · ' + energyLabels[h.energy - 1] : '',
        h.sleep == null ? '' : 'Sleep · ' + duration(h.sleep),
        h.steps == null ? '' : 'Steps · ' + prettyCount(h.steps),
        h.water == null ? '' : 'Water · ' + waterAmount(h.water),
      ].filter(Boolean)
      return {
        text: items.length
          ? items.join('\n') + (lowEnergy(day) ? '\n\nMake room for more breaks today.' : '')
          : 'A quick check-in helps me plan around your energy.',
        action: checkin,
      }
    }
    case 'tasks': {
      const tomorrow = /tomorrow/i.test(text)
      const which = tomorrow
        ? dailyTasks(data, offset(stamp, 1))
        : text.match(/completed|done/i)
          ? tasks.filter((t) => t.done)
          : pending
      const items = which.map((t) => (t.time ? clock(t.time) + '  ·  ' : '') + t.title).join('\n')
      return { text: items || 'Nothing on this list yet.', action: taskList }
    }
    case 'add':
      return {
        text: 'Let’s give the task a name, a time and a length that feels manageable.',
        action: { kind: 'task', draft: {}, label: 'Add a task' },
      }
    case 'summary':
      return {
        text:
          `You finished ${tasks.length - pending.length} of ${tasks.length} tasks today. ` +
          (u ? `Screen time is ${duration(u.minutes)} against your ${duration(g.screen)} goal. ` : '') +
          (top ? `Next up, try “${top.title}”.` : 'Your list is clear.'),
        action: top ? focus : checkin,
      }
    default:
      return { text: (intent === 'unknown' ? 'I didn’t catch that. ' : '') + help, action: about }
  }
}
