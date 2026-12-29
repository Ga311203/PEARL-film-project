import { useEffect, useRef, useState } from 'react'
import { Camera, Lamp, User, ArrowLeft, ArrowRight, Printer } from 'lucide-react'
import { api, type Memory, type VisualReference, type SceneCard } from './api'
import { Canvas } from './Canvas'
import { Photo, Sheet, flash, piece, useStudio, History, Folders } from './Workspace'

// Key out a flat backdrop. Flood from the chosen pixel, preserving enclosed colours.
export function Cutout({ image, reload }: { image: VisualReference; reload: () => Promise<void> }) {
  const { token, project } = useStudio()
  const [open, show] = useState(false),
    [threshold, adjust] = useState(44),
    [seed, pick] = useState(0),
    [busy, wait] = useState(false)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [original, load] = useState<ImageData>()
  const [error, fail] = useState('')
  useEffect(() => {
    if (!open) return
    let alive = true
    api
      .visualReferenceImage(token, project, image.id)
      .then(async (url) => {
        try {
          const img = new Image()
          img.src = url
          await img.decode()
          if (!alive || !canvas.current) return
          const c = canvas.current,
            k = Math.min(1, 1600 / Math.max(img.height, img.width))
          c.width = Math.max(1, Math.round(img.width * k))
          c.height = Math.max(1, Math.round(img.height * k))
          const ctx = c.getContext('2d')!
          ctx.drawImage(img, 0, 0, c.width, c.height)
          load(ctx.getImageData(0, 0, c.width, c.height))
        } finally {
          URL.revokeObjectURL(url)
        }
      })
      .catch((e) => fail(String(e)))
    return () => {
      alive = false
    }
  }, [open, image.id, token, project])
  useEffect(() => {
    if (!original || !canvas.current) return
    const { width: w, height: h, data } = original
    const next = new ImageData(new Uint8ClampedArray(data), w, h)
    const stack = new Int32Array(w * h),
      used = new Uint8Array(w * h)
    let count = 0
    function add(i: number) {
      if (!used[i]) {
        used[i] = 1
        stack[count++] = i
      }
    }
    add(seed)
    while (count) {
      const i = stack[--count],
        at = 4 * i
      const diff =
        (data[at] - data[seed * 4]) ** 2 +
        (data[at + 1] - data[seed * 4 + 1]) ** 2 +
        (data[at + 2] - data[seed * 4 + 2]) ** 2
      if (diff > threshold ** 2) continue
      next.data[at + 3] = 0
      if (i % w) add(i - 1)
      if (i % w < w - 1) add(i + 1)
      if (i >= w) add(i - w)
      if (i < w * (h - 1)) add(i + w)
    }
    canvas.current.getContext('2d')!.putImageData(next, 0, 0)
  }, [original, seed, threshold])
  function save() {
    wait(true)
    canvas.current!.toBlob(async (blob) => {
      try {
        if (!blob) throw Error('Image export failed.')
        await api.uploadVisualReference(
          token,
          project,
          new File([blob], 'cutout.png', { type: 'image/png' }),
          {
            title: image.title.slice(0, 145) + ' · cutout',
            category: image.category,
            creator: image.creator,
            attribution: image.attribution,
            source_url: image.source_url,
            ...(image.collection_id ? { collection_id: image.collection_id } : {}),
          },
        )
        await reload()
        show(false)
        flash('Saved a separate transparent PNG')
      } catch (e) {
        fail(String(e))
      } finally {
        wait(false)
      }
    })
  }
  return (
    <div className="studio-ui">
      <button type="button" onClick={() => show(!open)}>
        Remove flat background
      </button>
      {open && (
        <>
          <p>Click a solid backdrop and adjust tolerance. Save a separate PNG up to 1600 px.</p>
          <canvas
            ref={canvas}
            className="cutout"
            onClick={(e) => {
              const c = e.currentTarget,
                b = c.getBoundingClientRect()
              pick(
                Math.floor(((e.clientY - b.top) * c.height) / b.height) * c.width +
                  Math.floor(((e.clientX - b.left) * c.width) / b.width),
              )
            }}
          />
          <input
            type="range"
            min="1"
            max="240"
            aria-label="Tolerance"
            value={threshold}
            onChange={(e) => adjust(+e.target.value)}
          />
          <button type="button" disabled={!original || busy} onClick={save}>
            Save cutout
          </button>
          {error}
        </>
      )}
    </div>
  )
}

export function FilmLab({ memory: m }: { memory: Memory }) {
  const { token, project, pieces, put } = useStudio()
  const [scenes, load] = useState<SceneCard[]>([]),
    [images, collect] = useState<VisualReference[]>([])
  const [scene, choose] = useState(''),
    [mode, tab] = useState('Blocking'),
    [slide, turn] = useState(0)
  const [present, show] = useState(false)
  const [draft, select] = useState(''),
    [notes, write] = useState('')
  const cast = m.ideas.filter((i) => i.category === 'character')
  const current = scenes.find((s) => s.id === scene) || scenes[0]
  const scope = current?.id || 'general'
  useEffect(() => {
    api
      .scenes(token, project)
      .then(load)
      .catch((e) => flash(String(e)))
    api
      .visualReferences(token, project)
      .then((rows) => collect(rows.filter((r) => r.has_image)))
      .catch((e) => flash(String(e)))
  }, [token, project])
  const set = pieces.filter((p) => p.kind === 'stage' && p.target === scope)
  const doc = m.documents.find((d) => d.id === draft)
  const shots = [
    {
      title: m.project.name,
      tag: m.project.genre || 'A film in development',
      body: m.project.description,
      photo: images[0]?.id,
    },
    ...cast.map((p) => ({
      title: p.title,
      tag: 'Character',
      body: p.description,
      photo: images.find((r) => r.linked_ideas.some((i) => i.id === p.id))?.id,
    })),
    ...scenes.map((s) => ({
      title: s.title,
      tag: [s.act, s.location].filter(Boolean).join(' · '),
      body: s.description,
      photo: images.find((r) => r.linked_ideas.some((i) => i.id === s.id))?.id,
    })),
    ...images.map((r) => ({
      title: r.title,
      tag: r.category,
      body: [r.description, r.creator, r.attribution].filter(Boolean).join(' · '),
      photo: r.id,
    })),
    ...(doc
      ? [{ title: doc.title, tag: doc.doc_type, body: doc.content.slice(0, 600), photo: undefined }]
      : []),
    ...(notes ? [{ title: 'Director’s statement', tag: m.project.name, body: notes, photo: undefined }] : []),
  ]
  function add(group: string, title: string) {
    const id = crypto.randomUUID()
    put(
      piece('stage', {
        id,
        subject: id,
        title,
        group,
        target: scope,
        x: 30 + (set.length % 5) * 145,
        y: 50 + Math.floor(set.length / 5) * 155,
        width: 100,
      }),
    )
  }
  useEffect(() => {
    if (!present) return
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') show(false)
      if (e.key === 'ArrowRight') turn((i) => Math.min(i + 1, shots.length - 1))
      if (e.key === 'ArrowLeft') turn((i) => Math.max(0, i - 1))
    }
    window.addEventListener('keydown', handle)
    return () => window.removeEventListener('keydown', handle)
  }, [present, shots.length])
  return (
    <div className="studio-ui lab">
      <header className="workspace-heading">
        <div>
          <small>PRODUCTION · {m.project.name}</small>
          <h1>
            Director’s <em>desk.</em>
          </h1>
        </div>
        <History />
      </header>
      <div className="studio-row">
        {['Blocking', 'Pitch deck', 'Idea folders'].map((t) => (
          <button key={t} aria-pressed={mode === t} onClick={() => tab(t)}>
            {t}
          </button>
        ))}
      </div>
      {mode === 'Idea folders' ? (
        <Folders memory={m} />
      ) : mode === 'Blocking' ? (
        <>
          <p>Place actors, lights and cameras. Draw arrows to plan movement. Select a symbol to rotate it.</p>
          <div className="studio-row">
            <select aria-label="Stage scene" value={scope} onChange={(e) => choose(e.target.value)}>
              {!current && <option>General</option>}
              {scenes.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
            </select>
            <button
              onClick={() => add('camera', 'Camera ' + (1 + set.filter((p) => p.group === 'camera').length))}
            >
              ＋ Camera
            </button>
            <button onClick={() => add('light', 'Light')}>＋ Light</button>
            <button onClick={() => add('actor', 'Actor')}>＋ Actor</button>
            {cast.map((c) => (
              <button key={c.id} onClick={() => add('actor', c.title)}>
                ＋ {c.title}
              </button>
            ))}
          </div>
          <Canvas
            kind="stage"
            key={scope}
            scope={scope}
            tiles={set.map((p) => ({
              key: p.id,
              x: p.x || 0,
              y: p.y || 0,
              label: p.title || 'Mark',
              open: () => {
                const title = prompt('Mark name', p.title)
                if (title?.trim()) put({ ...p, title: title.slice(0, 150) })
              },
              body: (
                <div className={'mark ' + p.group}>
                  {p.group === 'light' ? <Lamp /> : p.group === 'camera' ? <Camera /> : <User />}
                  <b>{p.title}</b>
                </div>
              ),
            }))}
          >
            <div className="floor-empty">
              <Camera />
              <h2>Plan the frame</h2>
              <button onClick={() => add('camera', 'Camera 1')}>Place a camera</button>
            </div>
          </Canvas>
        </>
      ) : (
        <>
          <p>
            Built from your project, characters, scenes and uploaded images. Check every slide before
            presenting or printing.
          </p>
          <div className="studio-row">
            <select aria-label="Include writing" onChange={(e) => select(e.target.value)} value={draft}>
              <option value="">Add an excerpt…</option>
              {m.documents.map((d) => (
                <option value={d.id} key={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
            <button
              onClick={() => {
                turn(0)
                show(true)
              }}
            >
              Present · {shots.length} slides
            </button>
            <button onClick={() => window.print()}>
              <Printer size={16} /> Print / PDF
            </button>
          </div>
          <textarea
            placeholder="Optional statement for this presentation"
            value={notes}
            onChange={(e) => write(e.target.value)}
            maxLength={500}
          />
          <div className={present ? 'pitch presenting' : 'pitch'}>
            {shots.map((s, i) => (
              <section
                key={i}
                hidden={present && slide !== i}
                onClick={() => {
                  turn(i)
                  show(true)
                }}
              >
                <Photo id={s.photo} />
                <div>
                  <small>
                    {String(i + 1).padStart(2, '0')} / {s.tag}
                  </small>
                  <h2>{s.title}</h2>
                  <p>{s.body.slice(0, 600)}</p>
                </div>
              </section>
            ))}
            {present && (
              <footer className="studio-row">
                <button disabled={slide === 0} onClick={() => turn(slide - 1)}>
                  <ArrowLeft />
                </button>
                {slide + 1} / {shots.length}
                <button disabled={slide >= shots.length - 1} onClick={() => turn(slide + 1)}>
                  <ArrowRight />
                </button>
                <button onClick={() => show(false)}>Exit</button>
              </footer>
            )}
          </div>
        </>
      )}
    </div>
  )
}

export type Panel = {
  description: string
  image: string
  dialogue: string
  cameraDirection: string
  notes: string
  seconds: number
}
export function Sketch({ save, close }: { save: (image: string) => void; close: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [color, paint] = useState('#38284b'),
    [size, resize] = useState(4)
  const [steps, record] = useState<ImageData[]>([])
  const [redo, store] = useState<ImageData[]>([])
  const ctx = () => canvas.current!.getContext('2d')!
  function shot() {
    return ctx().getImageData(0, 0, 768, 432)
  }
  function clear() {
    ctx().fillStyle = '#f1ebde'
    ctx().fillRect(0, 0, 768, 432)
  }
  useEffect(clear, [])
  function coords(e: React.PointerEvent) {
    const b = canvas.current!.getBoundingClientRect()
    return [((e.clientX - b.left) * 768) / b.width, ((e.clientY - b.top) * 432) / b.height] as const
  }
  return (
    <Sheet title="Sketch a frame" close={close}>
      <div className="studio-row">
        <input aria-label="Pencil" type="color" value={color} onChange={(e) => paint(e.target.value)} />
        <input
          aria-label="Line weight"
          type="range"
          min="1"
          max="36"
          value={size}
          onChange={(e) => resize(+e.target.value)}
        />
        <button
          type="button"
          disabled={!steps.length}
          onClick={() => {
            store([...redo, shot()])
            ctx().putImageData(steps[steps.length - 1], 0, 0)
            record(steps.slice(0, -1))
          }}
        >
          Undo
        </button>
        <button
          type="button"
          disabled={!redo.length}
          onClick={() => {
            record([...steps, shot()])
            ctx().putImageData(redo[redo.length - 1], 0, 0)
            store(redo.slice(0, -1))
          }}
        >
          Redo
        </button>
        <button
          type="button"
          onClick={() => {
            record([...steps.slice(-14), shot()])
            store([])
            clear()
          }}
        >
          Clear
        </button>
      </div>
      <canvas
        ref={canvas}
        width="768"
        height="432"
        style={{ width: '100%', touchAction: 'none', cursor: 'crosshair' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId)
          record([...steps.slice(-14), shot()])
          store([])
          const c = ctx()
          c.strokeStyle = color
          c.lineWidth = size
          c.lineCap = 'round'
          c.beginPath()
          c.moveTo(...coords(e))
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            ctx().lineTo(...coords(e))
            ctx().stroke()
          }
        }}
      />
      <button type="button" onClick={() => save(canvas.current!.toDataURL('image/webp', 0.9))}>
        Use sketch
      </button>
    </Sheet>
  )
}
export function Animatic({ items, close }: { items: Panel[]; close: () => void }) {
  const [index, seek] = useState(0),
    [play, run] = useState(true)
  const panel = items[index]
  useEffect(() => {
    if (!play) return
    const t = setTimeout(
      () => {
        if (index === items.length - 1) run(false)
        else seek(index + 1)
      },
      1000 * (panel.seconds || 3),
    )
    return () => clearTimeout(t)
  }, [play, index, items, panel])
  return (
    <Sheet title={'Animatic · ' + (index + 1) + ' / ' + items.length} close={close}>
      <div className="frame-shot">
        {panel.image ? <img src={panel.image} alt={panel.description} /> : panel.description}
      </div>
      <h3>{panel.dialogue}</h3>
      <p>{panel.cameraDirection}</p>
      <div className="studio-row">
        <button
          type="button"
          onClick={() => {
            if (index === items.length - 1 && !play) seek(0)
            run(!play)
          }}
        >
          {play ? 'Pause' : 'Play'}
        </button>
        <input
          type="range"
          aria-label="Storyboard position"
          min="0"
          max={items.length - 1}
          value={index}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
    </Sheet>
  )
}
