import { useState } from 'react'
import { Droplets, Sparkles, SunMoon } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { newId } from '../lib/model.ts'
import { formatDate } from '../lib/dates.ts'
import { productKinds, skinConcerns, skinStats, skinTimeline, skinTypes, skincareGuide, putSkinEntry } from '../lib/maintenance.ts'

export function SkinPage({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample } = useApp()
  const skin = data.life?.skin ?? { concerns: [], products: [], routines: [], entries: [] }
  const stats = skinStats(skin, today)
  const timeline = skinTimeline(skin, stats.days)
  const [mood, setMood] = useState(3)
  const [concern, setConcern] = useState('')
  const [note, setNote] = useState('')
  const [routineDone, setRoutineDone] = useState(true)
  const [productName, setProductName] = useState('')
  const [productKind, setProductKind] = useState<string>(productKinds[0])
  const todayEntry = skin.entries.find((e) => e.day === today)

  function mutate(fn: (s: typeof skin) => typeof skin) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => (d.life ? { ...d, life: { ...d.life, skin: fn(d.life.skin) } } : d))
  }
  function saveEntry() {
    mutate((s) =>
      putSkinEntry(s, {
        id: todayEntry?.id ?? newId(),
        day: today,
        mood,
        concern: concern.trim() || undefined,
        note: note.trim() || undefined,
        products: skin.routines.map((r) => r.productId),
        routineDone,
      }),
    )
    setNote('')
    setConcern('')
    toast('Skin check-in saved')
  }
  function addProduct() {
    if (!productName.trim()) return
    mutate((s) => ({ ...s, products: [...s.products, { id: newId(), name: productName.trim().slice(0, 80), kind: productKind }] }))
    setProductName('')
    toast('Product added')
  }

  return (
    <div className="page skin-page">
      <header className="page-head">
        <div>
          <h1>
            <Sparkles size={28} /> Skin
          </h1>
          <p>An optional journal for routines, products and how your skin feels. No diagnosis, ever.</p>
        </div>
      </header>
      {panels}

      <div className="skin-grid">
        <section className="card skin-checkin">
          <h2>Today’s check-in</h2>
          <div className="chip-row">
            {skinTypes.map((t) => (
              <button
                key={t}
                className={skin.skinType === t ? 'on' : ''}
                onClick={() => mutate((s) => ({ ...s, skinType: t }))}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="chip-row">
            {skinConcerns.map((c) => (
              <button
                key={c}
                className={skin.concerns.includes(c) ? 'on' : ''}
                onClick={() =>
                  mutate((s) => ({
                    ...s,
                    concerns: s.concerns.includes(c) ? s.concerns.filter((x) => x !== c) : [...s.concerns, c],
                  }))
                }
              >
                {c}
              </button>
            ))}
          </div>
          <label>
            How does your skin feel today? {mood}/5
            <input type="range" min={1} max={5} value={mood} onChange={(e) => setMood(Number(e.target.value))} />
          </label>
          <label>
            Concern or change
            <input value={concern} onChange={(e) => setConcern(e.target.value)} placeholder="e.g. a little dryness on cheeks" />
          </label>
          <label>
            Note (optional)
            <textarea value={note} rows={2} onChange={(e) => setNote(e.target.value)} />
          </label>
          <label className="row">
            <input type="checkbox" checked={routineDone} onChange={(e) => setRoutineDone(e.target.checked)} /> I did my routine
            today
          </label>
          <Button onClick={saveEntry}>Save check-in</Button>
        </section>

        <section className="card skin-products">
          <h2>
            <Droplets size={18} /> Products
          </h2>
          <div className="quick-add">
            <input value={productName} onChange={(e) => setProductName(e.target.value)} placeholder="Product name" aria-label="Product name" />
            <select value={productKind} onChange={(e) => setProductKind(e.target.value)} aria-label="Product kind">
              {productKinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
            <Button onClick={addProduct} disabled={!productName.trim()}>
              Add
            </Button>
          </div>
          <ul className="product-list">
            {skin.products.map((p) => (
              <li key={p.id}>
                <strong>{p.name}</strong>
                <small> · {p.kind}</small>
              </li>
            ))}
          </ul>
          <h3>
            <SunMoon size={16} /> Routine
          </h3>
          <div className="routine">
            {(['morning', 'evening'] as const).map((slot) => (
              <div key={slot}>
                <small>{slot}</small>
                {skin.routines
                  .filter((r) => r.slot === slot)
                  .map((r) => (
                    <span key={r.id} className="pill">
                      {skin.products.find((p) => p.id === r.productId)?.name ?? '—'}
                    </span>
                  ))}
                <Button
                  tone="text"
                  className="small"
                  disabled={!skin.products.length}
                  onClick={() =>
                    mutate((s) => ({
                      ...s,
                      routines: [...s.routines, { id: newId(), slot, productId: s.products[0].id }],
                    }))
                  }
                >
                  + {skin.products[0]?.name ?? 'add product first'}
                </Button>
              </div>
            ))}
          </div>
        </section>

        <section className="card skin-trend">
          <h2>Last 14 days</h2>
          <div className="bars" role="img" aria-label="Skin mood over the last fourteen days">
            {timeline.map((d) => (
              <div key={d.day} className="bar-col" title={`${formatDate(d.day, { month: 'short', day: 'numeric' })}${d.mood ? `: ${d.mood}/5` : ': no entry'}`}>
                <div className="bar-track">
                  {d.mood !== undefined ? <i style={{ height: `${(d.mood / 5) * 100}%` }} /> : <i className="absent" />}
                </div>
                <small>{formatDate(d.day, { day: 'numeric' })}</small>
              </div>
            ))}
          </div>
          {stats.mood !== undefined && <p className="hint small">Average self-reported comfort: {stats.mood.toFixed(1)}/5</p>}
        </section>

        <section className="card skin-guide">
          <h2>Gentle, evidence-based care</h2>
          <img className="edu-art" src="/illustrations/skin-barrier.svg" alt="Three gentle steps: cleanse, moisturise and sunscreen" />
          <ul>
            {skincareGuide.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="hint small">
            Daybloom does not diagnose acne from photos or food logs and cannot tell you what caused a breakout. If
            anything is severe, painful, scarring or persistent, please see a qualified dermatologist.
          </p>
        </section>
      </div>
    </div>
  )
}
