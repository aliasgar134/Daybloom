import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { useApp } from '../lib/context.tsx'
import { buildPalette, parseRecent, rememberRecent, RECENT_KEY, type PaletteAction, type PaletteItem } from '../lib/palette.ts'
import { exportCalendar } from '../lib/device.ts'
import { pendingNoteOpen } from './Knowledge.tsx'
import { exportIcs } from '../lib/ics.ts'

// Ctrl/⌘+K opens the palette from anywhere that is not a text field
// (Ctrl/⌘+K inside a field is left to the field).
export function isPaletteShortcut(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k'
}

function readRecent(): string[] {
  try {
    return parseRecent(localStorage.getItem(RECENT_KEY))
  } catch {
    return []
  }
}

function writeRecent(list: string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify({ recent: list }))
  } catch {
    // Storage may be full or blocked; recents are a convenience only.
  }
}

export function CommandPalette({ onClose }: { onClose: () => void }) {
  const { data, today, navigate, open, toast, sample } = useApp()
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const [recent, setRecent] = useState<string[]>(readRecent)
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  // Focus goes back to whatever opened the palette. Some browsers do not focus a button on click,
  // so fall back to the header button when nothing focusable was active.
  const opener = useRef<Element | null>(
    document.activeElement && document.activeElement !== document.body
      ? document.activeElement
      : document.querySelector('.palette-button'),
  )

  const items = useMemo(
    () =>
      buildPalette({
        query,
        tasks: data.tasks,
        notes: data.life?.notes ?? [],
        habits: data.growth?.habits ?? [],
        recent,
        today,
      }),
    [query, data.tasks, data.life?.notes, data.growth?.habits, recent, today],
  )

  useEffect(() => {
    input.current?.focus()
    return () => {
      // Return focus to whatever opened the palette, unless it is gone.
      const el = opener.current
      if (el instanceof HTMLElement && el.isConnected) el.focus({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    setActive(0)
  }, [query])

  function run(item: PaletteItem) {
    const a: PaletteAction = item.action
    if (item.remember) {
      const next = rememberRecent(recent, item.id.replace(/^recent:/, ''))
      setRecent(next)
      writeRecent(next)
    }
    onClose()
    switch (a.type) {
      case 'page':
        navigate(a.page)
        return
      case 'task':
        open({ kind: 'task', task: data.tasks.find((t) => t.id === a.id) })
        return
      case 'note':
        pendingNoteOpen.id = a.id
        navigate('knowledge')
        return
      case 'habit':
        {
          const habit = data.growth.habits.find((h) => h.id === a.id)
          if (habit) open({ kind: 'habitStats', habit, day: today })
          else toast('That habit was removed')
        }
        return
      case 'captureTask':
        open({ kind: 'task', task: { title: a.text, day: today } })
        return
      case 'newNote':
        pendingNoteOpen.id = null
        navigate('knowledge')
        toast(`Open Knowledge to create “${a.title}”`)
        return
      case 'focusCapture': {
        const field = document.querySelector<HTMLInputElement>('[aria-label="Capture or ask Bloom"]')
        if (field) field.focus()
        else toast('Capture is on the Today page')
        return
      }
      case 'exportCalendar': {
        exportCalendar(exportIcs(data.tasks, new Date()))
        toast('Calendar file exported')
        return
      }
      case 'panel':
        open({ kind: a.panel } as Parameters<typeof open>[0])
        return
    }
  }

  function onKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Escape') {
      e.preventDefault()
      onClose()
    } else if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (items.length) setActive((i) => (i + 1) % items.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (items.length) setActive((i) => (i - 1 + items.length) % items.length)
    } else if (e.key === 'Home') {
      e.preventDefault()
      setActive(0)
    } else if (e.key === 'End') {
      e.preventDefault()
      setActive(Math.max(0, items.length - 1))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = items[active]
      if (item) run(item)
    }
  }

  return (
    <div className="palette-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="palette card" role="dialog" aria-modal="true" aria-label="Command palette">
        <div className="palette-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={items[active] ? `${listId}-${active}` : undefined}
            aria-label="Search, add or run a command"
            placeholder="Search tasks, notes, habits, or type to add…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
          />
        </div>
        <ul id={listId} role="listbox" aria-label="Results" className="palette-list">
          {items.length === 0 && <li className="palette-empty">Nothing matches. Keep typing to add a task or note.</li>}
          {items.map((item, i) => (
            <li
              key={item.id}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={'palette-item' + (i === active ? ' on' : '')}
              onMouseMove={() => setActive(i)}
              onMouseDown={(e) => {
                e.preventDefault()
                run(item)
              }}
            >
              {(i === 0 || items[i - 1].group !== item.group) && <small className="palette-group">{item.group}</small>}
              <span>{item.label}</span>
              {item.hint && <small>{item.hint}</small>}
            </li>
          ))}
        </ul>
        <p className="palette-foot hint small">
          ↑↓ to move · Enter to run · Esc to close{sample ? ' · Sample space: changes are not saved' : ''}
        </p>
      </div>
    </div>
  )
}
