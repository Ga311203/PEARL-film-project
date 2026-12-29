import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Maximize2,
  Minimize2,
  MousePointer2,
  PenLine,
  MoveUpRight,
  StickyNote,
  Magnet,
  Scan,
  Minus,
  Plus,
  Trash2,
  Undo2,
} from 'lucide-react'
import { History, piece, useStudio, type Piece } from './Workspace'

export type Tile = {
  key: string
  label: string
  prior?: Point
  body: ReactNode
  open: () => void
  x: number
  y: number
  group?: string
  drop?: (e: React.DragEvent) => void
}
type Point = { x: number; y: number }
type Gesture = { start: Point; pan: Point; item?: Piece; batch: Piece[]; line?: Piece; pointer: number }
const loc = (p: Piece) => ({ x: p.x || 0, y: p.y || 0 })
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n))
const swatches = ['#ad90ed', '#f5b278', '#78ccd1', '#f491ae', '#a4d5a5']

export function Canvas({
  tiles,
  kind,
  scope = '',
  create,
  children,
  tools,
  initialScale = 1,
}: {
  tiles: Tile[]
  kind: 'scene' | 'photo' | 'stage'
  scope?: string
  create?: () => void
  children?: ReactNode
  tools?: ReactNode
  initialScale?: number
}) {
  const { pieces, put, remove, change, undo, redo, project } = useStudio()
  const area = useRef<HTMLDivElement>(null)
  const gesture = useRef<Gesture>()
  const space = kind + ':' + scope
  const storage = 'pearl:camera:' + project + space
  const [cam, view] = useState(() => {
    try {
      return (
        (JSON.parse(localStorage.getItem(storage) || 'null') as { x: number; y: number; k: number }) || {
          x: 26,
          y: 28,
          k: initialScale,
        }
      )
    } catch {
      return { x: 26, y: 28, k: initialScale }
    }
  })
  const initialView = useRef(false)
  useEffect(() => {
    if (!tiles.length || initialView.current) return
    initialView.current = true
    if (!localStorage.getItem(storage) && tiles.some((t) => t.prior)) fit()
  }, [tiles, storage])
  const [mode, tool] = useState('move'),
    [color, paint] = useState(swatches[0])
  const [active, select] = useState(''),
    [link, from] = useState(''),
    [full, expand] = useState(false)
  const [snap, magnet] = useState(true),
    [preview, draw] = useState<Piece[]>([])
  const [guides, align] = useState<Partial<Point>>({})
  const [note, edit] = useState<Piece>()
  const [group, setGroup] = useState('')
  const [multi, mark] = useState<string[]>([])
  const [resizing, resize] = useState<Piece>()
  const [cache] = useState(() => new Map<string, Piece>())
  const layouts = new Map(pieces.filter((p) => p.kind === kind).map((p) => [p.subject, p]))
  const all = tiles.map((t) => {
    const saved = layouts.get(t.key)
    if (saved) cache.set(t.key, saved)
    if (!cache.has(t.key))
      cache.set(t.key, piece(kind, { subject: t.key, x: t.x, y: t.y, width: kind === 'stage' ? 92 : 238 }))
    const p = cache.get(t.key)!
    return (
      saved || {
        kind,
        id: p.id,
        subject: t.key,
        x: t.prior?.x ?? t.x,
        y: t.prior?.y ?? t.y,
        width: kind === 'stage' ? 92 : 238,
      }
    )
  })
  const objects = [
    ...all,
    ...pieces.filter((p) => p.group === space && ['ink', 'note', 'arrow'].includes(p.kind)),
  ]
  const movement = new Map(preview.map((p) => [p.id, p]))
  const current = objects.map((p) => movement.get(p.id) || (resizing?.id === p.id && resizing) || p)
  const line = preview.find((p) => !objects.some((o) => o.id === p.id))
  const focused = current.find((p) => p.id === active)
  const focusTile = tiles.find((t) => t.key === focused?.subject)
  const point = (e: { clientX: number; clientY: number }) => {
    const box = area.current!.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }
  function world(pos: Point) {
    return { x: (pos.x - cam.x) / cam.k, y: (pos.y - cam.y) / cam.k }
  }
  useEffect(() => {
    const timer = setTimeout(() => localStorage.setItem(storage, JSON.stringify(cam)), 120)
    return () => clearTimeout(timer)
  }, [cam, storage])
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        document.querySelector('dialog[open],.workspace-modal') ||
        (e.target as Element)?.closest('textarea,input,select,[contenteditable=true]')
      )
        return
      if (e.key === 'Escape') {
        expand(false)
        tool('move')
        select('')
        from('')
        mark([])
        edit(undefined)
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [undo, redo])
  function scale(k: number, at?: Point) {
    const el = area.current!
    const cursor = at || { x: el.clientWidth / 2, y: el.clientHeight / 2 }
    const pos = world(cursor)
    k = clamp(k, 0.12, 3)
    view({ x: cursor.x - pos.x * k, y: cursor.y - pos.y * k, k })
  }
  function fit() {
    if (!objects.length) {
      view({ x: 26, y: 28, k: 1 })
      return
    }
    const el = area.current!
    const x = Math.min(...objects.map((p) => p.x || 0)),
      y = Math.min(...objects.map((p) => p.y || 0))
    const w = Math.max(...objects.map((p) => (p.x || 0) + (p.width || 230))) - x
    const h =
      Math.max(...objects.map((p) => (p.y || 0) + (kind === 'stage' ? 94 : kind === 'photo' ? 360 : 310))) - y
    const k = clamp(Math.min((el.clientWidth - 48) / w, (el.clientHeight - 70) / h), 0.12, 1.15)
    view({ x: (el.clientWidth - w * k) / 2 - x * k, y: (el.clientHeight - h * k) / 2 - y * k, k })
  }
  function choose(p?: Piece) {
    select(p?.id || '')
    setGroup(p?.title || '')
  }
  function begin(e: React.PointerEvent<HTMLDivElement>, p?: Piece) {
    if (
      e.button !== 0 ||
      gesture.current ||
      (e.target as Element).closest('button,input,textarea,select,a,audio')
    )
      return
    if (p && e.shiftKey) {
      const key = p.id
      mark((m) => (m.includes(key) ? m.filter((id) => id !== key) : [...m, key]))
      return
    }
    if (mode === 'link' && p?.subject) {
      if (link && link !== p.subject) {
        put(piece('link', { subject: link, target: p.subject, group: space, color }))
        from('')
        tool('move')
      } else from(p.subject)
      return
    }
    const start = point(e)
    if (mode === 'note') {
      edit(piece('note', { ...world(start), group: space, color }))
      tool('move')
      return
    }
    const line =
      mode === 'ink' || mode === 'arrow'
        ? piece(mode, { ...world(start), group: space, color, points: [[0, 0]] })
        : undefined
    if (line) p = undefined
    if (!p || !multi.includes(p.id)) mark([])
    choose(p)
    const batch = p
      ? objects.filter(
          (o) =>
            o === p ||
            o.id === p.id ||
            (p.title && o.title === p.title && o.kind === p.kind && p.kind === 'photo') ||
            (multi.includes(p.id) && multi.includes(o.id)),
        )
      : []
    gesture.current = { pointer: e.pointerId, item: p, batch, start, pan: cam, line }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function motion(e: React.PointerEvent) {
    const g = gesture.current
    if (!g || e.pointerId !== g.pointer) return
    const pos = point(e)
    let dx = (pos.x - g.start.x) / cam.k,
      dy = (pos.y - g.start.y) / cam.k
    if (Math.abs(dx) + Math.abs(dy) < 2) return
    if (g.line) {
      const pts = g.line.points!
      if (g.line.kind === 'arrow') pts.splice(1)
      if (pts.length < 5000) pts.push([dx, dy])
      draw([{ ...g.line }])
      return
    }
    if (!g.item) {
      view({ ...cam, x: g.pan.x + dx * cam.k, y: g.pan.y + dy * cam.k })
      return
    }
    if (snap && g.item.subject) {
      const a = loc(g.item),
        guides: Partial<Point> = {}
      for (const o of objects) {
        if (!o.subject || g.batch.some((p) => p.id === o.id)) continue
        const b = loc(o)
        if (Math.abs(a.x + dx - b.x) < 6 / cam.k) {
          dx = b.x - a.x
          guides.x = b.x
        }
        if (Math.abs(a.y + dy - b.y) < 6 / cam.k) {
          dy = b.y - a.y
          guides.y = b.y
        }
      }
      align(guides)
    }
    draw(g.batch.map((p) => ({ ...p, x: Math.round(loc(p).x + dx), y: Math.round(loc(p).y + dy) })))
  }
  function end(e: React.PointerEvent) {
    if (gesture.current?.pointer !== e.pointerId) return
    if (preview.length && e.type !== 'pointercancel') put(...preview)
    gesture.current = undefined
    draw([])
    align({})
  }
  function nudge(e: React.KeyboardEvent, p: Piece) {
    if (e.target !== e.currentTarget) return
    const by = (
      { ArrowLeft: [-1, 0], ArrowUp: [0, -1], ArrowRight: [1, 0], ArrowDown: [0, 1] } as Record<
        string,
        number[]
      >
    )[e.key]
    if (by) {
      e.preventDefault()
      put({ ...p, x: loc(p).x + by[0] * 15, y: loc(p).y + by[1] * 15 })
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      choose(p)
    }
  }
  function setMode(name: string) {
    tool(name)
    from('')
    choose()
    mark([])
  }
  const connections = pieces.filter((p) => p.group === space && p.kind === 'link')
  const panel = (
    <div className="studio-row floor-controls">
      <button
        title="Select or pan"
        aria-label="Select or pan"
        aria-pressed={mode === 'move'}
        onClick={() => setMode('move')}
      >
        <MousePointer2 size={16} />
      </button>
      <button
        title="New sticky note"
        aria-label="New sticky note"
        onClick={() => edit(piece('note', { group: space, color, ...world({ x: 50, y: 45 }) }))}
      >
        <StickyNote size={16} />
        Note
      </button>
      <button
        title="Draw"
        aria-label="Draw"
        aria-pressed={mode === 'ink'}
        onClick={() => setMode(mode === 'ink' ? 'move' : 'ink')}
      >
        <PenLine size={16} />
      </button>
      <button
        title="Draw arrow"
        aria-label="Draw arrow"
        aria-pressed={mode === 'arrow'}
        onClick={() => setMode(mode === 'arrow' ? 'move' : 'arrow')}
      >
        <MoveUpRight size={16} />
      </button>
      <input type="color" aria-label="Ink colour" value={color} onChange={(e) => paint(e.target.value)} />
      <button aria-pressed={mode === 'link'} onClick={() => setMode(mode === 'link' ? 'move' : 'link')}>
        {mode === 'link' ? (link ? 'Pick destination' : 'Pick start') : 'Connect'}
      </button>
      {kind !== 'stage' && tiles.length > 1 && (
        <button
          title="Arrange cards in order"
          onClick={() => {
            const arranged = all.map((p, i) => ({ ...p, x: tiles[i].x, y: tiles[i].y, width: 238, angle: 0 }))
            put(...arranged)
            view({ x: 26, y: 28, k: initialScale })
          }}
        >
          Arrange
        </button>
      )}
      <button
        aria-pressed={snap}
        title="Snap to neighbouring cards"
        aria-label="Snap to neighbouring cards"
        onClick={() => magnet(!snap)}
      >
        <Magnet size={15} />
      </button>
      <History />
      <button aria-label="Full canvas" title="Full canvas" onClick={() => expand(!full)}>
        {full ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
    </div>
  )
  return (
    <section className={'studio-ui infinity ' + (full ? 'expanded' : '')}>
      {panel}
      {tools}
      <div className="floor-frame">
        <div
          className={'floor ' + mode}
          ref={area}
          style={{
            backgroundPosition: cam.x + 'px ' + cam.y + 'px',
            backgroundSize: 24 * cam.k + 'px ' + 24 * cam.k + 'px',
          }}
          onPointerDown={(e) => begin(e)}
          onPointerMove={motion}
          onPointerUp={end}
          onPointerCancel={end}
          onDoubleClick={(e) => {
            if (e.target === e.currentTarget) create?.()
          }}
          onWheel={(e) => {
            if (e.ctrlKey || e.metaKey || full) scale(cam.k * Math.exp(-e.deltaY * 0.002), point(e))
          }}
        >
          <div
            className="plane"
            style={{ transform: 'translate(' + cam.x + 'px,' + cam.y + 'px) scale(' + cam.k + ')' }}
          >
            <svg
              width="1"
              height="1"
              style={{ position: 'absolute', overflow: 'visible', pointerEvents: 'none' }}
            >
              <defs>
                <marker id="tip" markerWidth="7" markerHeight="7" refX="6" refY="3" orient="auto">
                  <path d="M0 0 L6 3 L0 6Z" fill="context-stroke" />
                </marker>
              </defs>
              {connections.map((p) => {
                const a = current.find((o) => o.subject === p.subject),
                  b = current.find((o) => o.subject === p.target)
                if (!a || !b) return null
                const start = loc(a),
                  finish = loc(b),
                  wa = a.width || 230,
                  wb = b.width || 230
                const left = finish.x < start.x
                const x = start.x + (left ? 0 : wa),
                  y = start.y + 66,
                  u = finish.x + (left ? wb : 0),
                  v = finish.y + 66
                return (
                  <path
                    key={p.id}
                    stroke={p.color}
                    strokeWidth={3}
                    markerEnd="url(#tip)"
                    fill="none"
                    d={
                      'M' +
                      x +
                      ' ' +
                      y +
                      ' C' +
                      (x + u) / 2 +
                      ' ' +
                      y +
                      ' ' +
                      (x + u) / 2 +
                      ' ' +
                      v +
                      ' ' +
                      u +
                      ' ' +
                      v
                    }
                  />
                )
              })}
              {guides.x !== undefined && (
                <line x1={guides.x} x2={guides.x} y1={-50000} y2={50000} stroke="#ec98e5" />
              )}
              {guides.y !== undefined && (
                <line y1={guides.y} y2={guides.y} x1={-50000} x2={50000} stroke="#ec98e5" />
              )}
            </svg>
            {[...current, ...(line ? [line] : [])].map((p) => {
              const tile = tiles.find((t) => t.key === p.subject)
              const ink = p.kind === 'arrow' || p.kind === 'ink'
              return (
                <div
                  key={p.id}
                  className={
                    'plane-item ' +
                    p.kind +
                    (active === p.id || multi.includes(p.id) || (!!link && link === p.subject)
                      ? ' picked'
                      : '')
                  }
                  style={{
                    left: p.x,
                    top: p.y,
                    width: ink ? 1 : p.width || 220,
                    zIndex: movement.has(p.id) ? 10001 : p.z,
                    transform: 'rotate(' + (p.angle || 0) + 'deg)',
                    borderColor: p.color,
                  }}
                  tabIndex={0}
                  role="group"
                  aria-label={tile?.label || p.text || p.kind}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    choose(p)
                  }}
                  onKeyDown={(e) => nudge(e, p)}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    begin(e, p)
                  }}
                  onDragOver={
                    tile?.drop
                      ? (e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          e.currentTarget.classList.add('receiving')
                        }
                      : undefined
                  }
                  onDragLeave={(e) => e.currentTarget.classList.remove('receiving')}
                  onDrop={
                    tile?.drop
                      ? (e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          e.currentTarget.classList.remove('receiving')
                          tile.drop!(e)
                        }
                      : undefined
                  }
                  onDoubleClick={() => (tile ? tile.open() : p.kind === 'note' && edit(p))}
                >
                  {ink ? (
                    <svg width="1" height="1" style={{ overflow: 'visible', pointerEvents: 'none' }}>
                      <polyline
                        points={p.points?.map((a) => a.join(',')).join(' ')}
                        strokeWidth={3}
                        fill="none"
                        stroke={p.color}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        markerEnd={p.kind === 'arrow' ? 'url(#tip)' : undefined}
                        style={{ pointerEvents: 'stroke' }}
                      />
                    </svg>
                  ) : tile ? (
                    tile.body
                  ) : (
                    <div className="pin" style={{ background: p.color }}>
                      {p.text}
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          {!objects.length && children}
        </div>
        <div className="zoom-controls studio-row">
          <button aria-label="Zoom out" onClick={() => scale(cam.k * 0.83)}>
            <Minus size={14} />
          </button>
          <button onClick={() => scale(1)}>{Math.round(cam.k * 100)}%</button>
          <button aria-label="Zoom in" onClick={() => scale(cam.k * 1.2)}>
            <Plus size={14} />
          </button>
          <button aria-label="Fit canvas" title="Fit canvas" onClick={fit}>
            <Scan size={16} />
          </button>
        </div>
        {note ? (
          <form
            className="context-bar"
            onSubmit={(e) => {
              e.preventDefault()
              if (note.text?.trim()) {
                put(note)
                edit(undefined)
              }
            }}
          >
            <textarea
              required
              placeholder="Write on this note…"
              maxLength={1500}
              autoFocus
              value={note.text || ''}
              onChange={(e) => edit({ ...note, text: e.target.value })}
            />
            <div className="studio-row">
              {swatches.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={'Use ' + c}
                  style={{ background: c }}
                  onClick={() => edit({ ...note, color: c })}
                >
                  {note.color === c ? '●' : ''}
                </button>
              ))}
              <button type="button" onClick={() => edit(undefined)}>
                Cancel
              </button>
              <button>Pin note</button>
            </div>
          </form>
        ) : (
          focused && (
            <div className="context-bar studio-row">
              {focusTile && (
                <button onClick={focusTile.open}>
                  {kind === 'scene' ? 'Edit scene' : kind === 'stage' ? 'Edit position' : 'Details'}
                </button>
              )}
              {focused.kind === 'note' && <button onClick={() => edit(focused)}>Edit note</button>}
              {focused.kind === 'photo' && (
                <>
                  <label>
                    Width
                    <input
                      type="range"
                      min="90"
                      max="740"
                      value={focused.width || 238}
                      onChange={(e) => resize({ ...focused, width: +e.target.value })}
                      onBlur={() => {
                        if (resizing) put(resizing)
                        resize(undefined)
                      }}
                      onPointerUp={() => {
                        if (resizing) put(resizing)
                        resize(undefined)
                      }}
                    />
                  </label>
                  <input
                    placeholder="Group name"
                    maxLength={80}
                    value={group}
                    onChange={(e) => setGroup(e.target.value)}
                  />
                  <button
                    onClick={() =>
                      put(
                        ...current
                          .filter((o) => o.kind === 'photo' && (o.id === focused.id || multi.includes(o.id)))
                          .map((o) => ({ ...o, title: group })),
                      )
                    }
                  >
                    Set group
                  </button>
                </>
              )}
              {['photo', 'note', 'stage'].includes(focused.kind) && (
                <>
                  <button
                    title="Rotate"
                    onClick={() => put({ ...focused, angle: ((focused.angle || 0) + 15) % 360 })}
                  >
                    <Undo2 size={14} />
                    Rotate
                  </button>
                  <button
                    onClick={() => put({ ...focused, z: Math.max(...current.map((o) => o.z || 0)) + 1 })}
                  >
                    Front
                  </button>
                </>
              )}
              {connections.some((p) => p.subject === focused.subject || p.target === focused.subject) && (
                <button
                  onClick={() =>
                    remove(
                      ...connections
                        .filter((p) => p.subject === focused.subject || p.target === focused.subject)
                        .map((p) => p.id),
                    )
                  }
                >
                  Disconnect
                </button>
              )}
              {(!focusTile || kind === 'stage') && (
                <button
                  aria-label="Remove annotation"
                  onClick={() => {
                    change(
                      pieces.filter(
                        (p) =>
                          p.id !== active &&
                          !(
                            kind === 'stage' &&
                            p.kind === 'link' &&
                            (p.subject === focused.subject || p.target === focused.subject)
                          ),
                      ),
                    )
                    choose()
                  }}
                >
                  <Trash2 size={14} />
                </button>
              )}
              <button aria-label="Deselect" onClick={() => choose()}>
                ×
              </button>
            </div>
          )
        )}
      </div>
    </section>
  )
}
