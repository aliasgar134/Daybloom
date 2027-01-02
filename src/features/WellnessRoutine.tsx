import { useState } from 'react'
import { ArrowDown, ArrowUp, Check, Moon, Pencil, Plus, Sun, X } from 'lucide-react'
import { Button, CardTitle, DeleteControl, IconButton } from '../components/common.tsx'
import { newId } from '../lib/model.ts'
import type { SkinState, SkinProduct, SkinRoutine } from '../lib/life.ts'
import { productKinds } from '../lib/maintenance.ts'
import { moveStep, removeProduct, saveProduct, setStep } from '../lib/wellnessSkin.ts'

export type SkinProps = {
  skin: SkinState
  commit: (s: SkinState | undefined, message: string) => boolean
  readonly: boolean
}

function ProductForm({
  skin,
  current,
  commit,
  close,
}: SkinProps & { current?: SkinProduct; close: () => void }) {
  const [name, setName] = useState(current?.name ?? '')
  const [kind, choose] = useState(current?.kind ?? '')
  const [note, notes] = useState(current?.note ?? '')
  const [error, warn] = useState('')
  function save() {
    const item = {
      ...current,
      id: current?.id ?? newId(),
      name: name.trim(),
      kind,
      note: note.trim() || undefined,
    }
    if (!commit(saveProduct(skin, item, current), current ? 'Product updated' : 'Added to your shelf'))
      return warn('Enter a product name and type. Your shelf holds up to 500 products.')
    close()
  }
  return (
    <form
      className="form db-product-form"
      aria-label="Skin product"
      onSubmit={(e) => {
        e.preventDefault()
        save()
      }}
    >
      <label>
        Product name
        <input required value={name} maxLength={120} onChange={(e) => setName(e.target.value)} />
      </label>
      <label>
        Product type
        <select value={kind} required onChange={(e) => choose(e.target.value)}>
          <option value="">Choose type</option>
          {Array.from(new Set([...productKinds, ...(current ? [current.kind] : [])])).map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
      </label>
      <label>
        Product note (optional)
        <textarea rows={2} maxLength={400} value={note} onChange={(e) => notes(e.target.value)} />
      </label>
      <p className="db-well-hint">
        Product names and notes are included in regular backups.
        {current ? ' Changes will appear in past journal entries that use this product.' : ''}
      </p>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <div className="db-well-actions">
        <Button type="submit">
          <Check size={16} />
          Save product
        </Button>
        <Button tone="text" onClick={close}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
export function ProductShelf(props: SkinProps & { onPlan: () => void }) {
  const { skin, commit, readonly, onPlan } = props
  const [edit, select] = useState<SkinProduct | 'new'>()
  const [query, find] = useState('')
  const [limit, more] = useState(6)
  const products = skin.products
    .filter((p) => (p.name + ' ' + p.kind).toLowerCase().includes(query.trim().toLowerCase()))
    .reverse()
  function close() {
    select(undefined)
    find('')
    more(6)
  }
  return (
    <section className="card db-product-shelf">
      <div className="db-skin-bar">
        <h2>Product shelf</h2>
        {!edit && !readonly && (
          <Button tone="soft" onClick={() => select('new')}>
            <Plus size={16} />
            New product
          </Button>
        )}
      </div>
      {edit ? (
        <ProductForm {...props} current={edit === 'new' ? undefined : edit} close={close} />
      ) : (
        <>
          {!skin.products.length ? (
            <p className="db-well-hint">Save products you use. Then choose which belong in each routine.</p>
          ) : (
            <>
              {skin.products.length > 6 && (
                <label className="form">
                  Find a product
                  <input
                    type="search"
                    maxLength={90}
                    value={query}
                    onChange={(e) => {
                      find(e.target.value)
                      more(6)
                    }}
                  />
                </label>
              )}
              {!products.length && <p className="db-well-hint">No matching product.</p>}
              {products.slice(0, limit).map((p, i) => {
                const entries = skin.entries.filter((e) => e.products.includes(p.id)).length
                const count = skin.routines.filter((r) => r.productId === p.id).length
                return (
                  <article className="db-skin-item" key={p.id + '-' + i}>
                    <small>{p.kind}</small>
                    <h3>{p.name}</h3>
                    {p.note && (
                      <details>
                        <summary>Product note</summary>
                        <p>{p.note}</p>
                      </details>
                    )}
                    {!readonly && (
                      <div className="db-well-actions">
                        <Button tone="soft" onClick={() => select(p)}>
                          <Pencil size={15} />
                          Edit product
                        </Button>
                        <details>
                          <summary>Remove product</summary>
                          <p className="db-well-hint">
                            Removes this product, its product note and {count} linked routine{' '}
                            {count === 1 ? 'step' : 'steps'}. Unlinks it from {entries} journal{' '}
                            {entries === 1 ? 'entry' : 'entries'}. Dates and journal notes stay saved.
                          </p>
                          <Button
                            tone="danger"
                            onClick={() => commit(removeProduct(skin, p), 'Product removed')}
                          >
                            Remove and unlink
                          </Button>
                        </details>
                      </div>
                    )}
                  </article>
                )
              })}
              {products.length > limit && (
                <Button tone="text" onClick={() => more((n) => n + 6)}>
                  Show more products
                </Button>
              )}
              <div className="db-well-actions">
                <Button tone="outline" onClick={onPlan}>
                  View routines
                </Button>
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}
type Slot = SkinRoutine['slot']
function RoutineCard({
  skin,
  slot,
  commit,
  readonly,
  goToShelf,
}: SkinProps & { slot: Slot; goToShelf: () => void }) {
  const [edit, select] = useState<SkinRoutine | 'new'>()
  const [product, pick] = useState('')
  const [note, write] = useState('')
  const [error, warn] = useState('')
  const steps = skin.routines.filter((r) => r.slot === slot)
  const options = skin.products.filter((p) => !steps.some((s) => s !== edit && s.productId === p.id))
  const morning = slot === 'morning'
  function open(routine?: SkinRoutine) {
    select(routine ?? 'new')
    pick(routine?.productId ?? '')
    write(routine?.note ?? '')
    warn('')
  }
  function save() {
    if (!edit) return
    const old = edit === 'new' ? undefined : edit
    const next = { ...old, slot, id: old?.id ?? newId(), productId: product, note: note.trim() || undefined }
    if (!commit(setStep(skin, next, old), 'Routine updated'))
      return warn('Choose an available product. The two routines can have up to 100 steps in total.')
    select(undefined)
  }
  return (
    <section className="card db-routine-card">
      <CardTitle
        title={morning ? 'Morning' : 'Evening'}
        icon={morning ? Sun : Moon}
        tone={morning ? 'orange' : 'purple'}
        aside={
          <small>
            {steps.length} {steps.length === 1 ? 'step' : 'steps'}
          </small>
        }
      />
      {!steps.length && <p className="db-well-hint">No steps planned.</p>}
      {steps.map((r, i) => {
        const found = skin.products.find((p) => p.id === r.productId)
        const name = found?.name ?? 'Unavailable product'
        return (
          <div key={r.id + '-' + i} className="db-skin-item">
            <div className="db-step-title">
              <span>{i + 1}</span>
              <h3>{name}</h3>
            </div>
            {r.note && <p className="db-well-hint">{r.note}</p>}
            {!readonly && !edit && (
              <div className="db-well-actions">
                {steps.length > 1 && (
                  <>
                    <IconButton
                      label={'Move ' + name + ' earlier'}
                      disabled={i === 0}
                      onClick={() => commit(moveStep(skin, r, -1), 'Step moved')}
                    >
                      <ArrowUp size={17} />
                    </IconButton>
                    <IconButton
                      label={'Move ' + name + ' later'}
                      disabled={i + 1 === steps.length}
                      onClick={() => commit(moveStep(skin, r, 1), 'Step moved')}
                    >
                      <ArrowDown size={17} />
                    </IconButton>
                  </>
                )}
                <Button tone="text" onClick={() => open(r)}>
                  <Pencil size={15} />
                  Edit
                </Button>
                <DeleteControl
                  label="Remove step"
                  onDelete={() => commit(setStep(skin, undefined, r), 'Step removed')}
                />
              </div>
            )}
          </div>
        )
      })}
      {!readonly &&
        (edit ? (
          <form
            className="form db-step-editor"
            aria-label={slot + ' step'}
            onSubmit={(e) => {
              e.preventDefault()
              save()
            }}
          >
            <label>
              Choose product
              <select value={product} required onChange={(e) => pick(e.target.value)}>
                <option value="">Choose from shelf</option>
                {options.map((p, i) => (
                  <option key={p.id + '-' + i} value={p.id}>
                    {p.name} · {p.kind}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Step note (optional)
              <input type="text" maxLength={400} value={note} onChange={(e) => write(e.target.value)} />
            </label>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <div className="db-well-actions">
              <Button type="submit">
                <Check size={16} />
                Save step
              </Button>
              <Button tone="text" onClick={() => select(undefined)}>
                <X size={15} />
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="db-well-actions">
            {options.length ? (
              <Button tone="soft" onClick={() => open()}>
                <Plus size={16} />
                Add {slot} step
              </Button>
            ) : (
              <Button tone="text" onClick={goToShelf}>
                Open product shelf
              </Button>
            )}
          </div>
        ))}
    </section>
  )
}
export function Routines(props: SkinProps & { goToShelf: () => void }) {
  return (
    <div className="page-grid">
      <RoutineCard {...props} slot="morning" />
      <RoutineCard {...props} slot="evening" />
    </div>
  )
}
