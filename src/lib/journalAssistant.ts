import { dailyHabits, complete, mark, suggestions } from './growth.ts'
import {
  diary,
  keys,
  labelNut,
  mealNow,
  meals,
  nutrients,
  references,
  searchFoods,
  scale,
  sumNutrition,
  type Food,
} from './food.ts'
import { matches } from './limits.ts'
import { duration, labelDay, offset } from './dates.ts'
import {
  minor,
  money,
  statement,
  shiftPeriod,
  monthBudget,
  balance,
  type Period,
  type SpendKind,
} from './money.ts'
import type { Day } from './model.ts'
import type { Reply } from './assistant.ts'
import { journalWording } from './wording.ts'

export const sensitive = (text: string) =>
  /\b(?:p[\s.-]*[o0][\s.-]*r[\s.-]*n(?:o|ographic|ography)?|masturbat\w*|erectile|sex(?:ual)?\s+(?:health|addiction|function)|private (?:log|check.in))\b/i.test(
    text,
  )

const expenses: Record<SpendKind, RegExp> = {
  Games: /\b(?:gam(?:e|es|ing)|in.game|gamepass|skins?|robux|gems|battle pass|game pass|bgmi|free fire)\b/i,
  Food: /\b(?:food|lunch|chai|coffee|breakfast|dinner|meals?|canteen|groceries|snacks?|restaurant|zomato|swiggy)\b/i,
  Travel: /\b(?:travel|bus|fare|taxi|ola|uber|petrol|fuel|metro|train|transport)\b/i,
  Shopping: /\b(?:shopping|clothes|clothing|shoes|amazon|flipkart)\b/i,
  Bills: /\b(?:bills?|recharge|data plan|subscriptions?|electricity|rent)\b/i,
  Health: /\b(?:health|pharmacy|clinic|medicine)\b/i,
  Study: /\b(?:books?|study|tuition|courses?|school)\b/i,
  Entertainment: /\b(?:entertainment|movies?|netflix|cinema)\b/i,
  Home: /\b(?:home|house)\b/i,
  Other: /\bother\b/i,
}
function moneyAnswer(text: string, day: Day): Reply | null {
  const {
    stamp,
    data: { ledger },
  } = day
  const fmt = (n: number) => money(n, ledger.currency)
  const category = (Object.keys(expenses) as SpendKind[]).find((c) => expenses[c].test(text))
  const t = text.replace(/’/g, "'")
  const record =
    /\b(?:spent|spend|paid|bought|cost me|expense|purchased|record a purchase)\b/i.test(
      t.replace(/\b(?:got|was|been) paid\b/gi, ''),
    ) || /^log (?:₹|rs\.?|inr)/i.test(t)
  const currency = /(?:₹|\b(?:inr|rupees?|rs\.?)\b)/i.test(t)
  const received =
    /\b(?:earned|earn|(?:got|was|been) paid|salary|income|pocket money|allowance|cashback)\b/i.test(t) ||
    (/\b(?:i got|received)\b/i.test(t) && (currency || /\b(?:money|cash|gift)\b/i.test(t)))
  const deposit =
    /\b(?:saved|put aside|deposited|put away)\b/i.test(t) &&
    (currency ||
      /\b(?:savings?|wish|goal|money|cash)\b/i.test(t) ||
      /\d+\s*(?:k|lakh)?\s+(?:for|towards?|into)\b/i.test(t))
  const isMoney =
    record ||
    received ||
    deposit ||
    currency ||
    /\b(?:income|salary|allowance|cash|tally|cashback|expenses|budget\w*|spending|saved|savings?|money|purchase|transactions?)\b/i.test(
      t,
    )
  if (!isMoney && !(category === 'Games' && /\b(?:monthly limit|afford)\b/i.test(t))) return null
  if (
    /(?:screen time|time spent|minutes? spent|hours? spent|spent (?:on )?(?:my )?(?:phone|screen)|how (?:long|much time)|\d+\s*(?:minutes?|mins?|hours?|hrs?|h)\b)/i.test(
      t,
    ) &&
    !currency
  )
    return null
  const budget = monthBudget(ledger, stamp)
  const amtText = t
    .replace(/\b\d{4}-\d\d-\d\d\b/g, '')
    .match(/(?:₹\s*|(?:inr|rs\.?)\s*)?(\d[\d,]*(?:\.\d+)?)(?:\s*(k|lakh|thousand))?\b/i)
  const amount = amtText ? minor(amtText[1]) : null
  const value = amount && amount * (amtText?.[2] ? (amtText[2].toLowerCase() === 'lakh' ? 100000 : 1000) : 1)
  if (
    (currency && ledger.currency !== 'INR') ||
    (/[$€£]/.test(t) && !t.includes({ USD: '$', EUR: '€', GBP: '£', PKR: 'Rs', INR: '₹' }[ledger.currency]))
  ) {
    return {
      text:
        'Your ledger uses ' +
        ledger.currency +
        '. Check the amount in that currency before entering it. I don’t convert exchange rates.',
      action: { kind: 'journal', page: 'tally', label: 'Open Tally' },
    }
  }
  const targetName = t
    .match(
      /\b(?:for|towards?|into)\s+(?:(?:a|an|my|the)\s+)?(.+?)(?:\s+(?:by|on|yesterday|today|tomorrow|at)\b.*|[!?.]*)$/i,
    )?.[1]
    ?.trim()
    .slice(0, 100)
  const suggested =
    targetName && !/^\d/.test(targetName) ? targetName[0].toUpperCase() + targetName.slice(1) : undefined
  if (
    !deposit &&
    /\b(?:saving(?:s)? goal|wish ?list|save up|collect|want to save|saving for|start saving)\b/i.test(t)
  ) {
    const goal = ledger.goals.find((g) => t.toLowerCase().includes(g.title.toLowerCase()))
    if (goal)
      return {
        text: goal.title + ' · ' + fmt(balance(ledger, goal.id)) + ' saved of ' + fmt(goal.target) + '.',
        action: { kind: 'draft', panel: { kind: 'transaction', goalId: goal.id }, label: 'Review deposit' },
      }
    return {
      text:
        'Choose a target' +
        (value && value <= 1e11 ? ' of ' + fmt(value) : '') +
        ' and an optional date. Tally can work out how much to put aside each day.',
      action: {
        kind: 'draft',
        panel: {
          kind: 'savings',
          target: value && value <= 1e11 ? value : undefined,
          ...(suggested ? { suggested } : {}),
        },
        label: 'Set a goal',
      },
    }
  }
  if (
    /\b(?:set|change|adjust|edit|reduce|limit|update|create)\b/i.test(t) &&
    /\b(?:limit|budget|budgets|spending cap)\b/i.test(t) &&
    !/\bwhat\b/i.test(t)
  ) {
    return {
      text: 'Set your total monthly budget and an optional Games limit. Set Games to zero for a no-spend month.',
      action: { kind: 'draft', panel: { kind: 'budget' }, label: 'Edit budgets' },
    }
  }
  if (
    /\b(?:afford|can i (?:buy|spend)|should i (?:buy|spend)|want to buy|left to spend|remaining budget|budget left|have left)\b/i.test(
      t,
    )
  ) {
    const remaining = budget.remaining
    const game = category === 'Games' && budget.gamesLeft != null ? budget.gamesLeft : null
    const over = !!value && ((remaining != null && value > remaining) || (game !== null && value > game))
    const say = (n: number) => fmt(Math.abs(n)) + (n < 0 ? ' over' : ' left')
    return {
      text:
        (remaining != null ? 'Overall budget · ' + say(remaining) : 'No overall budget set.') +
        (game == null ? '' : '\nGames · ' + say(game)) +
        (over ? '\nThat purchase exceeds a recorded limit.' : '') +
        '\n\nCheck upcoming bills and ask first if the money is shared. Try waiting a day before deciding.',
      action: {
        kind: 'draft',
        panel: { kind: 'savings', target: value && value <= 1e11 ? value : undefined },
        label: 'Save as a wish',
      },
    }
  }
  const asking =
    /\b(?:how much|did i|have i|what|which|total|show|compare|do i|could i|summari[sz]e)\b/i.test(t)
  if (
    (record || ((received || deposit) && value)) &&
    !asking &&
    (!/\?/.test(t) || /^can you (?:log|record|add)/i.test(t))
  ) {
    const date = t.match(/\b\d{4}-\d\d-\d\d\b/)?.[0]
    const when = /yesterday/i.test(t) ? offset(stamp, -1) : date || stamp
    if (
      when > stamp ||
      when < '2000-01-01' ||
      Number.isNaN(Date.parse(when)) ||
      new Date(when).toISOString().slice(0, 10) !== when ||
      /tomorrow/i.test(t)
    ) {
      return {
        text: 'Use a past or current date for an entry. For something you might buy, save a wish first.',
        action: { kind: 'journal', page: 'tally', label: 'Open Tally' },
      }
    }
    const preset =
      value &&
      value <= 1e11 &&
      !/-\s*(?:₹\s*)?\d/.test(t.replace(date || '', '')) &&
      !/\d+\s+(?:items|games|tickets|books)\b/i.test(t)
        ? value
        : undefined
    if (deposit && !record) {
      const goal = ledger.goals.find((g) => t.toLowerCase().includes(g.title.toLowerCase()))
      if (!goal && !ledger.goals.length) {
        return {
          text: 'Make a goal first, then record the amount you put aside as a deposit.',
          action: { kind: 'draft', panel: { kind: 'savings', suggested }, label: 'Set a goal' },
        }
      }
      return {
        text:
          'Check the savings goal and the amount you put aside' +
          (preset ? ' (' + fmt(preset) + ')' : '') +
          '. A deposit changes your savings balance without counting as an expense.',
        action: {
          kind: 'draft',
          panel: { kind: 'transaction', entryKind: 'saving', goalId: goal?.id, amount: preset, day: when },
          label: 'Review deposit',
        },
      }
    }
    if (received && !record) {
      const source = /pocket money|allowance/i.test(t)
        ? 'Allowance'
        : /cashback/i.test(t)
          ? 'Cashback'
          : /gift/i.test(t)
            ? 'Gift'
            : /earned|salary|(?:got|was|been) paid/i.test(t)
              ? 'Pay'
              : 'Other'
      return {
        text:
          'Review ' +
          (preset ? fmt(preset) + ' ' : '') +
          'as income. Check the source, date and payment method before saving.',
        action: {
          kind: 'draft',
          panel: { kind: 'transaction', entryKind: 'income', source, amount: preset, day: when },
          label: 'Review income',
        },
      }
    }
    return {
      text:
        (preset
          ? 'Review ' + fmt(preset) + (category ? ' for ' + category : '') + '.'
          : 'Enter the exact purchase amount in Tally.') +
        ' Check the date and payment method before saving.' +
        (category === 'Games'
          ? ' If you used someone else’s money, check the receipts and talk to them about it.'
          : ''),
      action: {
        kind: 'draft',
        panel: {
          kind: 'transaction',
          day: when,
          category: category || 'Other',
          amount: preset,
          ...(/without|shared|permission|review later|didn.t ask/i.test(t) ? { review: true } : {}),
        },
        label: 'Review expense',
      },
    }
  }
  if (/\b(?:budget|budgets)\b/i.test(t) && !asking) {
    return {
      text:
        budget.daily == null
          ? 'No overall budget set. Choose an amount that leaves room for bills and savings.'
          : fmt(budget.spent) +
            ' spent so far this month. Spreading the remaining budget evenly leaves ' +
            fmt(budget.daily) +
            ' a day, including today.',
      action: { kind: 'draft', panel: { kind: 'budget' }, label: 'Review budgets' },
    }
  }
  const period: Period = /year|annual/i.test(t)
    ? 'year'
    : /week/i.test(t)
      ? 'week'
      : /day|daily/i.test(t)
        ? 'day'
        : 'month'
  const last = /\b(?:last|previous|yesterday)\b/i.test(t)
  const scope = last ? shiftPeriod(stamp, period, -1) : stamp
  const name = period === 'day' ? (last ? 'yesterday' : 'today') : (last ? 'last ' : 'this ') + period
  const stats = statement(ledger, scope, period)
  const saving = /\bsav(?:ed|ings?)\b/i.test(t)
  const income = received || /income|earned|earn\b/i.test(t)
  const total = saving
    ? stats.saved
    : income
      ? stats.income
      : category
        ? (stats.byCategory[category] ?? 0)
        : stats.spent
  const desc = saving ? 'net savings' : income ? 'income' : 'spending' + (category ? ' on ' + category : '')
  const top = stats.categories[0]
  return {
    text: stats.entries.length
      ? 'Recorded ' +
        desc +
        ' ' +
        name +
        ' · ' +
        fmt(total) +
        '.' +
        (!category && top && !saving && !income
          ? '\nLargest category · ' + top[0] + ' at ' + fmt(top[1]) + '.'
          : '') +
        (category === 'Games' && period === 'month' && !last && ledger.games != null
          ? '\nGames limit · ' + fmt(ledger.games) + '.'
          : '')
      : 'No Tally entries ' + name + '. Add the purchases or income you want to track.',
    action: { kind: 'journal', page: 'tally', label: 'Open Tally' },
  }
}

const singleFood =
  /\b(calories|kcal|protein|fats?|carbs?|fibre|fiber|iron|sodium|potassium|vitamin c|calcium) (?:are |is )?(?:in|for) (?:(\d+(?:\.\d+)?)\s*(g(?:rams?)?\b)?\s*)?(.+)/i

export function specificFoodQuestion(text: string) {
  const match = journalWording(text)
    .trim()
    .replace(/[.!?]+$/, '')
    .match(singleFood)
  return match && !/^(?:my|today|yesterday|breakfast|lunch|dinner|snacks?)\b/i.test(match[4]) ? match : null
}

function nutritionAnswer(text: string, day: Day, catalogue: Food[]): Reply | null {
  const diet = day.data.diet
  const t = text.trim().replace(/[.!?]+$/, '')
  const date = /yesterday/i.test(t) ? offset(day.stamp, -1) : day.stamp
  const meal = meals.find((m) => new RegExp('\\b' + m + 's?\\b', 'i').test(t))
  const ref = references(diet.profile)
  const ask =
    /\b(?:kcal|calories?|macros?|nutrition|nutrients?|protein|carbs?|fats?|fib(?:er|re)|vitamin|iron|calcium|potassium|sodium|food diary|i eat|i ate|meals?|what did i have|how much to eat|what should i eat)\b/i.test(
      t,
    )
  const log = t.match(
    /^(?:please )?(?:i (?:ate|had|just ate)|log|record|add food|i'm eating|i’m eating)\s+(.+)$/i,
  )
  const nutritionProfile: Reply['action'] = {
    kind: 'draft',
    panel: { kind: 'profileFood' },
    label: 'Review nutrition profile',
  }
  const diaryLink: Reply['action'] = { kind: 'journal', page: 'food', label: 'Open food diary' }
  if (
    ask &&
    /\b(?:body|personal|height|calorie needs?|daily needs?|how (?:much|many).*(?:need|should|require)|target|recommend|maintenance|based on my|estimate my|should i eat)\b/i.test(
      t,
    )
  ) {
    if (!ref)
      return {
        text: 'If you’re 19 or older, you can enter age, height, weight, activity and the equation that fits you to estimate maintenance needs. You can also use the diary without targets.',
        action: nutritionProfile,
      }
    return {
      text:
        'Your adult maintenance estimate is about ' +
        labelNut(ref.reference, 'kcal') +
        ' a day. Reference amounts include ' +
        labelNut(ref.reference, 'protein') +
        ' of protein and ' +
        labelNut(ref.reference, 'fiber') +
        ' of fibre. Individual needs vary. A dietitian can help with personal targets.',
      action: nutritionProfile,
    }
  }
  if (
    (log &&
      !/\b(?:water|glasses|ml|millilitres?|litres?|steps?|sleep|hours?|minutes?|mood|energy|check.in|screen|phone|usage|bed|focus)\b/i.test(
        t,
      )) ||
    /^(?:add|log) (?:food|a meal|meal)$/i.test(t)
  ) {
    const rest = (log?.[1] || '')
      .replace(/^(?:food|a meal|my meal)\b/i, '')
      .replace(/\b(?:today|yesterday|(?:for |at |as (?:a )?)?(?:breakfast|lunch|snack|dinner))\b/gi, '')
      .trim()
    const amt = rest.match(
      /^(?:(\d+(?:\.\d+)?)\s*(grams?|g\b|servings? of\b)?|(?:one|an?)\s+)(?:\s*of\s+)?\s*/i,
    )
    const query = rest
      .replace(amt?.[0] || '', '')
      .trim()
      .slice(0, 90)
    if (
      !log ||
      /^i (?:ate|had|just ate|.m eating)/i.test(t) ||
      meal ||
      amt ||
      !query ||
      searchFoods(query, diet, catalogue).length
    ) {
      const qty = Number(amt?.[1] || 1)
      const grams = !!amt?.[2] && amt[2].toLowerCase().startsWith('g')
      return {
        text: 'Choose the food that matches what you ate. Review the portion and meal before logging it.',
        action: {
          kind: 'draft',
          panel: {
            kind: 'food',
            query,
            qty: amt && qty > 0 && qty <= 10000 ? qty : undefined,
            grams,
            day: date,
            meal: meal || mealNow(day.now),
          },
          label: 'Review food',
        },
      }
    }
  }
  if (!ask && !/^what (?:was|is) (?:my )?(?:breakfast|lunch|dinner|snack)/i.test(t)) return null
  const specific = specificFoodQuestion(t)
  if (specific) {
    const [, nutrient, number, grams, description] = specific
    const q = description
      .replace(/^(?:an? |one |of )/i, '')
      .trim()
      .slice(0, 90)
    const food = q && searchFoods(q, diet, catalogue)[0]
    const qty = Number(number || 1)
    const weight = food && qty * (grams ? 1 : food.portions[0]?.[1] || 100)
    if (food && weight && weight >= 0.1 && weight <= 10000 && (grams || food.portions.length || !number)) {
      const nut = scale(food.nut, weight)
      const normalized = nutrient
        .toLowerCase()
        .replace('fiber', 'fibre')
        .replace(/^carb$/, 'carbs')
        .replace(/^fats$/, 'fat')
      const key = keys.find((k) => nutrients[k][0].toLowerCase() === normalized) || 'kcal'
      return {
        text:
          food.name +
          ' · ' +
          Number(weight.toFixed(2)) +
          ' g. Estimated ' +
          labelNut(nut, 'kcal') +
          (key === 'kcal'
            ? ''
            : nut[key] != null
              ? ' and ' +
                labelNut(nut, key) +
                ' of ' +
                (key === 'vitaminC' ? 'vitamin C' : nutrients[key][0].toLowerCase())
              : '. ' + nutrients[key][0] + ' is unlisted for this food') +
          '. Check the serving size against your food.',
        action: {
          kind: 'draft',
          panel: { kind: 'food', query: q, qty: number ? qty : undefined, grams: !!grams },
          label: 'Check serving',
        },
      }
    }
    return {
      text: 'Search the offline food library and select a preparation and serving size to see its nutrition.',
      action: { kind: 'draft', panel: { kind: 'food', query: q }, label: 'Find food' },
    }
  }
  const result = diary(diet, date)
  const items = meal ? result.items.filter((i) => i.entry.meal === meal) : result.items
  if (!items.length)
    return {
      text:
        'No ' +
        (meal?.toLowerCase() || 'food') +
        ' logged ' +
        labelDay(date, day.stamp).toLowerCase() +
        '. You can pick a food or add the values from its label.',
      action: { kind: 'draft', panel: { kind: 'food', day: date, meal }, label: 'Add food' },
    }
  const { totals, partial } = sumNutrition(items.map((i) => i.nut))
  const list = items
    .slice(0, 7)
    .map((i) => i.food.name + ' · ' + labelNut(i.nut, 'kcal'))
    .join('\n')
  const requested = keys.filter(
    (k) =>
      k !== 'kcal' &&
      (t.toLowerCase().includes(nutrients[k][0].toLowerCase()) || t.toLowerCase().includes(k.toLowerCase())),
  )
  const totalsText = (requested.length ? requested : (['protein', 'carb', 'fat'] as const))
    .map(
      (k) =>
        nutrients[k][0] +
        ' ' +
        (totals[k] == null ? 'unavailable' : labelNut(totals, k) + (partial.has(k) ? ' (partial)' : '')),
    )
    .join(' · ')
  return {
    text:
      labelDay(date, day.stamp) +
      (meal ? ' · ' + meal : '') +
      ' · ' +
      labelNut(totals, 'kcal') +
      ' logged\n' +
      totalsText +
      '\n\n' +
      list +
      (items.length > 7 ? '\nAnd ' + (items.length - 7) + ' more.' : ''),
    action: diaryLink,
  }
}

export function journalAnswer(text: string, day: Day, catalogue: Food[] = []): Reply | null {
  const { data, stamp } = day
  if (sensitive(text))
    return {
      text: 'You can explore this in a separate private check-in.',
      action: { kind: 'draft', panel: { kind: 'private', guide: true }, label: 'Open privately' },
    }
  if (
    /^(?:please )?(?:remind|schedule|move|mark|complete|reschedule|postpone|finish|add (?:a |an )?(?:task|reminder|to-?do))\b/i.test(
      text,
    )
  )
    return null
  text = journalWording(text)
  if (
    /\b(?:new year|resolutions?|yearly plan|goals? for (?:this|next) year|(?:plan|improve|goals?).*20\d\d|improve myself|self.improvement)\b/i.test(
      text,
    )
  ) {
    const year = /next year/i.test(text)
      ? String(Number(stamp.slice(0, 4)) + 1)
      : text.match(/\b20\d\d\b/)?.[0] || stamp.slice(0, 4)
    const open = data.growth.plans.find((p) => p.year === year && !complete(p))
    const recent = data.usage[stamp]
    const budget = monthBudget(data.ledger, stamp)
    const idea =
      (budget.gamesLeft != null && budget.gamesLeft < 0) || /spend|money|gam(?:es|ing)/i.test(text)
        ? 0
        : /sleep|bed/i.test(text) || (data.health[stamp]?.sleep ?? 1440) < data.goals.sleep
          ? 1
          : /read|book/i.test(text)
            ? 3
            : /study|school/i.test(text)
              ? 4
              : /cook|meal/i.test(text)
                ? 5
                : 2
    const title = suggestions[idea]
    const tip =
      idea === 2 && recent ? 'You logged ' + duration(recent.minutes) + ' of phone time today. ' : ''
    if (open && !/new goal|another|new idea/i.test(text))
      return {
        text:
          'Your ' +
          year +
          ' goal is “' +
          open.title +
          '”. Try this step next — ' +
          open.steps.find((s) => !s.done)!.title +
          '.',
        action: { kind: 'journal', page: 'year', label: 'Review yearly plan' },
      }
    return {
      text:
        tip +
        'One idea for ' +
        year +
        ' is “' +
        title.title +
        '”. Start with one step — ' +
        title.steps[0] +
        '. You can edit every step before saving.',
      action: { kind: 'draft', panel: { kind: 'plan', year, idea }, label: 'Review goal' },
    }
  }
  const spending = moneyAnswer(text, day)
  if (spending) return spending
  if (
    /\b(?:habit|habits|streaks?|daily routines?)\b/i.test(text) &&
    !/\b(?:phone|screen|sleep|eating)\b/i.test(text)
  ) {
    const { list, count, done } = dailyHabits(data.growth, stamp)
    const next = list.find((h) => mark(h, stamp) !== 'done')
    return {
      text: count
        ? done +
          ' of ' +
          count +
          ' scheduled habits complete today.' +
          (next
            ? ' Next up · ' +
              next.name +
              (next.kind === 'count'
                ? ' (' + (next.entries[stamp]?.value || 0) + ' / ' + next.target + ' ' + next.unit + ')'
                : '') +
              '.'
            : '')
        : 'No habits due today. Try starting with one small daily action.',
      action: { kind: 'journal', page: 'habits', label: 'Review habits' },
    }
  }
  if (
    /(?:app timer|app limit|limit (?:my )?use of|limit (?:instagram|youtube|whatsapp)|set (?:an? )?.*limit (?:on|for))/i.test(
      text,
    )
  ) {
    const app = data.usage[stamp]?.apps.find((a) => text.toLowerCase().includes(a.name.toLowerCase()))
    const limit = app && data.limits.find((l) => matches(l, app))
    return {
      text: 'Choose a daily limit. Daybloom can remind you when you reach it. Use Android app timers for blocking.',
      action: { kind: 'draft', panel: { kind: 'limit', app, limit }, label: 'Review app limit' },
    }
  }
  if (/(?:urge|take a minute|pause for a minute|stop scrolling now)/i.test(text))
    return {
      text: 'Give yourself one minute before deciding what to do next.',
      action: { kind: 'draft', panel: { kind: 'pause' }, label: 'Take a minute' },
    }
  if (/calendar|daily note/i.test(text))
    return {
      text: 'Select a date to review tasks and write a daily note.',
      action: { kind: 'journal', page: 'calendar', label: 'Open calendar' },
    }
  return nutritionAnswer(text, day, catalogue)
}
