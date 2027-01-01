import { emptyData, makeTask, type Usage } from './model.ts'
import { lastDays, offset } from './dates.ts'
import { popular, logFood, type Meal } from './food.ts'
import { everyDay, suggestions, type Habit } from './growth.ts'

// Keep the preview independent of a visitor's real journal.
export function sampleData(today: string) {
  const data = emptyData('Alex')
  data.avatar = 'alex'
  data.limits = [
    { id: 'insta', name: 'Instagram', minutes: 60 },
    { id: 'youtube', name: 'YouTube', minutes: 45 },
  ]
  const idea = suggestions[2]
  data.growth.plans = [
    {
      id: 'offline',
      title: idea.title,
      reason: idea.reason,
      year: today.slice(0, 4),
      date: '',
      steps: idea.steps.map((title, i) => ({ id: 'step-' + i, title, done: i === 0 })),
    },
  ]
  const reading: Habit = {
    id: 'book',
    name: 'Read',
    kind: 'count',
    unit: 'pages',
    target: 10,
    start: offset(today, -19),
    days: everyDay,
    pauses: [],
    reason: 'Settle in at the end of my day.',
    entries: {},
  }
  const dinner: Habit = {
    ...reading,
    id: 'dinner',
    name: 'Screen-free dinners',
    kind: 'build',
    target: 1,
    unit: '',
    reason: 'Spend dinner with family.',
    entries: {},
  }
  const walk: Habit = {
    ...dinner,
    id: 'walk',
    name: 'Take a walk outside',
    reason: 'Get a bit of fresh air.',
    entries: {},
  }
  lastDays(today, 20).forEach((d, i) => {
    if (i % 6 !== 1 || i === 19) reading.entries[d] = { value: i === 19 ? 4 : 10 }
    if (i % 5 !== 0 && i !== 19) dinner.entries[d] = { value: 1 }
    if (i % 7 !== 4) walk.entries[d] = { value: 1 }
  })
  data.growth.habits = [walk, reading, dinner]
  data.diet.profile = { age: 25, height: 168, weight: 61, sex: 'F', level: 1 }
  for (const [code, meal, grams] of [
    ['oats', 'Breakfast', 270],
    ['173424', 'Breakfast', 100],
    ['dal-chawal', 'Lunch', 281],
    ['171284', 'Lunch', 120],
    ['chai', 'Snack', 185],
  ] as [string, Meal, number][]) {
    const food = popular.find((f) => f.code === code)!
    data.diet = logFood(data.diet, food, {
      code,
      id: 'sample-' + code,
      day: today,
      meal,
      grams,
      ...(code === '171284' ? {} : { portion: 0 }),
    })
  }
  data.diet.favorites = ['oats', 'chai']
  data.ledger = {
    currency: 'INR',
    budget: 1200000,
    games: 100000,
    goals: [
      {
        id: 'headphones',
        title: 'New headphones',
        target: 400000,
        date: offset(today, 40),
        note: 'Set aside a little each week.',
        done: false,
      },
    ],
    entries: [
      {
        id: 'lunch',
        day: today,
        amount: 18000,
        category: 'Food',
        method: 'UPI',
        kind: 'expense',
        note: 'Lunch',
      },
      {
        id: 'bus',
        day: today,
        amount: 4000,
        category: 'Travel',
        method: 'Cash',
        kind: 'expense',
        note: 'Bus fare',
      },
      {
        id: 'books',
        day: offset(today, -1),
        amount: 65000,
        category: 'Study',
        method: 'UPI',
        kind: 'expense',
        note: 'Books',
      },
      {
        id: 'saved',
        day: today,
        amount: 160000,
        category: 'Savings',
        method: 'Bank',
        kind: 'saving',
        note: '',
        goalId: 'headphones',
      },
      {
        id: 'pay',
        day: today.slice(0, 8) + '01',
        amount: 1400000,
        category: 'Allowance',
        method: 'Bank',
        kind: 'income',
        note: 'Monthly allowance',
      },
      {
        id: 'games',
        day: offset(today, -3),
        amount: 35000,
        category: 'Games',
        method: 'UPI',
        kind: 'expense',
        note: 'Game pass',
      },
    ],
  }
  const days = lastDays(today, 14)
  const totals = [242, 214, 206, 181, 224, 182, 223, 194, 236, 151, 209, 165, 188, 154]
  const steps = [4610, 8430, 7910, 6800, 7380, 8130, 4700, 5180, 7450, 9240, 5100, 8370, 7120, 6420]
  const sleep = [405, 440, 387, 401, 473, 500, 470, 407, 438, 452, 391, 469, 421, 444]
  const base = [4, 2, 0, 0, 0, 0, 3, 7, 11, 6, 16, 9, 22, 13, 8, 5, 11, 6, 19, 8, 2, 1, 1, 0]
  days.forEach((day, i) => {
    const minutes = totals[i]
    const apps = [
      ['Instagram', 48],
      ['YouTube', 36],
      ['WhatsApp', 24],
      ['Chrome', 17],
      ['Spotify', 13],
      ['Gmail', 9],
      ['Maps', 7],
    ] as const
    const weighted = base.map((v, k) =>
      i === 13 ? v : v === 0 ? 0 : Math.max(0, v + ((k * 3 + i * 7) % 11) - 4),
    )
    const scaled = distribute(minutes, weighted)
    const appMinutes = distribute(
      minutes,
      apps.map((a) => a[1]),
    )
    const usage: Usage = {
      minutes,
      apps: apps.map(([name], k) => ({ name, minutes: appMinutes[k] })),
      pickups: Math.round(minutes / 3.12),
      hourly: scaled,
      source: 'sample',
    }
    data.usage[day] = usage
    data.health[day] = {
      steps: steps[i],
      sleep: sleep[i],
      water: [1250, 1500, 1750, 1000, 1500, 2000, 1750][i % 7],
      mood: [3, 4, 4, 5, 3, 4, 4][i % 7],
      energy: [3, 4, 5, 3][i % 4],
    }
  })
  data.health[today].water = 1500
  data.tasks = [
    { title: 'Morning stretch', category: 'Health', time: '07:00', duration: 10, done: true },
    { title: 'Review project brief', category: 'Work', time: '09:30', duration: 25, done: true },
    { title: 'Take a walk outside', category: 'Health', time: '12:30', duration: 20 },
    { title: 'Finish presentation', category: 'Work', time: '15:00', duration: 45, important: true },
    { title: 'Read 10 pages', category: 'Personal', time: '20:00', duration: 15 },
    { title: 'Plan the weekend', category: 'Personal', time: '10:00', duration: 20, day: offset(today, 1) },
    { title: 'Organize notes', category: 'Study', time: '14:00', duration: 25, day: offset(today, 1) },
    {
      title: 'Evening reflection',
      category: 'Mindfulness',
      time: '19:00',
      duration: 10,
      day: offset(today, -1),
      done: true,
    },
  ].map((t) =>
    makeTask(
      {
        ...t,
        category: t.category as 'Work' | 'Personal' | 'Health' | 'Study' | 'Mindfulness',
        sample: true,
      },
      today,
    ),
  )
  data.sessions = [
    {
      minutes: 25,
      day: today,
      task: 'Review project brief',
      finished: new Date(today + 'T09:55:00').valueOf(),
    },
  ]
  return data
}
function distribute(total: number, values: number[]) {
  const sum = values.reduce((a, b) => a + b, 0)
  let used = 0,
    assigned = 0
  return values.map((v) => {
    used += v
    const target = Math.round((used / sum) * total)
    const n = target - assigned
    assigned = target
    return n
  })
}
