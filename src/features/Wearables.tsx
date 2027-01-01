import { healthPermissionFacts } from '../lib/privacyFacts.ts'
import { useEffect, useMemo, useState } from 'react'
import { Activity, CheckCircle2, CircleAlert, HeartPulse, RefreshCw, Watch } from 'lucide-react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { offset, formatDate } from '../lib/dates.ts'
import { mergeWearableRecords, recordsFromHealthCapture, sleepRecordFromCapture, wearableMetrics, wearableTrend, type HealthCaptureResult } from '../lib/maintenance.ts'
import { newId } from '../lib/model.ts'
import type { WearableConnection, WearableRecord } from '../lib/life.ts'
import { device, healthConnect, healthSupported } from '../lib/device.ts'
import { csvToWearableRecords } from '../lib/healthCsv.ts'

const metricLabels: Record<string, { label: string; unit: string }> = {
  steps: { label: 'Steps', unit: 'steps' },
  distance: { label: 'Distance', unit: 'km' },
  'active-calories': { label: 'Active calories', unit: 'kcal' },
  'total-calories': { label: 'Total calories', unit: 'kcal' },
  'heart-rate': { label: 'Heart rate', unit: 'bpm' },
  'resting-heart-rate': { label: 'Resting heart rate', unit: 'bpm' },
  hrv: { label: 'Heart-rate variability', unit: 'ms' },
  stress: { label: 'Stress (vendor estimate)', unit: '' },
  spo2: { label: 'Blood oxygen', unit: '%' },
  sleep: { label: 'Sleep', unit: 'min' },
  'sleep-stages': { label: 'Sleep stages', unit: 'min' },
  movement: { label: 'Movement minutes', unit: 'min' },
  workout: { label: 'Workout minutes', unit: 'min' },
}

const vendors: { kind: WearableConnection['kind']; label: string; note: string }[] = [
  {
    kind: 'honor',
    label: 'HONOR Watch (HONOR Health)',
    note: 'Reads exported data that HONOR Health writes to Health Connect. Daybloom never pairs Bluetooth itself.',
  },
  {
    kind: 'redmi',
    label: 'Redmi Watch / Mi Fitness',
    note: 'Reads the data Mi Fitness shares with Health Connect, when your region and model support it.',
  },
  {
    kind: 'health-connect',
    label: 'Health Connect',
    note: 'Android’s shared health store. Choose which data types you allow.',
  },
  {
    kind: 'manual',
    label: 'Manual or exported file',
    note: 'Enter numbers yourself or import a CSV export from a supported app.',
  },
]

export function WearablesPage({ panels }: { panels?: React.ReactNode }) {
  const { data, update, today, toast, sample, sync, syncing } = useApp()
  const wearables = data.life?.wearables ?? { connections: [], records: [], enabled: false }
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => offset(today, -6 + i)), [today])
  const [expanded, setExpanded] = useState<string>('')
  const [importNotice, setImportNotice] = useState('')
  const [lastImport, setLastImport] = useState(0)
  const healthy = useMemo(() => (healthConnect ? healthConnect.permissions() : []), [])
  const bridge = healthSupported

  function mutate(fn: (w: typeof wearables) => typeof wearables) {
    if (sample) return toast('Sample space is read-only.')
    update((d) => (d.life ? { ...d, life: { ...d.life, wearables: fn(d.life.wearables) } } : d))
  }
  useEffect(() => {
    function receive(event: Event) {
      const info = (event as CustomEvent<HealthCaptureResult>).detail
      if (!info) return
      setLastImport(Date.now())
      const records = recordsFromHealthCapture(today, info)
      if (!records.length) {
        setImportNotice(
          info.error === 'permission'
            ? 'Health Connect did not allow the reading. Nothing was saved.'
            : 'No watch readings found for today. Nothing was saved.',
        )
        return
      }
      mutate((w) => {
        const merged = mergeWearableRecords(w.records, records)
        return {
          ...w,
          enabled: true,
          records: merged.records,
          connections: w.connections.map((c) =>
            c.kind === 'health-connect' || c.kind === 'honor' || c.kind === 'redmi'
              ? { ...c, connected: true, lastSync: Date.now(), error: undefined }
              : c,
          ),
        }
      })
      const night = sleepRecordFromCapture(today, info)
      update((d) => {
        const health = { ...d.health }
        const patch: typeof health[string] & { wake?: string } = { ...health[today] }
        if (info.steps !== undefined) patch.steps = info.steps
        if (info.water !== undefined) patch.water = info.water
        if (info.sleep !== undefined) patch.sleep = info.sleep
        if (info.sleepEnd) patch.wake = info.sleepEnd.slice(11, 16)
        health[today] = patch
        let life = d.life
        if (life && night) {
          const existing = (life.sleep[today] ?? []).filter((r) => r.id !== night.id)
          life = { ...life, sleep: { ...life.sleep, [today]: [...existing, night] } }
        }
        return { ...d, health, life }
      })
      setImportNotice(`${records.length} reading${records.length > 1 ? 's' : ''} saved from Health Connect with source and time.`)
    }
    window.addEventListener('bloom-health', receive)
    return () => window.removeEventListener('bloom-health', receive)
  })
  useEffect(() => {
    function receive(event: Event) {
      const info = (event as CustomEvent<{ text?: string; name?: string; error?: string }>).detail
      setLastImport(Date.now())
      if (!info?.text) {
        setImportNotice(info?.error === 'unreadable' ? 'That file could not be read.' : 'Import cancelled.')
        return
      }
      const parsed = csvToWearableRecords(info.text, 'manual', info.name || 'Exported file')
      if (parsed.error) {
        setImportNotice(parsed.error)
        return
      }
      mutate((w) => ({ ...w, enabled: true, records: mergeWearableRecords(w.records, parsed.records).records }))
      setImportNotice(`${parsed.records.length} reading(s) imported${parsed.skipped ? `, ${parsed.skipped} skipped` : ''}. Source and day are kept with each value.`)
    }
    window.addEventListener('bloom-importFile', receive)
    return () => window.removeEventListener('bloom-importFile', receive)
  })
  function readFromHealthConnect() {
    if (!healthSupported) {
      setImportNotice('Health Connect is not available on this device or Android version.')
      return
    }
    setImportNotice('Waiting for Health Connect…')
    try {
      device?.importHealth(today)
    } catch {
      setImportNotice('Health Connect could not be opened.')
    }
  }
  function importFile() {
    if (!device?.importFile) {
      setImportNotice('Choose a CSV file with the standard file picker on this device instead.')
      return
    }
    device.importFile('text/csv')
  }
  function connect(kind: WearableConnection['kind'], label: string) {
    if (kind === 'health-connect' || kind === 'honor' || kind === 'redmi') {
      // Connecting is only truthful when the platform bridge says it is allowed.
      const allowed = healthy.length > 0
      if (!allowed) {
        mutate((w) => ({
          ...w,
          connections: [
            ...w.connections.filter((c) => c.kind !== kind),
            { id: newId(), kind, label, connected: false, error: 'Health Connect is not permitted on this device yet.', metrics: [] },
          ],
        }))
        toast('Not connected — Health Connect permission is missing')
        return
      }
    }
    mutate((w) => ({
      ...w,
      enabled: true,
      connections: [
        ...w.connections.filter((c) => c.kind !== kind),
        { id: newId(), kind, label, connected: true, lastSync: Date.now(), metrics: [...wearableMetrics], deviceModel: kind === 'manual' ? 'Manual entry' : undefined },
      ],
    }))
    if (kind !== 'manual') sync()
    toast(kind === 'manual' ? 'Manual entry enabled' : 'Connection opened in Health Connect')
  }
  function disconnect(kind: WearableConnection['kind']) {
    mutate((w) => ({ ...w, connections: w.connections.filter((c) => c.kind !== kind) }))
    toast('Disconnected in Daybloom. Your watch is untouched.')
  }
  function addManual() {
    const valueRaw = window.prompt('Steps today?')
    const steps = Number(valueRaw)
    if (!valueRaw || !Number.isFinite(steps) || steps <= 0) return
    const record: WearableRecord = {
      id: newId(),
      source: 'manual',
      metric: 'steps',
      day: today,
      start: `${today}T00:00:00`,
      end: `${today}T23:59:00`,
      value: Math.round(steps),
      unit: 'steps',
      device: 'Manual entry',
    }
    mutate((w) => ({ ...w, enabled: true, records: mergeWearableRecords(w.records, [record]).records }))
    update((d) => ({ ...d, health: { ...d.health, [today]: { ...d.health[today], steps: Math.round(steps) } } }))
    toast('Steps saved')
  }

  return (
    <div className="page wearables-page">
      <header className="page-head">
        <div>
          <h1>
            <Watch size={28} /> Devices
          </h1>
          <p>Honor Watch first, then Redmi Watch and anything else that shares with Health Connect.</p>
        </div>
        <div className="actions">
          <Button onClick={readFromHealthConnect}>
            <HeartPulse size={16} /> Read Health Connect
          </Button>
          <Button tone="pale" onClick={sync} disabled={syncing}>
            <RefreshCw size={16} className={syncing ? 'spin' : ''} /> {syncing ? 'Syncing…' : 'Sync now'}
          </Button>
        </div>
      </header>
      {panels}

      {importNotice && (
        <p className="hint small" role="status">
          {importNotice}
          {lastImport > 0 ? ` · ${new Date(lastImport).toLocaleTimeString()}` : ''}
        </p>
      )}
      <section className="card status-card">
        <div className="spread">
          <div>
            <h2>Connection status</h2>
            <p className="hint small">
              {wearables.connections.some((c) => c.connected)
                ? `${wearables.connections.filter((c) => c.connected).length} source(s) enabled`
                : 'No watch connected yet'}
              {bridge ? ` · Health Connect permission: ${healthy.length ? 'granted' : 'not granted'}` : ' · Health Connect bridge unavailable on this device'}
            </p>
          </div>
          <CircleAlert size={18} aria-hidden />
        </div>
        <ul className="vendor-list">
          {vendors.map((v) => {
            const connection = wearables.connections.find((c) => c.kind === v.kind)
            const open = expanded === v.kind
            return (
              <li key={v.kind} className="card vendor-card">
                <div className="spread">
                  <div>
                    <h3>{v.label}</h3>
                    <p className="hint small">{v.note}</p>
                  </div>
                  {connection?.connected ? (
                    <Button tone="text" className="small" onClick={() => disconnect(v.kind)}>
                      Disconnect
                    </Button>
                  ) : (
                    <Button className="small" onClick={() => connect(v.kind, v.label)}>
                      Connect
                    </Button>
                  )}
                </div>
                {connection && (
                  <p className="hint small">
                    {connection.connected ? <CheckCircle2 size={13} /> : <CircleAlert size={13} />}{' '}
                    {connection.connected
                      ? `Last sync ${connection.lastSync ? new Date(connection.lastSync).toLocaleString() : 'never'} · ${connection.metrics.length} metrics available`
                      : connection.error || 'Not connected'}
                  </p>
                )}
                <button className="link small" onClick={() => setExpanded(open ? '' : v.kind)}>
                  {open ? 'Hide supported metrics' : 'What data can this give?'}
                </button>
                {open && (
                  <ul className="metric-grid">
                    {wearableMetrics.map((m) => (
                      <li key={m}>
                        <span>{metricLabels[m]?.label ?? m}</span>
                        <small>{connection?.connected ? 'supported when your device provides it' : 'requires connection'}</small>
                      </li>
                    ))}
                  </ul>
                )}
                {v.kind === 'manual' && (
                  <div className="row">
                    <Button tone="pale" className="small" onClick={addManual}>
                      <Activity size={15} /> Add steps today
                    </Button>
                    <Button tone="text" className="small" onClick={importFile}>
                      Import a CSV export
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      <section className="card">
        <h2>
          <HeartPulse size={18} /> Recorded by source
        </h2>
        {!wearables.records.length ? (
          <p className="hint">
            No device records yet. Missing values show as “unavailable” — Daybloom never fills them with zeroes.
          </p>
        ) : (
          <div className="wearable-table-wrap">
            <table className="wearable-table">
              <thead>
                <tr>
                  <th scope="col">Day</th>
                  {wearableMetrics.slice(0, 6).map((m) => (
                    <th key={m} scope="col">
                      {metricLabels[m]?.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d}>
                    <th scope="row">{formatDate(d, { month: 'short', day: 'numeric' })}</th>
                    {wearableMetrics.slice(0, 6).map((m) => {
                      const point = wearableTrend(wearables.records, m, [d])[0]
                      return (
                        <td key={m}>
                          {point.value === undefined ? (
                            <span className="unavailable">unavailable</span>
                          ) : (
                            <>
                              {Math.round(point.value * 10) / 10}
                              {point.sources?.length ? (
                                <small className="source-tag" title={`From ${point.sources.join(', ')}`}>
                                  {point.sources.join('+')}
                                </small>
                              ) : null}
                              {point.heldBack?.length ? (
                                <small className="held-back" title={`Overlapping readings from ${point.heldBack.join(', ')} were set aside, not added`}>
                                  {point.heldBack.length} set aside
                                </small>
                              ) : null}
                            </>
                          )}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="hint small">
          Overlapping windows from two devices are resolved by source priority, so steps are never added twice. Each value
          keeps the source it came from, and an overlapping reading that was set aside is counted and named rather than
          folded into the total. Heart rate, resting heart rate, HRV, stress and SpO2 are readings at a moment: the highest
          priority reading is shown and never summed. A day total is kept as the day you read it and is never merged into
          another source&rsquo;s window. Watch estimates are not clinical measurements. A value with no time window was
          reported as a day total only; no time of day is assumed for it.
        </p>
      </section>

      <section className="card">
        <h2>How data gets here</h2>
        <img className="edu-art" src="/illustrations/watch-sources.svg" alt="HONOR Health or Mi Fitness writes to Health Connect, and Daybloom reads only what you allow" />
        <p className="hint small">
          Your watch app writes measurements to Android Health Connect. Daybloom reads the types you permit, keeps the
          source and time with each value, and never uploads any of it.
        </p>
      </section>

      <section className="card permissions-card">
        <h2>What we ask for and why</h2>
        <ul>
          <li>
            <strong>Health Connect read</strong> — {healthPermissionFacts.map((f) => f.what.toLowerCase()).join(', ')}. Only
            the types you allow are read; nothing is uploaded.
          </li>
          <li>
            <strong>Bluetooth</strong> — not requested. Daybloom does not pair with or reset your watch.
          </li>
          <li>
            <strong>Vendor apps</strong> — HONOR Health or Mi Fitness must be installed and sharing data with Health
            Connect for those readings to appear.
          </li>
        </ul>
      </section>
    </div>
  )
}
