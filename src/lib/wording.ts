// Limit spelling repair to a few unambiguous command terms. The original
// message, amounts, free-form task titles and journal entries stay intact.
const terms = [
  'games',
  'gaming',
  'without',
  'expenses',
  'budget',
  'calories',
  'protein',
  'nutrients',
  'nutrition',
  'habits',
  'spending',
  'savings',
  'yesterday',
  'monthly',
  'yearly',
  'tomorrow',
]
const exact = new Set([
  ...terms,
  'game',
  'spent',
  'saving',
  'expense',
  'habit',
  'money',
  'calorie',
  'today',
  'spend',
  'gains',
  'gates',
  'names',
  'grams',
])

// Bounded edit distance includes adjacent letter swaps.
function edits(a: string, b: string) {
  const rows = [Array.from({ length: b.length + 1 }, (_, i) => i)]
  for (let i = 1; i <= a.length; i++) {
    const row = [i],
      prev = rows[i - 1]
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + Number(a[i - 1] !== b[j - 1]))
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        row[j] = Math.min(row[j], rows[i - 2][j - 2] + 1)
    }
    rows.push(row)
  }
  return rows[a.length][b.length]
}
function keyword(token: string, words: string[]) {
  if (exact.has(token)) return token
  let best = 3,
    result = token
  for (const word of words) {
    const tolerance = word.length >= 7 ? 2 : 1
    if (token[0] !== word[0] || Math.abs(token.length - word.length) > tolerance) continue
    // Short words need the same letters or a single missing/extra letter.
    if (
      word.length <= 6 &&
      word.length === token.length &&
      [...word].sort().join('') !== [...token].sort().join('')
    )
      continue
    const d = edits(token, word)
    if (d > tolerance || d > best) continue
    result = d === best ? token : word
    best = d
  }
  return result
}
export function journalWording(input: string) {
  return input.replace(/\b[a-z]{4,13}\b/gi, (original) => {
    const token = original.toLowerCase()
    if (token.startsWith('on') && token.length >= 6) {
      const word = keyword(token.slice(2), ['games', 'gaming'])
      if (['game', 'games', 'gaming'].includes(word)) return 'on ' + word
    }
    const word = keyword(token, terms)
    return word === token ? original : word
  })
}
