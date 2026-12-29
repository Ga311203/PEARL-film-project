import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Redo2, Undo2, X } from 'lucide-react'
import { api, request, type Memory } from './api'

// Older releases placed ideas in a fixed grid shared with the idea map.
// Carry custom coordinates into the independent cast and scene views.
export function priorPosition({ x, y }: { x: number; y: number }) {
  const automatic = x >= 80 && x <= 830 && (x - 80) % 250 === 0 && y >= 70 && (y - 70) % 170 === 0
  return automatic ? undefined : { x, y }
}
export type Piece = {
  id: string
  kind:
    | 'scene'
    | 'cast'
    | 'note'
    | 'ink'
    | 'link'
    | 'photo'
    | 'bond'
    | 'track'
    | 'continuity'
    | 'comment'
    | 'folder'
    | 'stage'
    | 'lane'
    | 'badge'
    | 'arrow'
    | 'thread'
  subject?: string
  target?: string
  refs?: string[]
  title?: string
  text?: string
  group?: string
  color?: string
  x?: number
  y?: number
  angle?: number
  width?: number
  z?: number
  value?: number
  hidden?: boolean
  points?: number[][]
}
type Data = { pieces: Piece[]; version: number }
export const piece = (kind: Piece['kind'], data: Partial<Piece> = {}): Piece => ({
  id: crypto.randomUUID(),
  kind,
  ...data,
})
export type Selection = { title: string; text?: string; image?: string }
export const ask = (question: string, items: Selection[] = []) =>
  window.dispatchEvent(new CustomEvent('pearl-question', { detail: { question, items } }))
export function drag(e: React.DragEvent, item: Selection) {
  e.dataTransfer.setData('application/pearl', JSON.stringify(item))
  e.dataTransfer.effectAllowed = 'copyMove'
}
export function flash(message: string) {
  window.dispatchEvent(new CustomEvent('pearl-notice', { detail: message }))
}
export function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className="veil studio-ui"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Close panel" onClick={close}>
          <X size={17} />
        </button>
      </header>
      {children}
    </dialog>
  )
}

function useData(project: string, token: string, refresh: () => Promise<void>) {
  const path = '/projects/' + project + '/workspace'
  const [pieces, render] = useState<Piece[]>([]),
    [status, set] = useState('Loading'),
    [error, fail] = useState('')
  const state = useRef({
    version: 0,
    current: [] as Piece[],
    past: [] as Piece[][],
    future: [] as Piece[][],
    busy: false,
    ready: false,
  })
  const s = state.current
  const [attempt, retry] = useState(0)
  useEffect(() => {
    if (!project) return
    let alive = true
    request<Data>(path, {}, token)
      .then((data) => {
        if (!alive) return
        Object.assign(s, { version: data.version, current: data.pieces, ready: true, past: [], future: [] })
        render(data.pieces)
        set('Saved')
        fail('')
      })
      .catch((e) => {
        if (alive) fail(String(e))
      })
    const leave = (e: BeforeUnloadEvent) => {
      if (s.busy || (!s.ready && s.current.length)) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', leave)
    return () => {
      alive = false
      window.removeEventListener('beforeunload', leave)
    }
  }, [path, token, attempt, project, s])
  async function flush() {
    if (s.busy) return
    s.busy = true
    set('Saving…')
    try {
      // Serialize writes. Edits made while a save is in flight go in the next request.
      for (;;) {
        const batch = s.current
        const saved = await request<{ version: number }>(
          path,
          { method: 'PUT', body: JSON.stringify({ pieces: batch, version: s.version }) },
          token,
        )
        s.version = saved.version
        if (s.current === batch) break
      }
      set('Saved')
      fail('')
    } catch (e) {
      s.ready = false
      set('Unsaved')
      fail(String(e))
    } finally {
      s.busy = false
    }
  }
  function change(next: Piece[], history = true) {
    if (!s.ready) {
      flash('Wait for the canvas to load or check its save status.')
      return
    }
    if (history) {
      s.past = [...s.past.slice(-49), s.current]
      s.future = []
    }
    s.current = next
    render(next)
    void flush()
  }
  function put(...items: Piece[]) {
    const updates = new Map(items.map((p) => [p.id, p]))
    change([...s.current.filter((p) => !updates.has(p.id)), ...updates.values()])
  }
  function remove(...ids: string[]) {
    change(s.current.filter((p) => !ids.includes(p.id)))
  }
  function undo() {
    if (!s.ready || !s.past.length) return
    s.future.push(s.current)
    change(s.past.pop()!, false)
  }
  function redo() {
    if (!s.ready || !s.future.length) return
    s.past.push(s.current)
    change(s.future.pop()!, false)
  }
  return {
    project,
    token,
    refresh,
    pieces,
    put,
    remove,
    change,
    undo,
    redo,
    canUndo: !!s.past.length,
    canRedo: !!s.future.length,
    status,
    error,
    retry: () => {
      if (status === 'Unsaved') {
        s.ready = true
        void flush()
      } else retry((a) => a + 1)
    },
    reload: () => retry((a) => a + 1),
  }
}
const Context = createContext<ReturnType<typeof useData> | null>(null)
export const useStudio = () => useContext(Context)!
export function Studio({
  project,
  token,
  refresh,
  children,
}: {
  project: string
  token: string
  refresh: () => Promise<void>
  children: ReactNode
}) {
  const data = useData(project, token, refresh)
  const [toast, popup] = useState('')
  useEffect(() => {
    let timer = 0
    function notify(e: Event) {
      popup((e as CustomEvent).detail)
      clearTimeout(timer)
      timer = window.setTimeout(() => popup(''), 4000)
    }
    window.addEventListener('pearl-notice', notify)
    return () => {
      window.removeEventListener('pearl-notice', notify)
      clearTimeout(timer)
    }
  }, [])
  return (
    <Context.Provider value={data}>
      {children}
      {toast && (
        <button className="studio-toast" role="status" onClick={() => popup('')}>
          {toast}
        </button>
      )}
      {data.error && (
        <div className="studio-toast studio-ui" role="alert">
          {data.error}
          <button onClick={data.retry}>Retry</button>
          <button
            onClick={() => {
              if (confirm('Discard unsaved layout changes and reload the saved canvas?')) data.reload()
            }}
          >
            Reload board
          </button>
        </div>
      )}
    </Context.Provider>
  )
}
export function History() {
  const s = useStudio()
  return (
    <div className="studio-row history">
      <button
        disabled={!s.canUndo}
        title="Undo layout change"
        aria-label="Undo layout change"
        onClick={s.undo}
      >
        <Undo2 size={15} />
      </button>
      <button
        disabled={!s.canRedo}
        title="Redo layout change"
        aria-label="Redo layout change"
        onClick={s.redo}
      >
        <Redo2 size={15} />
      </button>
      <small role="status">{s.status}</small>
    </div>
  )
}
export function Photo({ id, alt = '' }: { id?: string; alt?: string }) {
  const { token, project } = useStudio()
  const [src, set] = useState('')
  useEffect(() => {
    set('')
    if (!id) return
    let active = true,
      url = ''
    api
      .visualReferenceImage(token, project, id)
      .then((u) => {
        url = u
        if (active) set(u)
        else URL.revokeObjectURL(u)
      })
      .catch(() => {})
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [id, token, project])
  return src ? <img draggable={false} src={src} alt={alt} /> : null
}
export function Bin({ close }: { close: () => void }) {
  const { project, token, refresh } = useStudio()
  const [list, set] = useState<{ id: string; category: string; title: string }[]>([]),
    [error, fail] = useState('')
  const root = '/projects/' + project + '/bin'
  const reload = () =>
    request<typeof list>(root, {}, token)
      .then(set)
      .catch((e) => fail(String(e)))
  useEffect(() => {
    void reload()
  }, [root, token])
  async function act(id: string, purge = false) {
    if (purge && !confirm('Permanently delete this item? This cannot be undone.')) return
    fail('')
    try {
      await request(root + '/' + id + (purge ? '' : '/restore'), { method: purge ? 'DELETE' : 'POST' }, token)
      await reload()
      await refresh()
    } catch (e) {
      fail(String(e))
    }
  }
  return (
    <Sheet title="Recently removed" close={close}>
      <p>
        Ideas and scenes stay here until you delete them or their project. The bin is excluded from backups.
      </p>
      {error && <p role="alert">{error}</p>}
      {list.map((i) => (
        <div className="studio-row inset" key={i.id}>
          <b>{i.title}</b>
          <small>{i.category}</small>
          <button onClick={() => act(i.id)}>Restore</button>
          <button onClick={() => act(i.id, true)}>Delete forever</button>
        </div>
      ))}
      {!list.length && !error && <p>No removed ideas or scenes.</p>}
    </Sheet>
  )
}
export function Folders({ memory: m }: { memory: Memory }) {
  const { pieces, put, remove } = useStudio()
  const [marked, choose] = useState<string[]>([]),
    [title, name] = useState('')
  const folders = pieces.filter((p) => p.kind === 'folder')
  function append(f: Piece, ids = marked) {
    put({ ...f, refs: Array.from(new Set([...(f.refs || []), ...ids])) })
    choose([])
  }
  return (
    <div className="folder-grid">
      <div className="library-list">
        {m.ideas.map((i) => (
          <label
            key={i.id}
            draggable
            onDragStart={(e) => {
              drag(e, i)
              e.dataTransfer.setData('text/ideas', marked.includes(i.id) ? marked.join(',') : i.id)
            }}
          >
            <input
              type="checkbox"
              checked={marked.includes(i.id)}
              onChange={(e) =>
                choose(e.target.checked ? [...marked, i.id] : marked.filter((id) => id !== i.id))
              }
            />
            {i.title}
            <small>{i.category}</small>
          </label>
        ))}
      </div>
      <div>
        <form
          className="studio-row"
          onSubmit={(e) => {
            e.preventDefault()
            if (title.trim()) {
              append(piece('folder', { title: title.trim() }))
              name('')
            }
          }}
        >
          <input
            required
            value={title}
            maxLength={100}
            onChange={(e) => name(e.target.value)}
            placeholder="New idea folder"
          />
          <button>Create</button>
        </form>
        {folders.map((f) => (
          <div
            key={f.id}
            className="inset"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              const ids = e.dataTransfer
                .getData('text/ideas')
                .split(',')
                .filter((id) => m.ideas.some((i) => i.id === id))
              if (ids.length) append(f, ids)
            }}
          >
            <b>{f.title}</b>{' '}
            <button disabled={!marked.length} onClick={() => append(f)}>
              Add selected
            </button>{' '}
            <button onClick={() => remove(f.id)}>Remove folder</button>
            {m.ideas
              .filter((i) => f.refs?.includes(i.id))
              .map((i) => (
                <p key={i.id}>
                  {i.title}{' '}
                  <button
                    aria-label={'Remove ' + i.title}
                    onClick={() => put({ ...f, refs: f.refs?.filter((id) => id !== i.id) })}
                  >
                    ×
                  </button>
                </p>
              ))}
          </div>
        ))}
      </div>
    </div>
  )
}
