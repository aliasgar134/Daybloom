import { useMemo, useState } from 'react'
import { BookMarked, CalendarDays, GraduationCap, Plus, Timer, Trash2 } from 'lucide-react'
import { Button, IconButton } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { formatDate, offset } from '../lib/dates.ts'
import { weekdays } from '../lib/growth.ts'

const colors = ['#5b8c6e', '#7b6bb0', '#4b7fb5', '#c08a3e', '#c2606a']
const topicStatus = ['Not started', 'Learning', 'Confident']

export function StudyPage({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample, open } = useApp()
  const study = data.life?.study
  const [tab, setTab] = useState<'subjects' | 'exams' | 'timetable'>('subjects')
  const [subjectId, setSubjectId] = useState<string>('')
  const [topicTitle, setTopicTitle] = useState('')
  const [examTitle, setExamTitle] = useState('')
  const [examDate, setExamDate] = useState(offset(today, 7))

  const subjects = study?.subjects ?? []
  const active = subjects.find((s) => s.id === subjectId) ?? subjects[0]
  const topics = useMemo(() => (study?.topics ?? []).filter((t) => t.subjectId === active?.id), [study, active])

  function mutateStudy(fn: (s: NonNullable<typeof study>) => NonNullable<typeof study>) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => (d.life ? { ...d, life: { ...d.life, study: fn(d.life.study) } } : d))
  }
  function addSubject() {
    const name = window.prompt('Subject name?')
    if (!name?.trim()) return
    const id = newId()
    mutateStudy((s) => ({
      ...s,
      subjects: [...s.subjects, { id, name: name.trim().slice(0, 80), color: colors[s.subjects.length % colors.length], cover: 0 }],
    }))
    setSubjectId(id)
    toast('Subject created')
  }
  function addTopic() {
    if (!active || !topicTitle.trim()) return
    mutateStudy((s) => ({
      ...s,
      topics: [...s.topics, { id: newId(), subjectId: active.id, title: topicTitle.trim().slice(0, 120), status: 0, exercises: 0, exercisesOk: 0 }],
    }))
    setTopicTitle('')
  }
  function cycleTopic(id: string) {
    mutateStudy((s) => ({
      ...s,
      topics: s.topics.map((t) => (t.id === id ? { ...t, status: ((t.status + 1) % 3) as 0 | 1 | 2 } : t)),
    }))
  }
  function addExam() {
    if (!active || !examTitle.trim()) return
    mutateStudy((s) => ({
      ...s,
      exams: [...s.exams, { id: newId(), subjectId: active.id, title: examTitle.trim().slice(0, 120), date: examDate }],
    }))
    setExamTitle('')
    toast('Exam added')
  }
  function recordGrade(id: string) {
    const raw = window.prompt('Grade out of 100?')
    const value = Number(raw)
    if (!raw || !Number.isFinite(value) || value < 0 || value > 100) return
    mutateStudy((s) => ({ ...s, exams: s.exams.map((e) => (e.id === id ? { ...e, grade: value } : e)) }))
  }

  const upcoming = (study?.exams ?? []).filter((e) => e.date >= today).sort((a, b) => a.date.localeCompare(b.date))
  const covered = topics.filter((t) => t.status === 2).length
  const examWeighted = (() => {
    const graded = (study?.exams ?? []).filter((e) => e.grade !== undefined)
    if (!graded.length) return undefined
    const totalWeight = graded.reduce((a, e) => a + (e.weight || 1), 0)
    return graded.reduce((a, e) => a + (e.grade ?? 0) * (e.weight || 1), 0) / totalWeight
  })()

  return (
    <div className="page study-page">
      <header className="page-head">
        <div>
          <h1>
            <GraduationCap size={28} /> Study
          </h1>
          <p>Subjects, topics, exams, grades and the weekly timetable.</p>
        </div>
        <div className="actions">
          <Button onClick={addSubject}>
            <Plus size={16} /> Subject
          </Button>
        </div>
      </header>
      {panels}
      {!subjects.length ? (
        <section className="card empty">
          <h3>No subjects yet</h3>
          <p>Add a subject to track topics, exercises and exams. Notes and focus sessions can be linked to it.</p>
        </section>
      ) : (
        <>
          <div className="chip-row subject-chips">
            {subjects.map((s) => (
              <button key={s.id} className={s.id === active?.id ? 'on' : ''} onClick={() => setSubjectId(s.id)}>
                <i style={{ background: s.color }} /> {s.name}
              </button>
            ))}
          </div>
          <div className="segmented" role="tablist" aria-label="Study views">
            {(['subjects', 'exams', 'timetable'] as const).map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? 'on' : ''} onClick={() => setTab(t)}>
                {t[0].toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>

          {tab === 'subjects' && active && (
            <div className="stack">
              <section className="card">
                <div className="spread">
                  <h2>{active.name}</h2>
                  <Button
                    tone="pale"
                    className="small"
                    onClick={() => open({ kind: 'focus', minutes: 25 })}
                    title="Start a linked focus session"
                  >
                    <Timer size={15} /> Focus
                  </Button>
                </div>
                <p className="hint small">
                  {topics.length} topics · {covered} confident · {topics.length ? Math.round((covered / topics.length) * 100) : 0}% covered
                </p>
                <div className="progress-bar">
                  <i style={{ width: `${topics.length ? (covered / topics.length) * 100 : 0}%` }} />
                </div>
              </section>
              <div className="quick-add">
                <Plus size={16} />
                <input
                  value={topicTitle}
                  onChange={(e) => setTopicTitle(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addTopic()}
                  placeholder="Add a topic, e.g. “Thermodynamics”"
                  aria-label="Add topic"
                />
                <Button onClick={addTopic} disabled={!topicTitle.trim()}>
                  Add
                </Button>
              </div>
              <ul className="topic-list">
                {topics.map((t) => (
                  <li key={t.id} className="card">
                    <button className="topic-main" onClick={() => cycleTopic(t.id)}>
                      <span className={'status-dot s' + t.status} />
                      <strong>{t.title}</strong>
                      <small>{topicStatus[t.status]}</small>
                    </button>
                    <IconButton
                      label="Remove topic"
                      onClick={() => mutateStudy((s) => ({ ...s, topics: s.topics.filter((x) => x.id !== t.id) }))}
                    >
                      <Trash2 size={15} />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {tab === 'exams' && (
            <div className="stack">
              <section className="card">
                <div className="quick-add">
                  <Plus size={16} />
                  <input value={examTitle} onChange={(e) => setExamTitle(e.target.value)} placeholder="Exam or assignment title" aria-label="Exam title" />
                  <input type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} aria-label="Exam date" />
                  <Button onClick={addExam} disabled={!examTitle.trim()}>
                    Add
                  </Button>
                </div>
                {examWeighted !== undefined && <p className="hint small">Weighted average of graded exams: {examWeighted.toFixed(1)}</p>}
              </section>
              {!upcoming.length ? (
                <section className="card empty">
                  <h3>No upcoming exams</h3>
                  <p>Exam dates and grades are shown here and in the Calendar.</p>
                </section>
              ) : (
                <ul className="exam-list">
                  {upcoming.map((e) => {
                    const subject = subjects.find((s) => s.id === e.subjectId)
                    const days = Math.round((new Date(e.date + 'T00:00:00').getTime() - new Date(today + 'T00:00:00').getTime()) / 86400000)
                    return (
                      <li key={e.id} className="card exam-row">
                        <span className="subject-swatch" style={{ background: subject?.color }} />
                        <div>
                          <strong>{e.title}</strong>
                          <small>
                            {subject?.name} · {formatDate(e.date, { month: 'short', day: 'numeric' })} ·{' '}
                            {days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}
                          </small>
                        </div>
                        <Button tone="text" className="small" onClick={() => recordGrade(e.id)}>
                          {e.grade === undefined ? 'Add grade' : `${e.grade}%`}
                        </Button>
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )}

          {tab === 'timetable' && (
            <div className="stack">
              <section className="card">
                <h3>
                  <CalendarDays size={16} /> Weekly timetable
                </h3>
                <table className="timetable">
                  <thead>
                    <tr>
                      <th scope="col">Day</th>
                      <th scope="col">Subject</th>
                      <th scope="col">Time</th>
                    </tr>
                  </thead>
                  <tbody>
                    {weekdays.map((label, dayIndex) => {
                      const slots = (study?.timetable ?? []).filter((s) => s.day === dayIndex)
                      return (
                        <tr key={label}>
                          <th scope="row">{label}</th>
                          <td>
                            {slots.length ? (
                              slots.map((s) => (
                                <span key={s.id} className="pill">
                                  {subjects.find((x) => x.id === s.subjectId)?.name ?? '—'}
                                </span>
                              ))
                            ) : (
                              <small>—</small>
                            )}
                          </td>
                          <td>
                            {slots.map((s) => (
                              <small key={s.id}>
                                {s.start}–{s.end}{' '}
                              </small>
                            ))}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                <Button
                  tone="pale"
                  onClick={() => {
                    if (!active) return
                    const day = new Date().getDay()
                    mutateStudy((s) => ({
                      ...s,
                      timetable: [...s.timetable, { id: newId(), subjectId: active.id, day, start: '18:00', end: '19:00' }],
                    }))
                    toast(`${active.name} added to ${weekdays[day]} 18:00`)
                  }}
                >
                  <BookMarked size={16} /> Add {active?.name ?? 'subject'} to today
                </Button>
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}
