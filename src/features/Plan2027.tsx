import { useMemo, useState } from 'react'
import { Compass, Flag, Moon, Plus, Quote, Sun, Target, TrendingUp } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { formatDate, offset } from '../lib/dates.ts'
import { statement } from '../lib/money.ts'
import { sleepInsights } from '../lib/maintenance.ts'
import { runs } from '../lib/growth.ts'
import type { Quarter } from '../lib/life.ts'

const areaColors = ['#5b8c6e', '#7b6bb0', '#4b7fb5', '#c08a3e', '#c2606a', '#3f8f8a']

export function Plan2027Page({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample } = useApp()
  const life = data.life?.life
  const year = life?.year || String(new Date().getFullYear())
  const [tab, setTab] = useState<'vision' | 'quarters' | 'checkin' | 'report'>('vision')
  const [vision, setVision] = useState(life?.vision ?? '')
  const [areaName, setAreaName] = useState('')
  const [checkinNote, setCheckinNote] = useState('')
  const [wins, setWins] = useState('')
  const [tomorrow, setTomorrow] = useState('')

  function mutate(fn: (l: NonNullable<typeof life>) => NonNullable<typeof life>) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => (d.life && d.life.life ? { ...d, life: { ...d.life, life: fn(d.life.life) } } : d))
  }
  function ensureQuarter(q: 1 | 2 | 3 | 4): Quarter {
    const found = life?.quarters.find((x) => x.quarter === q)
    return found ?? { id: newId(), quarter: q, title: `Quarter ${q}`, milestones: [] }
  }
  function addMilestone(q: 1 | 2 | 3 | 4) {
    const title = window.prompt(`Milestone for Q${q}?`)
    if (!title?.trim()) return
    mutate((l) => {
      const quarters = [...l.quarters]
      const existing = quarters.find((x) => x.quarter === q)
      const next: Quarter = existing
        ? { ...existing, milestones: [...existing.milestones, { id: newId(), title: title.trim().slice(0, 120), done: false }] }
        : { ...ensureQuarter(q), milestones: [{ id: newId(), title: title.trim().slice(0, 120), done: false }] }
      return { ...l, quarters: existing ? quarters.map((x) => (x.quarter === q ? next : x)) : [...quarters, next] }
    })
  }
  function toggleMilestone(q: 1 | 2 | 3 | 4, id: string) {
    mutate((l) => ({
      ...l,
      quarters: l.quarters.map((x) =>
        x.quarter === q ? { ...x, milestones: x.milestones.map((m) => (m.id === id ? { ...m, done: !m.done } : m)) } : x,
      ),
    }))
  }
  function saveCheckin(slot: 'morning' | 'evening') {
    mutate((l) => ({
      ...l,
      checkins: [
        ...l.checkins,
        {
          id: newId(),
          day: today,
          slot,
          note: checkinNote.trim() || undefined,
          wins: slot === 'evening' ? wins.trim() || undefined : undefined,
          tomorrow: slot === 'evening' ? tomorrow.trim() || undefined : undefined,
        },
      ],
    }))
    setCheckinNote('')
    setWins('')
    setTomorrow('')
    toast(slot === 'morning' ? 'Morning check-in saved' : 'Evening reflection saved')
  }

  const report = useMemo(() => {
    const week = { from: offset(today, -6), to: today }
    const month = { from: today.slice(0, 7) + '-01', to: today }
    const q = Math.floor(new Date(today + 'T00:00:00').getMonth() / 3) + 1
    const quarterFrom = `${today.slice(0, 4)}-${String((q - 1) * 3 + 1).padStart(2, '0')}-01`
    const window = (from: string, to: string) => ({
      tasksDone: data.tasks.filter((t) => t.done && t.day >= from && t.day <= to).length,
      tasksOpen: data.tasks.filter((t) => !t.done && t.day >= from && t.day <= to).length,
      sessions: data.sessions.filter((s) => s.day >= from && s.day <= to).reduce((a, s) => a + s.minutes, 0),
      habitsDone: data.growth.habits.reduce(
        (a, h) => a + Object.entries(h.entries).filter(([d, l]) => d >= from && d <= to && (l.value ?? 0) > 0).length,
        0,
      ),
      meals: data.diet.entries.filter((e) => e.day >= from && e.day <= to).length,
      kcal: Math.round(data.diet.entries.filter((e) => e.day === today).reduce((a, e) => {
        const food = data.diet.foods.find((f) => f.code === e.code)
        return a + ((food?.nut.kcal ?? 0) * e.grams) / 100
      }, 0)),
      spent: statement(data.ledger, from, 'week').spent,
      saved: statement(data.ledger, from, 'week').saved,
    })
    return {
      week: window(week.from, week.to),
      month: window(month.from, month.to),
      quarter: window(quarterFrom, today),
      sleep: sleepInsights(data.life?.sleep ?? {}),
      streaks: data.growth.habits.map((h) => ({ name: h.name, ...runs(h, today) })).filter((h) => h.current > 0 || h.best > 0),
    }
  }, [data, today])

  return (
    <div className="page plan-page">
      <header className="page-head">
        <div>
          <h1>
            <Compass size={28} /> {year} plan
          </h1>
          <p>Vision, life areas, quarterly milestones, check-ins and reports grounded in real records.</p>
        </div>
      </header>
      {panels}
      <div className="segmented" role="tablist" aria-label="Plan views">
        {(['vision', 'quarters', 'checkin', 'report'] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
            {t === 'checkin' ? 'Check-ins' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>

      {tab === 'vision' && (
        <div className="stack">
          <section className="card vision-card">
            <h2>
              <Quote size={18} /> Vision for {year}
            </h2>
            <textarea
              value={vision}
              rows={4}
              maxLength={1200}
              placeholder="What would make this a good year? A sentence is enough."
              onChange={(e) => setVision(e.target.value)}
              aria-label="Yearly vision"
            />
            <Button
              onClick={() => {
                mutate((l) => ({ ...l, vision }))
                toast('Vision saved')
              }}
            >
              Save vision
            </Button>
          </section>
          <section className="card">
            <h2>
              <Target size={18} /> Life areas
            </h2>
            <div className="quick-add">
              <Plus size={16} />
              <input value={areaName} onChange={(e) => setAreaName(e.target.value)} placeholder="e.g. Health, Study, Money, Relationships" aria-label="Life area" />
              <Button
                disabled={!areaName.trim()}
                onClick={() => {
                  mutate((l) => ({
                    ...l,
                    areas: [...l.areas, { id: newId(), name: areaName.trim().slice(0, 40), color: areaColors[l.areas.length % areaColors.length] }],
                  }))
                  setAreaName('')
                }}
              >
                Add
              </Button>
            </div>
            <ul className="area-list">
              {(life?.areas ?? []).map((a) => (
                <li key={a.id}>
                  <span className="subject-swatch" style={{ background: a.color }} />
                  {a.name}
                </li>
              ))}
            </ul>
            {(life?.challenges ?? []).length === 0 && <p className="hint small">Add an area, then link tasks, habits and money goals to it.</p>}
          </section>
          <section className="card">
            <h2>
              <Flag size={18} /> Challenges
            </h2>
            <Button
              tone="pale"
              className="small"
              onClick={() => {
                const title = window.prompt('What challenge would help this year?')
                if (!title?.trim()) return
                mutate((l) => ({ ...l, challenges: [...l.challenges, { id: newId(), title: title.trim().slice(0, 120), done: false }] }))
                toast('Challenge added')
              }}
            >
              <Plus size={15} /> Add a challenge
            </Button>
            <ul className="challenge-list">
              {(life?.challenges ?? []).map((c) => (
                <li key={c.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={c.done}
                      onChange={() =>
                        mutate((l) => ({ ...l, challenges: l.challenges.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)) }))
                      }
                    />{' '}
                    {c.title}
                  </label>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}

      {tab === 'quarters' && (
        <div className="quarter-grid">
          {([1, 2, 3, 4] as const).map((q) => {
            const quarter = life?.quarters.find((x) => x.quarter === q)
            const now = Math.floor(new Date(today + 'T00:00:00').getMonth() / 3) + 1 === q
            return (
              <section key={q} className={'card quarter-card' + (now ? ' now' : '')}>
                <div className="spread">
                  <h3>
                    Q{q} {now && <small>· this quarter</small>}
                  </h3>
                  <Button tone="text" className="small" onClick={() => addMilestone(q)}>
                    <Plus size={15} /> Milestone
                  </Button>
                </div>
                {!quarter || !quarter.milestones.length ? (
                  <p className="hint small">No milestones yet.</p>
                ) : (
                  <ul className="milestone-list">
                    {quarter.milestones.map((m) => (
                      <li key={m.id}>
                        <label>
                          <input type="checkbox" checked={m.done} onChange={() => toggleMilestone(q, m.id)} /> {m.title}
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="progress-bar">
                  <i
                    style={{
                      width: `${
                        quarter && quarter.milestones.length
                          ? (quarter.milestones.filter((m) => m.done).length / quarter.milestones.length) * 100
                          : 0
                      }%`,
                    }}
                  />
                </div>
              </section>
            )
          })}
        </div>
      )}

      {tab === 'checkin' && (
        <div className="stack">
          <section className="card checkin-card">
            <h2>
              <Sun size={18} /> Morning
            </h2>
            <textarea
              value={checkinNote}
              onChange={(e) => setCheckinNote(e.target.value)}
              rows={2}
              placeholder="One intention for today"
              aria-label="Morning intention"
            />
            <Button onClick={() => saveCheckin('morning')}>Save morning check-in</Button>
          </section>
          <section className="card checkin-card">
            <h2>
              <Moon size={18} /> Evening
            </h2>
            <textarea value={wins} onChange={(e) => setWins(e.target.value)} rows={2} placeholder="What went well today?" aria-label="Evening wins" />
            <textarea value={tomorrow} onChange={(e) => setTomorrow(e.target.value)} rows={2} placeholder="One thing for tomorrow" aria-label="Tomorrow intention" />
            <Button onClick={() => saveCheckin('evening')}>Save reflection</Button>
          </section>
          <ul className="checkin-list">
            {(life?.checkins ?? [])
              .slice(-14)
              .reverse()
              .map((c) => (
                <li key={c.id} className="card">
                  <small>
                    {formatDate(c.day, { month: 'short', day: 'numeric' })} · {c.slot}
                  </small>
                  {c.note && <p>{c.note}</p>}
                  {c.wins && <p>Wins: {c.wins}</p>}
                  {c.tomorrow && <p>Tomorrow: {c.tomorrow}</p>}
                </li>
              ))}
          </ul>
        </div>
      )}

      {tab === 'report' && (
        <div className="stack">
          <section className="card report-card">
            <h2>
              <TrendingUp size={18} /> This week
            </h2>
            <ul className="report-grid">
              <li>
                <strong>{report.week.tasksDone}</strong> tasks done · {report.week.tasksOpen} open
              </li>
              <li>
                <strong>{report.week.sessions}</strong> focus minutes
              </li>
              <li>
                <strong>{report.week.habitsDone}</strong> habit check-ins
              </li>
              <li>
                <strong>{report.week.meals}</strong> meals logged
              </li>
              <li>
                <strong>₹{(report.week.spent / 100).toFixed(0)}</strong> spent · ₹{(report.week.saved / 100).toFixed(0)} saved
              </li>
            </ul>
            <h3>This month</h3>
            <ul className="report-grid">
              <li>
                <strong>{report.month.tasksDone}</strong> tasks done
              </li>
              <li>
                <strong>{report.month.sessions}</strong> focus minutes
              </li>
              <li>
                <strong>₹{(report.month.spent / 100).toFixed(0)}</strong> spent
              </li>
            </ul>
            <h3>This quarter</h3>
            <ul className="report-grid">
              <li>
                <strong>{report.quarter.tasksDone}</strong> tasks done
              </li>
              <li>
                <strong>{report.quarter.meals}</strong> meals logged
              </li>
              <li>
                <strong>₹{(report.quarter.spent / 100).toFixed(0)}</strong> spent
              </li>
            </ul>
          </section>
          <section className="card">
            <h3>Streaks and habits</h3>
            {report.streaks.length ? (
              <ul className="streak-list">
                {report.streaks.map((s) => (
                  <li key={s.name}>
                    <strong>{s.name}</strong> · current {s.current} · best {s.best} · {s.done} done
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint small">No habit history yet.</p>
            )}
            {report.sleep.average !== undefined && (
              <p className="hint small">Sleep average over the last logged nights: {(report.sleep.average / 60).toFixed(1)} h.</p>
            )}
            <p className="hint small">Every number here comes from your own records. Nothing is estimated or made up.</p>
          </section>
        </div>
      )}
    </div>
  )
}
