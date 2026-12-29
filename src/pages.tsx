import { Animatic, Sketch } from './Visual'
import { useEffect, useState } from 'react'
import { Camera, MapPin, Grid3x3, Plus, Search, X, Trash2 } from 'lucide-react'
import { request } from './api'

const sections = {
  locations: ['Locations', 'location', MapPin],
  cinematography: ['Cinematography', 'shot', Camera],
  storyboards: ['Storyboards', 'storyboard', Grid3x3],
} as const
type Kind = keyof typeof sections
const panel = () => ({ seconds: 3, description: '', dialogue: '', cameraDirection: '', notes: '', image: '' })
const blank = (kind: Kind) => ({
  kind,
  address: '',
  id: crypto.randomUUID(),
  name: '',
  description: '',
  notes: '',
  createdAt: new Date().toISOString().slice(0, 10),
  shotType: '',
  mood: '',
  images: [] as string[],
  palette: kind === 'cinematography' ? ['#203b42', '#ad7655', '#efcf9f'] : [],
  panels: kind === 'storyboards' ? [panel()] : ([] as ReturnType<typeof panel>[]),
})
type Asset = ReturnType<typeof blank>

async function thumbnail(file: File) {
  const img = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const ratio = Math.min(1, 960 / Math.max(img.width, img.height))
  canvas.width = Math.max(1, Math.round(img.width * ratio))
  canvas.height = Math.max(1, Math.round(img.height * ratio))
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  return canvas.toDataURL('image/webp', 0.8)
}

export function ProductionPage({ kind, projectId, token }: { kind: Kind; projectId: string; token: string }) {
  const [sketch, draw] = useState(-1),
    [play, run] = useState(false)
  const [title, label, Icon] = sections[kind]
  const [items, setItems] = useState<Asset[]>([])
  const [query, setQuery] = useState('')
  const [draft, setDraft] = useState<Asset | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const root = '/projects/' + projectId + '/production'
  const path = root + '/' + kind
  useEffect(() => {
    let live = true
    request<Asset[]>(path, {}, token)
      .then((rows) => {
        if (live) setItems(rows)
      })
      .catch((e) => {
        if (live) setError(e.message)
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [path, token])
  const existing = items.find((row) => row.id === draft?.id)
  const filtered = items.filter((row) =>
    [row.name, row.description, row.notes, row.shotType, row.mood, ...row.panels.map((p) => p.description)]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  function patch(data: Partial<Asset>) {
    setDraft((d) => d && { ...d, ...data })
  }
  function frame(index: number, data: Partial<ReturnType<typeof panel>>) {
    setDraft((d) => d && { ...d, panels: d.panels.map((p, i) => (i === index ? { ...p, ...data } : p)) })
  }
  function move(i: number, j: number) {
    if (!draft || i < 0 || j < 0 || i >= draft.panels.length || j >= draft.panels.length) return
    const next = [...draft.panels]
    next.splice(j, 0, next.splice(i, 1)[0])
    patch({ panels: next })
  }
  async function attach(file?: File, index?: number) {
    if (!file || !draft) return
    setBusy(true)
    try {
      const image = await thumbnail(file)
      if (index === undefined) patch({ images: [...draft.images, image] })
      else frame(index, { image })
    } catch {
      setError('Could not read this photo. Try a JPEG or PNG.')
    } finally {
      setBusy(false)
    }
  }
  async function save(remove = false) {
    if (!draft || busy || (remove && !confirm('Delete “' + draft.name + '” from this project?'))) return
    setBusy(true)
    setError('')
    try {
      if (remove) await request(path + '/' + draft.id, { method: 'DELETE' }, token)
      else await request(root, { method: 'PUT', body: JSON.stringify(draft) }, token)
      setItems((rows) => [...(remove ? [] : [draft]), ...rows.filter((row) => row.id !== draft.id)])
      setDraft(null)
      setQuery('')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed. Please retry.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <section className="production">
      <header className="workspace-heading">
        <div>
          <div className="eyebrow">Visual development</div>
          <h1>{title}</h1>
        </div>
        {!draft && (
          <button className="button primary" onClick={() => setDraft(blank(kind))}>
            <Plus size={16} />
            New {label}
          </button>
        )}
      </header>
      {error && <p role="alert">{error}</p>}
      {!draft ? (
        <>
          <label className="workspace-search">
            <Search size={16} />
            <input
              aria-label={'Search ' + title}
              placeholder={'Search ' + title.toLowerCase()}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <div className="slates">
            {filtered.map((row) => {
              const image = row.images[0] || row.panels.find((p) => p.image)?.image
              return (
                <button key={row.id} onClick={() => setDraft(row)}>
                  <div className="still">{image ? <img alt="" src={image} /> : <Icon size={34} />}</div>
                  <div className="slate-info">
                    <small>
                      {[
                        row.createdAt,
                        row.shotType,
                        row.mood,
                        row.panels.length ? row.panels.length + ' panels' : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                    <h2>{row.name}</h2>
                    <p>{row.description}</p>
                  </div>
                  <div className="swatches">
                    {row.palette.map((color, i) => (
                      <span key={i} style={{ background: color }} />
                    ))}
                  </div>
                </button>
              )
            })}
          </div>
          {!filtered.length && !error && (
            <div className="workspace-empty">
              <Icon size={32} />
              <h2>{loading ? 'Loading…' : query ? 'No matches' : 'Add your first ' + label}</h2>
            </div>
          )}
        </>
      ) : (
        <form
          className="asset-editor"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          {sketch >= 0 && (
            <Sketch
              close={() => draw(-1)}
              save={(image) => {
                frame(sketch, { image })
                draw(-1)
              }}
            />
          )}
          {play && <Animatic items={draft.panels} close={() => run(false)} />}
          <fieldset disabled={busy}>
            <div className="asset-actions">
              <button
                type="button"
                className="button outline"
                onClick={() => {
                  if (JSON.stringify(existing) === JSON.stringify(draft) || confirm('Discard this draft?')) {
                    setDraft(null)
                    setError('')
                  }
                }}
              >
                Cancel
              </button>
              {existing && (
                <button type="button" className="button danger" onClick={() => void save(true)}>
                  <Trash2 size={14} />
                  Delete
                </button>
              )}
              <button className="button primary" disabled={!draft.name.trim()}>
                Save {label}
              </button>
            </div>
            <label>
              Name
              <input
                autoFocus
                required
                maxLength={160}
                value={draft.name}
                onChange={(e) => patch({ name: e.target.value })}
              />
            </label>
            <label>
              Description
              <textarea value={draft.description} onChange={(e) => patch({ description: e.target.value })} />
            </label>
            {kind === 'locations' && (
              <label>
                Scouting address or coordinates
                <input
                  value={draft.address || ''}
                  maxLength={500}
                  onChange={(e) => patch({ address: e.target.value })}
                />
                {draft.address && (
                  <a
                    href={
                      'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(draft.address)
                    }
                    target="_blank"
                    rel="noreferrer"
                  >
                    Locate on map ↗
                  </a>
                )}
              </label>
            )}
            {kind === 'cinematography' && (
              <>
                <label>
                  Shot type
                  <select value={draft.shotType} onChange={(e) => patch({ shotType: e.target.value })}>
                    <option value="">Select type</option>
                    {['Wide', 'Medium', 'Close-up', 'Extreme Close-up', 'Overhead'].map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Mood
                  <input value={draft.mood} onChange={(e) => patch({ mood: e.target.value })} />
                </label>
                <div>
                  Palette{' '}
                  {draft.palette.map((c, i) => (
                    <input
                      key={i}
                      aria-label={'Colour ' + (i + 1)}
                      type="color"
                      value={c}
                      onChange={(e) =>
                        patch({ palette: draft.palette.map((v, j) => (j === i ? e.target.value : v)) })
                      }
                    />
                  ))}
                </div>
              </>
            )}
            <label>
              Notes
              <textarea value={draft.notes} onChange={(e) => patch({ notes: e.target.value })} />
            </label>
            {kind !== 'storyboards' && (
              <>
                <label>
                  Add a reference photo (saved at up to 960 px)
                  <input type="file" accept="image/*" onChange={(e) => void attach(e.target.files?.[0])} />
                </label>
                <div className="slates">
                  {draft.images.map((image, i) => (
                    <div key={i}>
                      <img src={image} alt={'Reference ' + (i + 1)} />
                      <button
                        type="button"
                        className="button outline"
                        onClick={() => patch({ images: draft.images.filter((_, j) => j !== i) })}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
            {!!draft.panels.length && (
              <button type="button" className="button outline" onClick={() => run(true)}>
                Play animatic
              </button>
            )}
            {draft.panels.map((p, i) => (
              <article
                key={i}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  const n = e.dataTransfer.getData('text/panel')
                  if (n) move(+n, i)
                }}
              >
                <div>
                  <h2 draggable onDragStart={(e) => e.dataTransfer.setData('text/panel', String(i))}>
                    ⠿ Panel {i + 1}
                  </h2>
                  <div className="studio-ui studio-row">
                    <button type="button" disabled={!i} onClick={() => move(i, i - 1)}>
                      Earlier
                    </button>
                    <button
                      type="button"
                      disabled={i === draft.panels.length - 1}
                      onClick={() => move(i, i + 1)}
                    >
                      Later
                    </button>
                    <button type="button" onClick={() => draw(i)}>
                      Sketch
                    </button>
                    <label>
                      Seconds
                      <input
                        type="number"
                        step=".25"
                        min=".25"
                        max="120"
                        value={p.seconds || ''}
                        onChange={(e) => frame(i, { seconds: +e.target.value })}
                        required
                      />
                    </label>
                    <select
                      aria-label="Camera angle"
                      value=""
                      onChange={(e) => frame(i, { cameraDirection: e.target.value })}
                    >
                      <option value="">Camera angle…</option>
                      {[
                        'High angle',
                        'Low angle',
                        'Eye level',
                        'Overhead',
                        'Dutch angle',
                        'Over the shoulder',
                      ].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  {p.image && <img alt="" src={p.image} />}
                  <label>
                    Frame
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void attach(e.target.files?.[0], i)}
                    />
                  </label>
                </div>
                <div>
                  {(['description', 'dialogue', 'cameraDirection', 'notes'] as const).map((field, j) => (
                    <label key={field}>
                      {['Action', 'Dialogue', 'Camera direction', 'Notes'][j]}
                      <input value={p[field]} onChange={(e) => frame(i, { [field]: e.target.value })} />
                    </label>
                  ))}
                  <button
                    type="button"
                    className="button outline"
                    onClick={() => patch({ panels: draft.panels.filter((_, j) => i !== j) })}
                  >
                    <X size={14} />
                    Remove panel
                  </button>
                </div>
              </article>
            ))}
            {kind === 'storyboards' && (
              <button
                type="button"
                className="button outline"
                onClick={() => patch({ panels: [...draft.panels, panel()] })}
              >
                Add panel
              </button>
            )}
          </fieldset>
        </form>
      )}
    </section>
  )
}
