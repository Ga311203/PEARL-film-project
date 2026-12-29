import { useEffect, useState } from 'react'
import { Clapperboard, Copy, Trash2, ArrowRight, GripVertical, Sparkles, Plus } from 'lucide-react'
import { api, request, type Memory, type SceneCard, type VisualReference } from './api'
import { Canvas } from './Canvas'
import { ask, drag, flash, History, Photo, piece, useStudio, priorPosition } from './Workspace'
import { AudioNote } from './StudioTools'

type Props = { scenes: SceneCard[]; edit: (scene: SceneCard) => void; reload: () => Promise<void> }
type Asset = { id: string; title: string; kind: string; text: string }
export function Board({
  memory: m,
  scenes,
  edit,
  create,
  reload,
  duplicate,
  discard,
  stills,
  write,
}: Props & {
  memory: Memory
  create: () => void
  duplicate: (s: SceneCard) => void
  discard: (s: SceneCard) => void
  stills: VisualReference[]
  write: (id: string | null) => void
}) {
  const { token, project, refresh } = useStudio()
  const [places, set] = useState<{ name: string; id: string }[]>([])
  const [filter, show] = useState('All'),
    [picked, pick] = useState(''),
    [busy, wait] = useState(false)
  const [back, revert] = useState<{ run: () => Promise<unknown> }>()
  const [focus, solo] = useState('')
  useEffect(() => {
    request<typeof places>('/projects/' + project + '/production/locations', {}, token)
      .then(set)
      .catch((e) => flash(String(e)))
  }, [project, token])
  const assets: Asset[] = [
    ...m.ideas
      .filter((i) => i.category !== 'scene')
      .map((i) => ({
        id: i.id,
        title: i.title,
        text: i.description,
        kind: i.category === 'character' ? 'Cast' : i.category === 'location' ? 'Places' : 'Ideas',
      })),
    ...places.map((i) => ({ id: i.id, title: i.name, text: '', kind: 'Places' })),
    ...stills
      .filter((i) => i.has_image)
      .map((i) => ({ id: i.id, title: i.title, kind: 'Images', text: i.description })),
    ...m.recordings.map((i) => ({ id: i.id, title: i.filename, text: i.transcript, kind: 'Audio' })),
  ]
  const selected = assets.find((a) => a.id === picked)
  async function run(action: () => Promise<unknown>) {
    if (busy) return
    wait(true)
    try {
      await action()
      await Promise.all([reload(), refresh()])
      pick('')
    } catch (e) {
      flash(String(e))
    } finally {
      wait(false)
    }
  }
  async function attach(s: SceneCard, a?: Asset, file?: File) {
    if (file) {
      const image = await api.uploadVisualReference(token, project, file, { title: file.name.slice(0, 160) })
      a = { id: image.id, title: image.title, text: '', kind: 'Images' }
    }
    if (!a) return
    const { kind, id, title, text } = a
    if (kind === 'Images') {
      if (stills.some((r) => r.id === id && r.linked_ideas.some((i) => i.id === s.id))) return
      await api.addVisualReferenceLink(token, project, id, s.id, 'scene still')
      revert({ run: () => api.unlinkVisualReference(token, project, id, s.id) })
    } else if (kind === 'Places') {
      await api.updateScene(token, project, s.id, { location: title.slice(0, 240) })
      revert({ run: () => api.updateScene(token, project, s.id, { location: s.location }) })
    } else {
      let idea = id
      if (kind === 'Audio') {
        const existing = m.ideas.find((i) => i.source_recording_id === id && i.category === 'audio')
        idea =
          existing?.id ||
          (
            await api.createIdea(token, project, {
              title: 'Audio · ' + title.slice(0, 160) + ' · ' + id.slice(0, 6),
              origin: 'user',
              category: 'audio',
              description: text.slice(0, 10000),
              source_recording_id: id,
            })
          ).id
      }
      if (
        m.connections.some(
          (c) => [c.source_id, c.target_id].includes(idea) && [c.source_id, c.target_id].includes(s.id),
        )
      ) {
        flash('Already attached')
        return
      }
      const edge = await api.createConnection(
        token,
        project,
        s.id,
        idea,
        kind === 'Cast' ? 'features' : kind === 'Audio' ? 'audio' : 'reference',
      )
      revert({ run: () => api.deleteConnection(token, project, edge.id) })
    }
    flash(title + ' → ' + s.title)
  }
  const visible = assets.filter((a) => filter === 'All' || filter === a.kind)
  const tray = (
    <div className="asset-rail">
      <div className="studio-row">
        {['All', 'Cast', 'Images', 'Audio', 'Places', 'Ideas'].map((t) => (
          <button key={t} aria-pressed={t === filter} onClick={() => show(t)}>
            {t}
          </button>
        ))}
        {back && (
          <button
            onClick={() =>
              run(async () => {
                await back.run()
                revert(undefined)
              })
            }
          >
            Undo attachment
          </button>
        )}
        <small>{selected ? 'Tap + on a scene to attach' : 'Drag or select a resource'}</small>
      </div>
      <div className="assets">
        {visible.map((a) => (
          <button
            key={a.id}
            aria-pressed={picked === a.id}
            draggable
            onClick={() => pick(picked === a.id ? '' : a.id)}
            onDragStart={(e) => {
              drag(e, { ...a, image: a.kind === 'Images' ? a.id : undefined })
              e.dataTransfer.setData('text/resource', a.id)
            }}
          >
            {a.kind === 'Images' ? <Photo id={a.id} /> : <GripVertical size={13} />} {a.title}
          </button>
        ))}
        {!visible.length && <small>Resources from this project will appear here.</small>}
      </div>
      {selected?.kind === 'Ideas' && (
        <button
          onClick={() =>
            run(() =>
              api.createScene(token, project, {
                title: selected.title.slice(0, 160) + ' · scene ' + (scenes.length + 1),
                description: selected.text,
              }),
            )
          }
        >
          Create scene from {selected.title}
        </button>
      )}
    </div>
  )
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const a = assets.find((a) => a.id === e.dataTransfer.getData('text/resource'))
        if (a?.kind === 'Ideas')
          void run(() =>
            api.createScene(token, project, {
              title: a.title.slice(0, 160) + ' · scene ' + (scenes.length + 1),
              description: a.text,
            }),
          )
      }}
    >
      <Canvas
        kind="scene"
        create={create}
        tools={tray}
        initialScale={window.innerWidth < 650 ? 0.82 : 1}
        tiles={scenes.map((s, i) => {
          const photo = stills.find((r) => r.has_image && r.linked_ideas.some((l) => l.id === s.id))
          const ids = m.connections
            .filter((c) => c.source_id === s.id || c.target_id === s.id)
            .map((c) => (c.source_id === s.id ? c.target_id : c.source_id))
          const audio = m.ideas.find((a) => ids.includes(a.id) && a.source_recording_id)
          return {
            key: s.id,
            prior: priorPosition(s),
            x: (i % 3) * 276,
            y: Math.floor(i / 3) * 355,
            open: () => edit(s),
            label: s.title,
            drop: (e: React.DragEvent) => {
              const a = assets.find((a) => a.id === e.dataTransfer.getData('text/resource'))
              const file = e.dataTransfer.files[0]
              void run(() => attach(s, a, file))
            },
            body: (
              <div className={'film-card wash' + (i % 4)}>
                <div className="film-image">
                  <Photo id={photo?.id} />
                  <b>{String(i + 1).padStart(2, '0')}</b>
                  <small>{s.estimated_minutes} min</small>
                  {selected && (
                    <button
                      aria-label={'Attach to ' + s.title}
                      disabled={busy}
                      onClick={() => run(() => attach(s, selected))}
                    >
                      <Plus size={18} />
                    </button>
                  )}
                </div>
                <div className="film-copy">
                  <small>
                    {s.act} · {s.emotional_tone || s.development_status}
                  </small>
                  <button className="card-title" onClick={() => edit(s)}>
                    {s.title}
                  </button>
                  <p>{s.description || 'Add a beat or a line of dialogue.'}</p>
                  <small>
                    {[s.location, ...s.characters.map((c) => c.title)].filter(Boolean).join(' · ')}
                  </small>
                  <div className="studio-row">
                    <button onClick={() => edit(s)}>Edit card</button>
                    {s.screenplay_document_id && (
                      <button onClick={() => write(s.screenplay_document_id)}>Draft</button>
                    )}
                    {audio && <button onClick={() => solo(focus === s.id ? '' : s.id)}>Audio</button>}
                    <button
                      aria-label={'Ask about ' + s.title}
                      onClick={() => ask('Develop this scene: ' + s.title)}
                    >
                      <Sparkles size={14} />
                    </button>
                    <button aria-label={'Duplicate ' + s.title} onClick={() => duplicate(s)}>
                      <Copy size={14} />
                    </button>
                    <button aria-label={'Remove ' + s.title} onClick={() => discard(s)}>
                      <Trash2 size={14} />
                    </button>
                  </div>
                  {audio?.source_recording_id && focus === s.id && (
                    <AudioNote token={token} id={audio.source_recording_id} />
                  )}
                </div>
              </div>
            ),
          }
        })}
      >
        <div className="floor-empty">
          <Clapperboard />
          <h2>Start your first scene</h2>
          <button onClick={create}>Add scene</button>
        </div>
      </Canvas>
    </div>
  )
}

export function Tracks({ scenes, edit, reload, emotions = false }: Props & { emotions?: boolean }) {
  const { token, project, pieces, put, remove } = useStudio()
  const [chrono, toggle] = useState(false),
    [hidden, hide] = useState<string[]>([]),
    [chosen, pick] = useState('')
  const [prior, remember] = useState<string[]>([]),
    [next, forward] = useState<string[]>([]),
    [busy, wait] = useState(false)
  const [size, zoom] = useState(125)
  const timeline = pieces.find((p) => p.kind === 'track')
  const rank = (s: SceneCard) => {
    const n = timeline?.refs?.indexOf(s.id) ?? -1
    return n === -1 ? Infinity : n
  }
  const list = chrono ? [...scenes].sort((a, b) => rank(a) - rank(b)) : scenes
  const current = list.find((s) => s.id === chosen) || list[0]
  if (!current) return <p>Add a scene on the corkboard to start your timeline.</p>
  const idx = list.indexOf(current)
  const cast = [...new Map(scenes.flatMap((s) => s.characters.map((c) => [c.id, c] as const))).values()]
  const threads = pieces.filter((p) => p.kind === 'thread')
  const rows = [
    ...cast.map((c) => ({
      id: c.id,
      title: c.title,
      has: (s: SceneCard) => s.characters.some((o) => o.id === c.id),
    })),
    ...threads.map((t) => ({
      id: t.id,
      title: t.title || '',
      has: (s: SceneCard) => t.refs?.includes(s.id),
    })),
  ]
  const arc = (s: SceneCard) =>
    pieces.find((p) => p.kind === 'continuity' && p.subject === s.id) ||
    piece('continuity', { subject: s.id, value: 50 })
  const field = arc(current)
  const ids = list.map((s) => s.id)
  async function save(order: string[], mode = 'move') {
    if (busy) return
    if (chrono) {
      put({ ...(timeline || piece('track')), refs: order })
      return
    }
    wait(true)
    try {
      await request(
        '/projects/' + project + '/scene-order',
        { method: 'PUT', body: JSON.stringify({ ids: order }) },
        token,
      )
      remember(mode === 'undo' ? [] : ids)
      forward(mode === 'undo' ? ids : [])
      await reload()
    } catch (e) {
      flash(String(e))
    } finally {
      wait(false)
    }
  }
  function move(id: string, n: number) {
    if (!ids.includes(id) || n < 0 || n >= ids.length) return
    const order = ids.filter((t) => t !== id)
    order.splice(n, 0, id)
    pick(id)
    void save(order)
  }
  const minutes = list.reduce((n, s) => n + s.estimated_minutes, 0)
  const widths = list.map((s) => Math.max(84, (size * s.estimated_minutes * list.length) / (minutes || 1)))
  const centers = widths.map((w, i) => w / 2 + widths.slice(0, i).reduce((a, b) => a + b, 0))
  const total = widths.reduce((a, b) => a + b, 0)
  return (
    <section className="studio-ui tracks">
      <div className="studio-row">
        <button aria-pressed={!chrono} onClick={() => toggle(false)}>
          Screen order
        </button>
        <button aria-pressed={chrono} onClick={() => toggle(true)}>
          Chronology
        </button>
        <b>{Number(minutes.toFixed(1))} min</b>
        <input
          aria-label="Timeline zoom"
          type="range"
          min="90"
          max="300"
          value={size}
          onChange={(e) => zoom(+e.target.value)}
        />
        {!chrono && prior.length > 0 && (
          <button disabled={busy} onClick={() => save(prior, 'undo')}>
            Undo order
          </button>
        )}
        {!chrono && next.length > 0 && (
          <button disabled={busy} onClick={() => save(next, 'redo')}>
            Redo order
          </button>
        )}
        <History />
      </div>
      <p>
        Drag a scene to reorder it.{' '}
        {chrono
          ? 'Chronology leaves screen order intact.'
          : 'Screen order also updates the outline within each act.'}
      </p>
      <div className="track-window">
        <div style={{ width: total + 115 }}>
          <div className="track-line">
            <small>Scenes</small>
            {list.map((s, i) => (
              <button
                key={s.id}
                draggable
                disabled={busy}
                style={{ width: widths[i] }}
                aria-pressed={s.id === current.id}
                onClick={() => pick(s.id)}
                onDragStart={(e) => {
                  drag(e, s)
                  e.dataTransfer.setData('text/scene', s.id)
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault()
                  move(e.dataTransfer.getData('text/scene'), i)
                }}
              >
                <small>
                  {i + 1} · {s.estimated_minutes}m
                </small>
                {s.title}
              </button>
            ))}
          </div>
          {!emotions &&
            rows
              .filter((r) => !hidden.includes(r.id))
              .map((r, i) => (
                <div className="track-line" key={r.id}>
                  <button title={'Hide ' + r.title} onClick={() => hide([...hidden, r.id])}>
                    {r.title}
                  </button>
                  {list.map((s, j) => (
                    <button
                      key={s.id}
                      aria-label={r.title + ' in ' + s.title}
                      style={{
                        width: widths[j],
                        background: r.has(s)
                          ? ['#71509e', '#a34e77', '#426783', '#397970'][i % 4]
                          : undefined,
                      }}
                      onClick={() => pick(s.id)}
                    >
                      {r.has(s) ? '●' : ''}
                    </button>
                  ))}
                </div>
              ))}
          <div className="track-line">
            <small>Intensity</small>
            <svg width={total} height={135} role="img" aria-label="Scene intensity curve">
              {[20, 70, 120].map((y) => (
                <path key={y} d={'M0 ' + y + 'h' + total} stroke="var(--line)" />
              ))}
              <polyline
                fill="none"
                stroke="#bc90f7"
                strokeWidth="3"
                points={list.map((s, i) => centers[i] + ',' + (120 - (arc(s).value ?? 50))).join(' ')}
              />
              {list.map((s, i) => (
                <circle
                  key={s.id}
                  cx={centers[i]}
                  cy={120 - (arc(s).value ?? 50)}
                  r={idx === i ? 7 : 4}
                  fill={idx === i ? '#fbafae' : '#bc90f7'}
                />
              ))}
            </svg>
          </div>
        </div>
      </div>
      <div className="studio-row">
        {hidden.length > 0 && <button onClick={() => hide([])}>Show hidden tracks</button>}
        <button disabled={!idx || busy} onClick={() => move(current.id, idx - 1)}>
          ← Earlier
        </button>
        <button disabled={idx === list.length - 1 || busy} onClick={() => move(current.id, idx + 1)}>
          Later →
        </button>
        <button onClick={() => edit(current)}>Edit {current.title}</button>
        <label>
          Intensity {field.value ?? 50}{' '}
          <input
            aria-label="Intensity"
            type="range"
            value={field.value ?? 50}
            onChange={(e) => put({ ...field, value: +e.target.value })}
          />
        </label>
      </div>
      <div className="studio-row">
        <button
          onClick={() => {
            const title = prompt('Storyline, e.g. Flashbacks')
            if (title?.trim()) put(piece('thread', { title: title.slice(0, 100), refs: [current.id] }))
          }}
        >
          ＋ Storyline
        </button>
        {threads.map((t) => (
          <span key={t.id}>
            <button
              aria-pressed={!!t.refs?.includes(current.id)}
              onClick={() =>
                put({
                  ...t,
                  refs: t.refs?.includes(current.id)
                    ? t.refs.filter((i) => i !== current.id)
                    : [...(t.refs || []), current.id],
                })
              }
            >
              {t.title}
            </button>
            <button aria-label={'Delete storyline ' + t.title} onClick={() => remove(t.id)}>
              ×
            </button>
          </span>
        ))}
      </div>
      <p>Select storylines for this scene. The intensity starts at 50 until you set it.</p>
      <h3>Continuity · {current.title}</h3>
      <textarea
        key={current.id + field.text}
        defaultValue={field.text}
        maxLength={14000}
        placeholder="Costumes, props, hair, injuries and details to match…"
        onBlur={(e) => {
          if (e.target.value !== (field.text || '')) put({ ...field, text: e.target.value })
        }}
      />
      <button
        onClick={() =>
          ask(
            'Check continuity across these scenes, citing specific inconsistencies.',
            list
              .filter((s) => arc(s).text)
              .slice(0, 10)
              .map((s) => ({ title: s.title, text: arc(s).text })),
          )
        }
      >
        Review continuity <ArrowRight size={14} />
      </button>
    </section>
  )
}
