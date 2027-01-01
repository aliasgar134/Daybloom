const pad = (value: number) => String(value).padStart(2, '0')
export function localDate(d: Date = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}
export function dateOf(day: string) {
  return new Date(day + 'T12:00:00')
}
export function offset(day: string, amount: number) {
  const d = dateOf(day)
  d.setDate(d.getDate() + amount)
  return localDate(d)
}
export function lastDays(day: string, count: number) {
  return Array.from({ length: count }, (_, i) => offset(day, i - count + 1))
}
export function labelDay(day: string, today: string, includeWeekday = true) {
  if (day === today) return 'Today'
  if (day === offset(today, -1)) return 'Yesterday'
  if (day === offset(today, 1)) return 'Tomorrow'
  return formatDate(
    day,
    includeWeekday
      ? { weekday: 'short', month: 'short', day: 'numeric' }
      : { month: 'short', day: 'numeric' },
  )
}
export function formatDate(
  day: string,
  opts: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' },
) {
  return dateOf(day).toLocaleDateString('en-US', opts)
}
export function minsOf(time: string) {
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}
export function hhmm(n: number) {
  return `${pad(Math.floor(n / 60) % 24)}:${pad(n % 60)}`
}
export function clock(time: string) {
  const [h, m] = time.split(':').map(Number)
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`
}
export function duration(minutes: number) {
  const n = Math.round(minutes)
  const h = Math.floor(n / 60),
    m = n % 60
  return [h ? h + 'h' : '', m || !h ? m + 'm' : ''].filter(Boolean).join(' ')
}
export function countdown(seconds: number) {
  const n = Math.max(0, Math.ceil(seconds))
  return `${pad(Math.floor(n / 60))}:${pad(n % 60)}`
}
export function waterAmount(ml: number) {
  return ml === 0 || ml >= 1000 ? parseFloat((ml / 1000).toFixed(3)) + ' L' : ml + ' ml'
}
export function prettyCount(n: number) {
  return n.toLocaleString('en-US')
}
export function dayMinutes(now: Date) {
  return now.getHours() * 60 + now.getMinutes()
}
export function greeting(now: Date) {
  const h = now.getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}
