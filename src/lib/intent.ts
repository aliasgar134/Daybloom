// Domain-specific text classifier. Each vertical bar separates one labeled
// training example. The vocabulary and nearest neighbours stay on the device.
const examples = {
  plan: 'plan my day|plan my tasks|make a plan|organize my schedule|organize my tasks|organise tasks by priority|what should I do today|build my daily routine|reorder my list|help me plan|fix my schedule|time block my day|schedule my tasks|prioritize my to do list|sort the tasks|balance work with breaks|rearrange my tasks|plan the rest of today|organise my to-do list',
  next: 'what is next|what should I focus on first|where to begin|recommend a task|choose my next task|what to do first|what should I do next|next priority|pick something quick|what can I do in ten minutes|what can i do in 10 minutes|i have 5 minutes|what is most important|what can I get done right now',
  light:
    'make today easier|i am exhausted|make my plan lighter|i am overwhelmed|my energy is low|scale things back|slow down today|i feel tired|i feel drained|lighten my load|i have no motivation|i had a rough night|need a gentler plan|i feel stressed|too many things to do|i am sleepy|i had a bad day|i feel sad',
  screen:
    'how much screen time today|my daily phone use|screen time summary|how many unlocks today|how long was i on my phone|most used apps|screen time|phone habits|time spent on my phone|how much time did i spend on my phone|how much time did i spend|app usage|what app did i use most|what time did i use my phone most|what is my screen time compared to yesterday|my screen habits|time spent on instagram|how many pickups|how long have i spent scrolling',
  cut: 'reduce my screen time|less scrolling|help me use my phone less|cut down on phone time|limit social media|digital detox|stop doomscrolling|spend less time on apps|cut back on screen time|break my phone habit|too much screen time|phone free idea|screen free break|how do i stop scrolling|i am distracted by my phone',
  sleep:
    'how is my sleep|what was my sleep last night|how much did i sleep|sleep goal|average sleep|am i getting enough rest|my bedtime|how well did i sleep|sleep habits|how much more sleep',
  water:
    'water|hydration|drink water|how much water have i had|how much to drink|water goal|did i drink enough|how many glasses|how much water is left',
  steps:
    'how many steps|activity today|do i need to walk|step count|am i moving enough|how far to my step goal|walking progress|steps left|daily steps|movement',
  health:
    'my health|how am i feeling|check my health stats|my energy|show wellness|my mood|health today|my check in|daily health check in|sleep steps water and mood',
  focus:
    'start focus|focus timer|help me focus|i want to focus for 25 minutes|begin a focus session|pomodoro|timer|start a study session|start a timer|deep work time|give me a focus block|when should i concentrate',
  week: 'my week|weekly review|seven day summary|how is my week going|weekly trends|weekly average|my habits this week|screen time this week|past seven days|my progress over the week',
  tasks:
    'show my tasks|my to do list|unfinished tasks|what is due|outstanding tasks|which tasks are left|tasks for tomorrow|what have i done today|tasks planned|how many tasks|completed tasks|what is on my plate|what have i got left',
  summary:
    'how am i doing|daily summary|give me an overview|how was my day|how is my day going|summary|todays progress|daily recap|my stats today|give me an insight|analyze my day',
  add: 'add a task|create a todo|add something to my list|new task|make a reminder|put something on my calendar',
  help: 'what can you do|help me|how do i use this|show examples|are you ai|privacy|who are you|what do you know about me|what can i ask|how does this work|hello|hi bloom|hey|hi',
} as const
export type Intent = keyof typeof examples
const stop = new Set(
  'i a an to of the do does did is are my for on in as at and you me it please can could would be have has had with about am we how what so should get was been any much many this that need want make more show tell'.split(
    ' ',
  ),
)
function vectorize(text: string) {
  const words =
    text
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/to-do/g, 'todo')
      .replace(/check-in/g, 'check in')
      .replace(/screentime/g, 'screen time')
      .replace(/todays/g, 'today')
      .match(/[a-z]+/g) || []
  const result = new Map<string, number>()
  const main = words.filter((w) => !stop.has(w))
  for (let i = 0; i < main.length; i++) {
    const word = main[i].replace(/ies$/, 'y').replace(/([a-z]{3})s$/, '$1')
    result.set(word, 1)
    if (i) result.set(main[i - 1] + ' ' + main[i], 0.92)
    const grams = '^' + word + '$'
    if (word.length >= 4)
      for (let k = 0; k <= grams.length - 3; k++) result.set('#' + grams.slice(k, k + 3), 0.29)
  }
  return result
}
const corpus = (Object.keys(examples) as Intent[]).flatMap((intent) =>
  examples[intent].split('|').map((t) => ({ intent, v: vectorize(t) })),
)
const freq = new Map<string, number>()
for (const { v } of corpus) for (const term of v.keys()) freq.set(term, (freq.get(term) || 0) + 1)
function normalize(v: Map<string, number>) {
  let norm = 0
  for (const [term, n] of v) {
    const weight = n * (1 + Math.log((1 + corpus.length) / (1 + (freq.get(term) || 0))))
    norm += weight ** 2
    v.set(term, weight)
  }
  if (norm) for (const [term, n] of v) v.set(term, n / Math.sqrt(norm))
  return v
}
corpus.forEach((c) => normalize(c.v))
export function classify(message: string): Intent | 'unknown' {
  const query = normalize(vectorize(message))
  const matches = corpus
    .map(({ intent, v }) => {
      let score = 0
      for (const [term, n] of v) score += n * (query.get(term) || 0)
      return { score, intent }
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 7)
  if (matches[0].score < 0.245) return 'unknown'
  const votes = new Map<Intent, number>()
  for (const m of matches) votes.set(m.intent, (votes.get(m.intent) || 0) + m.score ** 4)
  return [...votes].sort((a, b) => b[1] - a[1])[0][0]
}
