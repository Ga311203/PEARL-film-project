import { useLinker, GuideBlank, travel } from './Universe'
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
import {
  Maximize2,
  Minimize2,
  Scan,
  Link2,
  LayoutGrid,
  X,
  Pencil,
  LocateFixed,
  ArrowRight,
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  Plus,
  FileImage,
} from 'lucide-react'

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
      <button aria-label={'Select ' + p.title} onClick={select}>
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
  allPeople,
  selected,
  select,
  clearSearch,
  edge,
  refresh,
  photos,
}: {
  memory: Memory
  people: Person[]
  create: (point?: { x: number; y: number }) => void
  profile: (id: string) => void
  allPeople: Person[]
  selected: string
  select: (id: string) => void
  clearSearch: () => void
  edge: (id: string, label: string) => void
  refresh: () => Promise<void>
  photos: VisualReference[]
}) {
  const { pieces, put, remove, project, token, refresh: refreshProject } = useStudio()
  const [scenes, load] = useState<SceneCard[]>([]),
    [time, seek] = useState(0)
  const [second, pair] = useState(''),
    [compare, show] = useState(false)
  const [full, expand] = useState(false),
    [spoilers, reveal] = useState(false),
    [group, filter] = useState('')
  const [nodes, update] = useState<CastNode[]>([])
  const flow = useRef<ReactFlowInstance<CastNode, Edge>>()
  const [dialog, open] = useState<{ target: string; label: string }>()
  const linker = useLinker(
    allPeople,
    memory,
    async (id) => {
      await Promise.all([refresh(), refreshProject()])
      filter('')
      clearSearch()
      select(id)
    },
    true,
  )
  const picking = linker.picking !== null
  function newPerson(point?: { x: number; y: number }) {
    linker.cancel()
    filter('')
    create(point)
  }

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
  const active = who
  const other = visible.find((p) => p.id === second && p !== active)
  useEffect(() => name(active ? saved(active.id)?.title || '' : ''), [active?.id, pieces])
  const groups = [...new Set(people.map((p) => saved(p.id)?.title).filter(Boolean))]
  const openPanel = (person: Person) => {
    if (linker.pick(person.id)) return
    select(person.id)
    name(saved(person.id)?.title || '')
  }
  useEffect(() => {
    api
      .scenes(token, project)
      .then(load)
      .catch((e) => flash(String(e)))
  }, [token, project])
  const locate = (person: Person) => {
    openPanel(person)
    if (picking) return
    if (!visible.some((p) => p.id === person.id)) {
      filter('')
      clearSearch()
    }
    window.setTimeout(() => {
      const view = flow.current,
        node = view?.getNode(person.id)
      if (node && view)
        void view.setCenter(node.position.x + 70, node.position.y + 75, { zoom: 1.04, duration: travel() })
    }, 150)
  }
  useEffect(() => {
    if (group && selected && !visible.some((p) => p.id === selected) && people.some((p) => p.id === selected))
      filter('')
  }, [selected])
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
        className:
          (linker.picking ?? who?.id) === person.id ? 'cast-current' : picking || related ? '' : 'cast-faint',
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
  }, [people, pieces, selected, group, memory, linker.pick])
  function fit() {
    setTimeout(() => flow.current?.fitView({ padding: 0.17, maxZoom: 1.1, duration: travel() }), 65)
  }
  useEffect(fit, [
    group,
    people
      .map((p) => p.id)
      .sort()
      .join(','),
    allPeople.length,
  ])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape' && !picking && !document.querySelector('dialog[open],.workspace-modal'))
        expand(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [picking])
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
          animated: !!hot && !!travel(),
          interactionWidth: 28,
          style: {
            stroke: point?.color || 'var(--accent)',
            strokeWidth: hot ? 3 : 1.7,
            opacity: !who || hot ? 1 : 0.22,
          },
          labelStyle: { fill: 'var(--ink)', fontSize: 12 },
          labelBgStyle: { fill: 'var(--panel-strong)' },
          labelBgBorderRadius: 8,
        }
      }),
  )
  function startLink() {
    if (visible.length < 2) linker.open(active?.id)
    else linker.start(active?.id)
  }
  const roster = [...visible].sort((a, b) => a.title.localeCompare(b.title))
  return (
    <section className={'cast-work studio-ui u-cast ' + (full ? 'expanded' : '')}>
      <div className="u-tools">
        {allPeople.length >= 2 ? (
          <button className="u-link" onClick={picking ? linker.cancel : startLink} aria-pressed={picking}>
            <Link2 size={16} />
            Connect
          </button>
        ) : allPeople.length === 1 ? (
          <button className="u-link" onClick={() => newPerson()}>
            <Plus size={16} />
            Add a second character
          </button>
        ) : null}
        <button
          disabled={!visible.length}
          onClick={() => {
            put(...visible.map((p, i) => ({ ...entry(p.id), ...position(i) })))
            fit()
          }}
        >
          <LayoutGrid size={15} />
          Arrange
        </button>
        <button disabled={!visible.length} title="Fit everyone on the map" onClick={fit}>
          <Scan size={16} />
          Fit
        </button>
        {(groups.length > 0 || group) && (
          <select
            aria-label="Filter by group"
            value={group}
            onChange={(e) => {
              filter(e.target.value)
              select('')
              linker.cancel()
            }}
          >
            <option value="">All groups</option>
            {groups.map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        )}
        {pieces.some((p) => p.kind === 'bond' && p.hidden) && (
          <button aria-pressed={spoilers} onClick={() => reveal(!spoilers)}>
            {spoilers ? <EyeOff size={15} /> : <Eye size={15} />}
            {spoilers ? 'Hide secrets' : 'Reveal secrets'}
          </button>
        )}
        <History />
        <button
          aria-label={full ? 'Exit full screen' : 'Full screen'}
          title="Full screen"
          onClick={() => {
            expand(!full)
            fit()
          }}
        >
          {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
        </button>
      </div>
      {linker.banner}
      {!!lines.length && (
        <div className="assets dialogue-tray">
          <small>{active ? 'Select a line for ' + active.title : 'Drag a line to a portrait'}</small>
          {lines.map((i) => (
            <button
              draggable
              key={i.id}
              disabled={picking}
              title={i.description || i.title}
              onDragStart={(e) => {
                drag(e, { title: i.title, text: i.description })
                e.dataTransfer.setData('application/pearl-dialogue', i.id)
              }}
              onClick={() =>
                active ? addLine(active, i.id) : flash('Select a portrait first or drag the line onto one.')
              }
            >
              {i.description || i.title}
            </button>
          ))}
        </div>
      )}
      <div className={'constellation u-grid ' + (active && !picking ? 'has-detail' : '')}>
        <div
          className={'star-field u-sky ' + (picking ? 'is-picking' : '')}
          onDoubleClick={(e) => {
            if ((e.target as Element).classList.contains('react-flow__pane')) {
              const pos = flow.current?.screenToFlowPosition({ x: e.clientX, y: e.clientY })
              if (!picking) newPerson(pos)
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
            onPaneClick={() => {
              if (!picking) select('')
            }}
            nodesDraggable={!picking}
            onConnect={(e) => linker.open(e.source, e.target)}
            onEdgeClick={(_, e) => {
              const rel = people
                .find((p) => p.id === e.source)
                ?.relationships.find((r) => r.connection_id === e.id)
              if (rel) edge(e.id, rel.relationship)
            }}
            deleteKeyCode={null}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="var(--u-grid)" gap={21} />
            <Controls showInteractive={false} />
            {visible.length > 7 && <MiniMap pannable zoomable nodeColor="var(--accent)" />}
          </ReactFlow>
          {!visible.length && (
            <GuideBlank
              cast
              filtered={!!allPeople.length}
              reset={() => {
                clearSearch()
                filter('')
              }}
              create={() => newPerson()}
            />
          )}
        </div>
        <aside className="u-pane" key={active?.id || 'cast'}>
          {!active || picking ? (
            <>
              <div className="u-caption">
                <span>{picking ? 'Choose a character' : 'Cast'}</span>
                <small>{visible.length}</small>
              </div>
              <p>
                {!allPeople.length
                  ? 'Your characters will appear here.'
                  : picking
                    ? 'Choose a name here or select a portrait.'
                    : 'Choose a name to find them on the map and see who they know.'}
              </p>
              {roster
                .filter((p) => p.id !== linker.picking)
                .map((p) => (
                  <button className="u-entry" key={p.id} onClick={() => locate(p)}>
                    <span className="u-avatar">
                      {p.portrait_reference_id ? <Photo id={p.portrait_reference_id} /> : p.title[0]}
                    </span>
                    <span>
                      <b>{p.title}</b>
                      <small>
                        {p.narrative_role ||
                          saved(p.id)?.title ||
                          p.relationships.length + (p.relationships.length === 1 ? ' link' : ' links')}
                      </small>
                    </span>
                    <LocateFixed size={15} />
                  </button>
                ))}
            </>
          ) : (
            <>
              <div className="u-caption">
                <span>{active.narrative_role || 'Character'}</span>
                <button aria-label="Back to cast" onClick={() => select('')}>
                  <X size={16} />
                </button>
              </div>
              <h2 draggable onDragStart={(e) => drag(e, { title: active.title, text: active.description })}>
                {active.title}
              </h2>
              {active.description && <p>{active.description}</p>}
              <div className="u-inline">
                <button className="u-main" onClick={() => profile(active.id)}>
                  <FileImage size={15} />
                  Open dossier
                </button>
                {allPeople.length > 1 && (
                  <button onClick={startLink}>
                    <Link2 size={15} />
                    Connect to…
                  </button>
                )}
              </div>
              <div className="u-caption">Relationships · {active.relationships.length}</div>
              {!active.relationships.length && (
                <p>
                  {allPeople.length > 1
                    ? 'Choose Connect to… and select a second person.'
                    : 'Add a second character to make your first relationship.'}
                </p>
              )}
              {active.relationships.map((r) => {
                const b = bond(active.id, r.id)
                const match = allPeople.find((p) => p.id === r.id)
                return (
                  <div key={r.connection_id} className="u-bond bond">
                    <button onClick={() => match && locate(match)}>
                      {r.title}
                      <ArrowRight size={13} />
                    </button>
                    <button
                      title="Record a change at the selected scene"
                      onClick={() => open({ target: r.id, label: b?.title || r.relationship })}
                    >
                      {b?.hidden && !spoilers ? 'Unrevealed' : b?.title || r.relationship}
                      <Pencil size={12} />
                    </button>
                  </div>
                )
              })}
              {active.relationships.length > 0 && (
                <p>
                  Select a label to change it at <b>{currentScene?.title || 'Opening'}</b>. Select a line on
                  the map to edit the original link.
                </p>
              )}
              <details className="u-detail">
                <summary>Portrait and group</summary>
                <label className="upload-face">
                  Upload portrait
                  <input
                    aria-label="Upload portrait"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void assign(active, e.target.files?.[0])}
                  />
                </label>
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
                  <button>Save group</button>
                </form>
              </details>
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
            </>
          )}
        </aside>
      </div>
      {linker.dialog}
      {scenes.length > 0 && (
        <div className="studio-row scrub">
          <small>Relationships by scene</small>
          <button aria-label="Previous scene" disabled={!time} onClick={() => seek(time - 1)}>
            <ChevronLeft size={15} />
          </button>
          <input
            type="range"
            min="0"
            max={scenes.length}
            aria-label="Relationship timeline"
            value={time}
            onChange={(e) => seek(+e.target.value)}
          />
          <button aria-label="Next scene" disabled={time === scenes.length} onClick={() => seek(time + 1)}>
            <ChevronRight size={15} />
          </button>
          <b>{currentScene?.title || 'Opening'}</b>
        </div>
      )}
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
