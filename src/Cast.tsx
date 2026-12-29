import { useEffect, useRef, useState } from 'react'
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  useViewport,
  applyNodeChanges,
  type Node,
  type NodeProps,
  type Edge,
  type ReactFlowInstance,
} from '@xyflow/react'
import {
  api,
  type Memory,
  type CharacterProfile as Person,
  type SceneCard,
  type VisualReference,
} from './api'
import { ask, drag, flash, History, Photo, piece, Sheet, useStudio, priorPosition } from './Workspace'
import { Maximize2, Scan, UsersRound } from 'lucide-react'

type CastNode = Node<
  {
    person: Person
    family?: string
    select: () => void
    portrait: (f: File) => void
    line: (id: string) => void
  },
  'person'
>
function Portrait({ data: { person: p, family, select, portrait, line } }: NodeProps<CastNode>) {
  const zoom = useViewport().zoom
  return (
    <div
      className="cast-node"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        const f = e.dataTransfer.files[0]
        if (f) portrait(f)
        else line(e.dataTransfer.getData('application/pearl-dialogue'))
      }}
    >
      <Handle position={Position.Left} type="target" />
      <button onClick={select}>
        <span>{p.portrait_reference_id ? <Photo id={p.portrait_reference_id} /> : p.title[0]}</span>
        <b>{p.title}</b>
        <small>{family || p.narrative_role || 'Character'}</small>
        {zoom > 1.16 && <p>{p.description.slice(0, 100)}</p>}
      </button>
      <Handle position={Position.Right} type="source" />
    </div>
  )
}
const types = { person: Portrait }
const labels = ['Role', 'Motivation', 'Conflict', 'Arc', 'Dialogue', 'Wardrobe']
const fields = [
  'narrative_role',
  'motivations',
  'internal_conflict',
  'character_arc',
  'dialogue_notes',
  'costume_notes',
] as const
export function Cast({
  memory,
  people,
  create,
  profile,
  connect,
  edge,
  refresh,
  photos,
}: {
  memory: Memory
  people: Person[]
  create: () => void
  profile: (id: string) => void
  connect: (a: string, b: string) => void
  edge: (id: string, label: string) => void
  refresh: () => Promise<void>
  photos: VisualReference[]
}) {
  const { pieces, put, remove, project, token, refresh: refreshProject } = useStudio()
  const [scenes, load] = useState<SceneCard[]>([]),
    [time, seek] = useState(0)
  const [selected, select] = useState(''),
    [second, pair] = useState(''),
    [compare, show] = useState(false)
  const [full, expand] = useState(false),
    [spoilers, reveal] = useState(false),
    [group, filter] = useState('')
  const [nodes, update] = useState<CastNode[]>([])
  const flow = useRef<ReactFlowInstance<CastNode, Edge>>()
  const [dialog, open] = useState<{ target: string; label: string }>()
  const [pending, place] = useState<{ x: number; y: number }>()
  const [family, name] = useState('')
  const lines = memory.ideas.filter((i) => i.category === 'dialogue')
  const isLinked = (person: string, line: string) =>
    memory.connections.some(
      (c) =>
        (c.source_id === person && c.target_id === line) || (c.source_id === line && c.target_id === person),
    )
  async function addLine(person: Person, id: string) {
    if (!lines.some((i) => i.id === id)) return
    if (isLinked(person.id, id)) {
      flash('Dialogue already linked')
      return
    }
    try {
      await api.createConnection(token, project, person.id, id, 'dialogue')
      await refreshProject()
      flash('Dialogue linked to ' + person.title)
    } catch (e) {
      flash(String(e))
    }
  }
  const currentScene = scenes[time - 1]
  const saved = (id: string) => pieces.find((p) => p.kind === 'cast' && p.subject === id)
  const visible = people.filter((p) => !group || saved(p.id)?.title === group)
  const who = visible.find((p) => p.id === selected)
  const active = who || visible[0]
  const other = visible.find((p) => p.id === second && p !== active)
  useEffect(() => name(active ? saved(active.id)?.title || '' : ''), [active?.id, pieces])
  const groups = [...new Set(people.map((p) => saved(p.id)?.title).filter(Boolean))]
  const openPanel = (person: Person) => {
    select(person.id)
    name(saved(person.id)?.title || '')
  }
  useEffect(() => {
    api
      .scenes(token, project)
      .then(load)
      .catch((e) => flash(String(e)))
  }, [token, project])
  useEffect(() => {
    if (!pending || !people.length) return
    const p = people[0]
    if (!saved(p.id) && !nodes.some((n) => n.id === p.id)) {
      put(piece('cast', { subject: p.id, ...pending }))
      place(undefined)
    }
  }, [people.length])
  async function assign(person: Person, file?: File, id?: string) {
    try {
      if (file)
        id = (
          await api.uploadVisualReference(token, project, file, { title: person.title, category: 'casting' })
        ).id
      if (!id) return
      await api.addVisualReferenceLink(token, project, id, person.id, 'portrait')
      if (person.portrait_reference_id && person.portrait_reference_id !== id)
        await api.unlinkVisualReference(token, project, person.portrait_reference_id, person.id)
      await refresh()
    } catch (e) {
      flash(String(e))
    }
  }
  function position(i: number) {
    const count = visible.length,
      a = (i * 2 * Math.PI) / count + (count === 2 ? Math.PI : -Math.PI / 2)
    return {
      x: Math.round(Math.cos(a) * Math.max(180, count * 37)),
      y: Math.round(Math.sin(a) * Math.max(155, count * 34)),
    }
  }
  function entry(id: string) {
    return saved(id) || piece('cast', { subject: id, ...nodes.find((n) => n.id === id)?.position })
  }
  useEffect(() => {
    const map = visible.map((person, i): CastNode => {
      const layout = saved(person.id)
      const related = !who || who.id === person.id || who.relationships.some((r) => r.id === person.id)
      return {
        id: person.id,
        type: 'person',
        position:
          layout?.x !== undefined ? { x: layout.x, y: layout.y || 0 } : priorPosition(person) || position(i),
        className: who?.id === person.id ? 'cast-current' : related ? '' : 'cast-faint',
        data: {
          person,
          family: layout?.title,
          select: () => openPanel(person),
          portrait: (f) => assign(person, f),
          line: (id) => addLine(person, id),
        },
      }
    })
    update(map)
  }, [people, pieces, selected, group, memory])
  function fit() {
    setTimeout(() => flow.current?.fitView({ padding: 0.24, maxZoom: 1.15, duration: 280 }), 65)
  }
  useEffect(fit, [group, people.length])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') expand(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  function bond(a: string, b: string) {
    return pieces
      .filter(
        (p) =>
          p.kind === 'bond' && ((p.subject === a && p.target === b) || (p.subject === b && p.target === a)),
      )
      .map((p) => ({ p, n: p.refs?.[0] ? scenes.findIndex((s) => s.id === p.refs![0]) + 1 : 0 }))
      .filter(({ p, n }) => (!p.refs?.[0] || n > 0) && n <= time)
      .sort((a, b) => b.n - a.n)[0]?.p
  }
  const edges: Edge[] = visible.flatMap((p) =>
    p.relationships
      .filter((r) => p.id < r.id && visible.some((v) => v.id === r.id))
      .map((r) => {
        const point = bond(p.id, r.id),
          hot = who && [p.id, r.id].includes(who.id)
        return {
          source: p.id,
          target: r.id,
          id: r.connection_id,
          label: point?.hidden && !spoilers ? 'Unrevealed' : point?.title || r.relationship,
          animated: hot,
          style: {
            stroke: point?.color || '#bc9bdc',
            strokeWidth: hot ? 3 : 1.7,
            opacity: !who || hot ? 1 : 0.22,
          },
          labelStyle: { fill: '#f6edff', fontSize: 12 },
          labelBgStyle: { fill: '#38294e' },
          labelBgBorderRadius: 8,
        }
      }),
  )
  return (
    <section className={'cast-work studio-ui ' + (full ? 'expanded' : '')}>
      <div className="studio-row">
        <button
          onClick={() => {
            put(...visible.map((p, i) => ({ ...entry(p.id), ...position(i) })))
            fit()
          }}
        >
          Arrange
        </button>
        <button aria-label="Fit cast" onClick={fit}>
          <Scan size={16} />
        </button>
        <button onClick={() => connect(active?.id || '', '')}>＋ Relationship</button>
        <select
          aria-label="Filter by group"
          value={group}
          onChange={(e) => {
            filter(e.target.value)
            select('')
          }}
        >
          <option value="">All groups</option>
          {groups.map((g) => (
            <option key={g}>{g}</option>
          ))}
        </select>
        <button aria-pressed={spoilers} onClick={() => reveal(!spoilers)}>
          Reveal secrets
        </button>
        <History />
        <button
          aria-label="Full screen"
          onClick={() => {
            expand(!full)
            fit()
          }}
        >
          <Maximize2 size={16} />
        </button>
      </div>
      {!!lines.length && (
        <div className="assets dialogue-tray">
          <small>Drag dialogue to a portrait or select to link to {active?.title || 'a character'}</small>
          {lines.map((i) => (
            <button
              draggable
              key={i.id}
              disabled={!active}
              title={i.description || i.title}
              onDragStart={(e) => {
                drag(e, { title: i.title, text: i.description })
                e.dataTransfer.setData('application/pearl-dialogue', i.id)
              }}
              onClick={() => active && addLine(active, i.id)}
            >
              {i.description || i.title}
            </button>
          ))}
        </div>
      )}
      <div className="constellation">
        <div
          className="star-field"
          onDoubleClick={(e) => {
            if ((e.target as Element).classList.contains('react-flow__pane')) {
              const pos = flow.current?.screenToFlowPosition({ x: e.clientX, y: e.clientY })
              place(pos)
              create()
            }
          }}
        >
          <ReactFlow<CastNode, Edge>
            nodeTypes={types}
            nodes={nodes}
            edges={edges}
            onInit={(instance) => {
              flow.current = instance
              fit()
            }}
            minZoom={0.12}
            maxZoom={2}
            zoomOnDoubleClick={false}
            onNodesChange={(changes) => update((old) => applyNodeChanges(changes, old))}
            onNodeDragStop={(_, n, all) =>
              put(...(all.length ? all : [n]).map((node) => ({ ...entry(node.id), ...node.position })))
            }
            onPaneClick={() => select('')}
            onConnect={(e) => connect(e.source, e.target)}
            onEdgeClick={(_, e) => {
              const rel = people
                .find((p) => p.id === e.source)
                ?.relationships.find((r) => r.connection_id === e.id)
              if (rel) edge(e.id, rel.relationship)
            }}
            deleteKeyCode={null}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#ae8cd54f" gap={21} />
            <Controls />
            <MiniMap pannable zoomable nodeColor="#ba96ec" />
          </ReactFlow>
          {!visible.length && (
            <div className="floor-empty">
              <UsersRound />
              <h2>Start your ensemble</h2>
              <button onClick={create}>New character</button>
            </div>
          )}
        </div>
        <aside>
          {active && (
            <>
              <small>
                {who ? 'IN FOCUS' : 'ENSEMBLE'} · {active.relationships.length} LINKS
              </small>
              <h2 draggable onDragStart={(e) => drag(e, { title: active.title, text: active.description })}>
                {active.title}
              </h2>
              <p>
                {active.description ||
                  'Drag a portrait onto a character. Connect the dots beside two portraits to define a relationship.'}
              </p>
              <div className="studio-row">
                <button onClick={() => profile(active.id)}>Open dossier</button>
                <label className="upload-face">
                  Portrait
                  <input
                    aria-label="Upload portrait"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void assign(active, e.target.files?.[0])}
                  />
                </label>
              </div>
              {photos.some((p) => p.has_image) && (
                <select
                  aria-label="Choose portrait"
                  value={active.portrait_reference_id || ''}
                  onChange={(e) => void assign(active, undefined, e.target.value)}
                >
                  <option value="">Choose from inspiration</option>
                  {photos
                    .filter((p) => p.has_image)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
              )}
              <form
                className="studio-row"
                onSubmit={(e) => {
                  e.preventDefault()
                  put({ ...entry(active.id), title: family.trim() })
                  filter('')
                }}
              >
                <input
                  aria-label="Group name"
                  maxLength={70}
                  placeholder={saved(active.id)?.title || 'Family or group'}
                  value={family}
                  onChange={(e) => name(e.target.value)}
                />
                <button>Group</button>
              </form>
              {active.relationships.map((r) => {
                const b = bond(active.id, r.id)
                return (
                  <div className="bond" key={r.connection_id}>
                    <button
                      onClick={() => {
                        const match = people.find((p) => p.id === r.id)
                        if (match) {
                          filter('')
                          openPanel(match)
                        }
                      }}
                    >
                      {r.title}
                    </button>
                    <button onClick={() => open({ target: r.id, label: r.relationship })}>
                      {b?.hidden && !spoilers ? 'Unrevealed' : b?.title || r.relationship}
                    </button>
                  </div>
                )
              })}
              <select
                aria-label="Compare character"
                value={other?.id || ''}
                onChange={(e) => pair(e.target.value)}
              >
                <option value="">Compare with…</option>
                {visible
                  .filter((p) => p !== active)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
              {other && other !== active && (
                <div className="studio-row">
                  <button onClick={() => show(true)}>Compare</button>
                  <button
                    onClick={() =>
                      ask(
                        'Analyse the relationship between ' + active.title + ' and ' + other.title,
                        [active, other].map((p) => ({ title: p.title, text: p.description })),
                      )
                    }
                  >
                    Ask PEARL
                  </button>
                </div>
              )}
              {lines
                .filter((i) => isLinked(active.id, i.id))
                .map((i) => (
                  <blockquote key={i.id}>{i.description || i.title}</blockquote>
                ))}
              <small>Double click open space to add a character.</small>
            </>
          )}
        </aside>
      </div>
      <div className="studio-row scrub">
        <small>Relationship timeline</small>
        <input
          type="range"
          min="0"
          max={scenes.length}
          aria-label="Relationship timeline"
          value={time}
          onChange={(e) => seek(+e.target.value)}
        />
        <b>{currentScene?.title || 'Opening'}</b>
      </div>
      {compare && active && other && (
        <Sheet title={active.title + ' & ' + other.title} close={() => show(false)}>
          <div className="pair">
            {[active, other].map((p) => (
              <div key={p.id}>
                <Photo id={p.portrait_reference_id || ''} />
                <h3>{p.title}</h3>
                {fields.map((f, i) => (
                  <div key={f}>
                    <small>{labels[i]}</small>
                    <p>{p[f] || '—'}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        </Sheet>
      )}
      {dialog && active && (
        <Sheet title={'Relationship · ' + (currentScene?.title || 'Opening')} close={() => open(undefined)}>
          <p>
            Changes apply from this point until the next change. Hidden labels are a presentation setting. The
            original link stays visible in the dossier.
          </p>
          {(() => {
            const old = pieces.find(
              (p) =>
                p.kind === 'bond' &&
                [p.subject, p.target].includes(active.id) &&
                [p.subject, p.target].includes(dialog.target) &&
                p.refs?.[0] === currentScene?.id,
            )
            return (
              <form
                className="studio-stack"
                onSubmit={(e) => {
                  e.preventDefault()
                  const data = new FormData(e.currentTarget)
                  put({
                    ...(old ||
                      piece('bond', {
                        subject: active.id,
                        target: dialog.target,
                        refs: currentScene ? [currentScene.id] : [],
                      })),
                    title: String(data.get('label')),
                    hidden: data.has('hidden'),
                    color: String(data.get('color')),
                  })
                  open(undefined)
                }}
              >
                <label>
                  New relationship
                  <input name="label" required maxLength={80} defaultValue={old?.title || dialog.label} />
                </label>
                <label>
                  Line colour <input type="color" name="color" defaultValue={old?.color || '#c79ffa'} />
                </label>
                <label>
                  <input type="checkbox" name="hidden" defaultChecked={old?.hidden} /> Hide reveal
                </label>
                <button>Save change</button>
                {old && (
                  <button
                    type="button"
                    onClick={() => {
                      remove(old.id)
                      open(undefined)
                    }}
                  >
                    Remove change
                  </button>
                )}
              </form>
            )
          })()}
        </Sheet>
      )}
    </section>
  )
}
