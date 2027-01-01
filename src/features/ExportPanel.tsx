import { useState } from 'react'
import { Button } from '../components/common.tsx'
import { useApp } from '../lib/context.tsx'
import { buildExport, excludedFromExport, exportSets, type ExportSet } from '../lib/exportData.ts'
import { downloadText, device } from '../lib/device.ts'

const labels: Record<ExportSet, string> = {
  screen: 'Measured screen time',
  tasks: 'Tasks',
  habits: 'Habit logs',
  food: 'Food log',
  tally: 'Tally',
}

/** A free, user-started export. Nothing is uploaded. It is available in the browser build.
 * The Android app cannot save these files yet, so it says so instead of failing quietly. */
export function ExportPanel() {
  const { data, toast } = useApp()
  const [sets, setSets] = useState<ExportSet[]>(['screen', 'tasks'])
  const [format, setFormat] = useState<'csv' | 'json'>('csv')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const toggle = (s: ExportSet) => setSets((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))

  function run() {
    if (!sets.length) return toast('Choose at least one kind of record.')
    try {
      for (const f of buildExport(data, { sets, format, from: from || undefined, to: to || undefined })) downloadText(f.name, f.type, f.text)
    } catch {
      toast('Couldn’t start the export. Check device storage.')
    }
  }

  return (
    <section className="export-panel" aria-labelledby="export-title">
      <h4 id="export-title">Export my records</h4>
      {device ? (
        <p className="hint">Export files cannot be saved from the Android app yet. Use the browser build to export.</p>
      ) : (
        <>
          <fieldset>
            <legend>What to include</legend>
            {exportSets.map((s) => (
              <label key={s} className="check-row">
                <input type="checkbox" checked={sets.includes(s)} onChange={() => toggle(s)} /> {labels[s]}
              </label>
            ))}
          </fieldset>
          <label>
            From (optional)
            <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          </label>
          <label>
            To (optional)
            <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
          <label>
            File type
            <select value={format} onChange={(e) => setFormat(e.target.value as 'csv' | 'json')}>
              <option value="csv">CSV, one file per kind</option>
              <option value="json">JSON, one file</option>
            </select>
          </label>
          <Button tone="soft" onClick={run}>
            Export
          </Button>
        </>
      )}
      <p className="hint">
        Not included: {excludedFromExport.join('; ')}. Spreadsheet formulas are neutralised, so a cell cannot run as a formula.
      </p>
    </section>
  )
}
