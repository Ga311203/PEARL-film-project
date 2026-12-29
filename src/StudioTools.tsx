import { createPortal } from 'react-dom'
import { Photo, type Selection } from './Workspace'
import { useEffect, useRef, useState } from 'react'
import { AudioLines, Sparkles, X, Mic, Square, Send } from 'lucide-react'
import {
  api,
  type Memory,
  type SceneCard,
  type VisualReference,
  type CharacterProfile,
  type DocumentVersion,
} from './api'

export function usePlace<T extends string>(key: string, initial: T) {
  const [value, set] = useState<T>(() => (localStorage.getItem('pearl:' + key) as T) || initial)
  useEffect(() => {
    localStorage.setItem('pearl:' + key, value)
  }, [value, key])
  return [value, set] as const
}
export function AudioNote({ token, id }: { token: string; id: string }) {
  const [src, set] = useState('')
  const [error, fail] = useState(false)
  useEffect(() => {
    let active = true,
      url = ''
    api
      .recordingAudio(token, id)
      .then((u) => {
        url = u
        if (active) set(u)
        else URL.revokeObjectURL(u)
      })
      .catch(() => fail(true))
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [id, token])
  return error ? <small>Audio unavailable</small> : src ? <audio controls src={src} /> : null
}
type Props = { memory: Memory; token: string; refresh: () => Promise<void>; view: string }
export function Tools({ memory: m, token, refresh, view }: Props) {
  const [mode, open] = useState(''),
    [input, write] = useState(''),
    [answer, respond] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const [clip, setClip] = useState<Blob>(),
    [recording, record] = useState(false),
    [src, url] = useState('')
  const [items, attach] = useState<Selection[]>([]),
    [speaking, speak] = useState(false),
    [voiceText, transcript] = useState('')
  const [over, highlight] = useState(false)
  const moving = useRef<{ dx: number; dy: number; x: number; y: number }>()
  const moved = useRef(false)
  const [dock, position] = useState<{ x: number; y: number }>()
  function place(x: number, y: number) {
    position({ x: Math.min(innerWidth - 66, Math.max(8, x)), y: Math.min(innerHeight - 66, Math.max(8, y)) })
  }
  useEffect(() => {
    const reset = () => position(undefined)
    window.addEventListener('resize', reset)
    return () => window.removeEventListener('resize', reset)
  }, [])
  const [passage, selectText] = useState('')
  const [elapsed, tick] = useState(0)
  useEffect(() => {
    if (!recording) {
      tick(0)
      return
    }
    const timer = window.setInterval(() => tick((v) => v + 1), 1000)
    return () => window.clearInterval(timer)
  }, [recording])
  const dialog = useRef<HTMLDialogElement>(null),
    rec = useRef<MediaRecorder | null>(null),
    alive = useRef(true)
  const request = useRef(0),
    drafts = useRef<Record<string, string>>({})
  const id = m.project.id
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
      rec.current?.stream.getTracks().forEach((t) => t.stop())
    }
  }, [])
  useEffect(() => {
    if (!clip) {
      url('')
      return
    }
    const u = URL.createObjectURL(clip)
    url(u)
    return () => URL.revokeObjectURL(u)
  }, [clip])
  useEffect(() => {
    if (mode) dialog.current?.showModal()
    else dialog.current?.close()
  }, [mode])
  async function start() {
    wait(true)
    fail('')
    const attempt = ++request.current
    let stream: MediaStream | undefined
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (!alive.current || request.current !== attempt) {
        stream.getTracks().forEach((t) => t.stop())
        return
      }
      const r = new MediaRecorder(stream),
        chunks: Blob[] = []
      rec.current = r
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      r.onstop = () => {
        r.stream.getTracks().forEach((t) => t.stop())
        record(false)
        if (chunks.length) setClip(new Blob(chunks, { type: r.mimeType }))
        else fail('No sound captured. Try again.')
      }
      r.start()
      record(true)
    } catch {
      stream?.getTracks().forEach((t) => t.stop())
      if (request.current === attempt) fail('Check microphone access or upload audio from Home.')
    } finally {
      if (request.current === attempt) wait(false)
    }
  }
  async function submit() {
    wait(true)
    fail('')
    try {
      if (mode === 'voice' && clip) {
        const result = await api.uploadRecording(
          token,
          id,
          clip,
          'Note-' +
            Date.now() +
            '.' +
            (clip.type.includes('mp4') ? 'm4a' : clip.type.includes('ogg') ? 'ogg' : 'webm'),
        )
        setClip(undefined)
        transcript(result.transcript)
        respond(result.notice || 'Recording saved to Voice archive.')
      } else if (mode === 'note') {
        const [title, ...lines] = input.trim().split('\n')
        await api.createIdea(token, id, {
          title: title.slice(0, 200),
          description: [title.slice(200), ...lines].join('\n').trim(),
          category: 'thought',
          origin: 'user',
          source_recording_id: null,
        })
        write('')
        respond('Idea saved to your creative universe.')
      } else if (mode === 'ask') {
        const selected = [passage, ...items.map((i) => i.title + ' ' + (i.text || ''))]
          .filter(Boolean)
          .join('\n')
          .slice(0, 5000)
        const result = await api.chat(
          token,
          id,
          'Workspace: ' + view + '\n' + input.trim() + (selected ? '\nSelected material:\n' + selected : ''),
          items.flatMap((i) => (i.image ? [i.image] : [])),
        )
        respond(result.message.content)
        write('')
      }
      await refresh().catch(() => fail('Saved. Reload to refresh the project.'))
    } catch (e) {
      fail(String(e))
    } finally {
      wait(false)
    }
  }
  function show(next: string) {
    const area = document.querySelector<HTMLTextAreaElement>('.fountain-editor')
    selectText(area?.value.slice(area.selectionStart, area.selectionEnd).slice(0, 5000) || '')
    open(next)
    attach([])
    fail('')
    respond('')
    write(drafts.current[next] || '')
  }
  useEffect(() => {
    function receive(e: Event) {
      const { question, items } = (e as CustomEvent<{ question: string; items: Selection[] }>).detail
      show('ask')
      write(question)
      attach(items.map((i) => ({ title: i.title, text: i.text, image: i.image })))
    }
    window.addEventListener('pearl-question', receive)
    return () => window.removeEventListener('pearl-question', receive)
  }, [])
  useEffect(
    () => () => {
      if (speaking) window.speechSynthesis?.cancel()
    },
    [speaking],
  )
  function listen() {
    if (speaking) {
      speak(false)
      return
    }
    const engine = window.speechSynthesis
    const voice =
      engine?.getVoices().find((v) => v.localService && v.lang.startsWith('en')) ||
      engine?.getVoices().find((v) => v.localService)
    if (!voice) {
      fail('No local speech voice available on this device.')
      return
    }
    const speech = new SpeechSynthesisUtterance(answer)
    speech.voice = voice
    speech.onend = speech.onerror = () => speak(false)
    speak(true)
    engine.speak(speech)
  }
  const askingPermission = mode === 'voice' && busy && !clip
  const locked = (busy && !askingPermission) || recording
  function close() {
    if (askingPermission) {
      request.current++
      wait(false)
    }
    speak(false)
    drafts.current[mode] = input
    open('')
  }
  return (
    <div className="studio-tools">
      <button
        aria-label="Quick voice note"
        title="Quick voice note"
        onClick={() => {
          show('voice')
          if (!clip) void start()
        }}
      >
        <AudioLines size={17} />
      </button>
      <button aria-label="Quick idea" onClick={() => show('note')}>
        ＋<span> Idea</span>
      </button>
      <button aria-label="Ask PEARL" onClick={() => show('ask')}>
        <Sparkles size={15} />
        <span>Ask PEARL</span>
      </button>
      {createPortal(
        <button
          className={'orb ' + (over ? 'awake' : '')}
          aria-label="Open floating assistant"
          title="Ask PEARL · Drag to move or drop a reference here"
          style={dock ? { left: dock.x, top: dock.y, right: 'auto', bottom: 'auto' } : undefined}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            const { left, top } = e.currentTarget.getBoundingClientRect()
            moved.current = false
            moving.current = { dx: e.clientX - left, dy: e.clientY - top, x: e.clientX, y: e.clientY }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const m = moving.current
            if (!m || Math.hypot(m.x - e.clientX, m.y - e.clientY) < 6) return
            moved.current = true
            place(e.clientX - m.dx, e.clientY - m.dy)
          }}
          onLostPointerCapture={() => (moving.current = undefined)}
          onKeyDown={(e) => {
            if (e.key === 'Home') position(undefined)
            if (!e.key.startsWith('Arrow')) return
            e.preventDefault()
            const { left, top } = e.currentTarget.getBoundingClientRect()
            place(
              left + (e.key === 'ArrowLeft' ? -32 : e.key === 'ArrowRight' ? 32 : 0),
              top + (e.key === 'ArrowUp' ? -32 : e.key === 'ArrowDown' ? 32 : 0),
            )
          }}
          onClick={(e) => {
            if (!moved.current || e.detail === 0) show('ask')
          }}
          onDragOver={(e) => {
            if (e.dataTransfer.types.includes('application/pearl')) {
              e.preventDefault()
              highlight(true)
            }
          }}
          onDragLeave={() => highlight(false)}
          onDrop={(e) => {
            e.preventDefault()
            highlight(false)
            try {
              const i = JSON.parse(e.dataTransfer.getData('application/pearl'))
              if (typeof i.title !== 'string') return
              show('ask')
              attach([
                {
                  title: i.title,
                  text: typeof i.text === 'string' ? i.text : '',
                  image: typeof i.image === 'string' ? i.image : undefined,
                },
              ])
              write(
                i.image
                  ? 'Analyse the lighting and composition of this reference.'
                  : 'Explore the role of ' + i.title + ' in the story.',
              )
            } catch {
              fail('Choose a project resource.')
            }
          }}
        >
          <span />
        </button>,
        document.body,
      )}
      <dialog
        ref={dialog}
        className="pearl-drawer"
        aria-label="Project tools"
        onCancel={(e) => {
          if (locked) e.preventDefault()
          else close()
        }}
      >
        <header>
          <small>{m.project.name}</small>
          <button aria-label="Close tools" disabled={locked} onClick={close}>
            <X size={18} />
          </button>
        </header>
        <div
          className={
            'assistant-gem ' + (speaking ? 'speaking' : recording ? 'listening' : busy ? 'thinking' : '')
          }
        >
          <span />
        </div>
        <h2>{mode === 'voice' ? 'Voice note' : mode === 'ask' ? 'Ask PEARL' : 'Capture an idea'}</h2>
        {mode === 'voice' ? (
          <>
            {voiceText && (
              <button
                onClick={() => {
                  show('ask')
                  write(voiceText.slice(0, 6500))
                }}
              >
                Use transcript as a question
              </button>
            )}
            {src && <audio controls src={src} />}
            {recording ? (
              <button className="button primary" onClick={() => rec.current?.stop()}>
                <Square size={14} /> Stop and review{' '}
                <span aria-hidden="true">
                  {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
                </span>
              </button>
            ) : clip ? (
              <div className="asset-actions">
                <button className="button primary" disabled={busy} onClick={submit}>
                  Save recording
                </button>
                <button className="button outline" disabled={busy} onClick={() => setClip(undefined)}>
                  Discard
                </button>
              </div>
            ) : (
              <button className="button primary" disabled={busy} onClick={start}>
                <Mic size={16} /> Record
              </button>
            )}
            <p>Saving uploads audio to this film and starts transcription when configured.</p>
          </>
        ) : (
          <>
            {mode === 'ask' && (
              <>
                <p>
                  Send a question with project context to OpenAI. Answers stay in your project chat. Only
                  press Send when ready to share the selected material and images.
                </p>
                {items.map((i, n) => (
                  <button
                    key={n}
                    className="attachment"
                    disabled={busy}
                    onClick={() => attach(items.filter((_, idx) => idx !== n))}
                  >
                    <Photo id={i.image} />
                    {i.title} ×
                  </button>
                ))}
                {!!m.recordings.some((r) => r.transcript) && (
                  <details>
                    <summary>Include a transcript excerpt</summary>
                    {m.recordings
                      .filter((r) => r.transcript)
                      .map((r) => (
                        <button
                          key={r.id}
                          onClick={() =>
                            attach([...items, { title: r.filename, text: r.transcript.slice(0, 3000) }])
                          }
                        >
                          {r.filename}
                        </button>
                      ))}
                  </details>
                )}
                {passage && (
                  <details>
                    <summary>Including {passage.length} selected characters</summary>
                    <p>{passage}</p>
                    <button onClick={() => selectText('')}>Remove passage</button>
                  </details>
                )}
                {[
                  'Find contradictions and cite the scenes involved.',
                  'Trace recurring themes with supporting examples.',
                  'Which ideas could connect? Suggest three unexplored directions.',
                ].map((q) => (
                  <button key={q} disabled={busy} className="prompt-line" onClick={() => write(q)}>
                    {q}
                  </button>
                ))}
              </>
            )}
            <textarea
              autoFocus
              readOnly={busy}
              aria-label={mode === 'ask' ? 'Question' : 'Idea'}
              value={input}
              onChange={(e) => write(e.target.value)}
              maxLength={mode === 'ask' ? 6500 : 10000}
              placeholder={
                mode === 'ask' ? 'Ask about this film…' : 'First line for the title, then your notes…'
              }
            />
            {mode === 'ask' && !input && (
              <button
                onClick={() => {
                  show('voice')
                  if (!clip) void start()
                }}
              >
                Record a question
              </button>
            )}
            <button className="button primary" disabled={busy || !input.trim()} onClick={submit}>
              <Send size={14} />
              {mode === 'ask' ? 'Send to PEARL' : 'Save idea'}
            </button>
          </>
        )}
        <p role="status">
          {askingPermission ? 'Waiting for microphone access…' : busy ? 'One moment…' : answer}
        </p>
        {answer && mode === 'ask' && (
          <button onClick={listen}>{speaking ? 'Stop reading' : 'Read response'}</button>
        )}
        <p role="alert">{error}</p>
      </dialog>
    </div>
  )
}

export function WriterShelf({
  memory,
  versions,
  content,
  id,
  token,
}: {
  memory: Memory
  versions: DocumentVersion[]
  content: string
  id: string
  token: string
}) {
  const [mode, set] = useState(''),
    [query, search] = useState('')
  const [cast, load] = useState<CharacterProfile[]>([])
  useEffect(() => {
    if (mode !== 'research') return
    let active = true
    api
      .characters(token, memory.project.id)
      .then((result) => {
        if (active) load(result)
      })
      .catch(() => load([]))
    return () => {
      active = false
    }
  }, [mode, token, memory.project.id])
  const alternatives = [...memory.documents.filter((d) => d.id !== id), ...versions]
  const doc = alternatives.find((d) => d.id === mode)
  return (
    <aside className={'writer-shelf ' + (mode ? 'shown' : '')}>
      <div>
        <button className="text-button" onClick={() => set(mode === 'research' ? '' : 'research')}>
          Research
        </button>
        <select aria-label="Compare drafts" value={doc?.id || ''} onChange={(e) => set(e.target.value)}>
          <option value="">Compare drafts</option>
          {alternatives.map((d, i) => (
            <option key={d.id} value={d.id}>
              {d.title} · {i + 1} · {new Date(d.created_at).toLocaleString()}
            </option>
          ))}
        </select>
        {mode && (
          <button aria-label="Close reference" onClick={() => set('')}>
            <X size={14} />
          </button>
        )}
      </div>
      {mode === 'research' && (
        <section>
          <input
            placeholder="Find characters, scenes, notes…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
          {cast
            .filter((c) =>
              (c.title + ' ' + c.narrative_role + ' ' + c.motivations)
                .toLowerCase()
                .includes(query.toLowerCase()),
            )
            .map((c) => (
              <details key={c.id}>
                <summary>{c.title} · Character</summary>
                {[
                  c.narrative_role,
                  c.description,
                  c.personality,
                  c.motivations,
                  c.character_arc,
                  c.dialogue_notes,
                ]
                  .filter(Boolean)
                  .join('\n\n')}
              </details>
            ))}
          {memory.ideas
            .filter((i) => !cast.some((c) => c.id === i.id))
            .filter((i) => (i.title + ' ' + i.description).toLowerCase().includes(query.toLowerCase()))
            .map((i) => (
              <details key={i.id}>
                <summary>
                  {i.title} · {i.category}
                </summary>
                {i.description}
                {i.source_recording_id && <AudioNote token={token} id={i.source_recording_id} />}
              </details>
            ))}
          {!memory.ideas.length && <p>No project ideas yet.</p>}
        </section>
      )}
      {doc && (
        <section>
          <strong>{doc.title}</strong>
          <p>{doc.content === content ? 'Identical text' : 'Comparison copy · read only'}</p>
          <pre>{doc.content}</pre>
        </section>
      )}
    </aside>
  )
}

export function Arc({ id, token, project }: { id: string; token: string; project: string }) {
  const [scenes, set] = useState<SceneCard[]>([]),
    [error, fail] = useState(false)
  useEffect(() => {
    api
      .scenes(token, project)
      .then(set)
      .catch(() => fail(true))
  }, [token, project])
  const parts = scenes.filter((s) => s.characters.some((c) => c.id === id))
  return (
    <div className="arc">
      <span className="eyebrow">On screen · {parts.length} appearances</span>
      {parts.map((s) => (
        <details key={s.id}>
          <summary>
            {s.act} · {s.title}
          </summary>
          <b>{s.emotional_tone || 'Tone open'}</b>
          <p>{s.conflict || s.description}</p>
          {s.dramatic_purpose}
        </details>
      ))}
      {!parts.length && (
        <p>{error ? 'Scenes unavailable' : 'Add this character to a scene to trace their arc.'}</p>
      )}
    </div>
  )
}
export function Palette({ token, project, item }: { token: string; project: string; item: VisualReference }) {
  const [colors, set] = useState<string[]>([]),
    [picked, pick] = useState('')
  useEffect(() => {
    let active = true,
      url = ''
    set([])
    pick('')
    api
      .visualReferenceImage(token, project, item.id)
      .then(async (u) => {
        url = u
        if (!active) {
          URL.revokeObjectURL(u)
          return
        }
        const img = new Image()
        img.src = u
        await img.decode()
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 64
        const ctx = canvas.getContext('2d')!
        ctx.drawImage(img, 0, 0, 64, 64)
        const data = ctx.getImageData(0, 0, 64, 64).data
        const bins = new Map<number, number[]>()
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 120) continue
          const k = (data[i] >> 5) * 64 + (data[i + 1] >> 5) * 8 + (data[i + 2] >> 5)
          const bin = bins.get(k) || [0, 0, 0, 0]
          for (let j = 0; j < 3; j++) bin[j] += data[i + j]
          bin[3]++
          bins.set(k, bin)
        }
        const palette: number[][] = []
        for (const b of [...bins.values()].sort((a, b) => b[3] - a[3])) {
          const rgb = b.slice(0, 3).map((n) => Math.round(n / b[3]))
          if (palette.every((c) => Math.hypot(...c.map((v, j) => v - rgb[j])) > 44)) palette.push(rgb)
          if (palette.length === 6) break
        }
        if (active) set(palette.map((c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('')))
      })
      .catch(() => {
        if (active) pick('Palette unavailable')
      })
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [item.id, token, project])
  return (
    <div>
      <small>Image palette · {picked || 'Select to copy'}</small>
      <div className="palette">
        {colors.map((c) => (
          <button
            key={c}
            title={c}
            aria-label={'Copy ' + c}
            type="button"
            style={{ background: c }}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(c)
                pick('Copied ' + c)
              } catch {
                pick(c)
              }
            }}
          />
        ))}
      </div>
    </div>
  )
}

export function Materials({
  memory: m,
  scene,
  token,
  refresh,
}: {
  memory: Memory
  scene: SceneCard
  token: string
  refresh: () => Promise<void>
}) {
  const [refs, images] = useState<VisualReference[]>([]),
    [text, write] = useState(''),
    [type, choose] = useState('dialogue'),
    [busy, wait] = useState(false),
    [error, fail] = useState('')
  const project = m.project.id
  useEffect(() => {
    api
      .visualReferences(token, project)
      .then(images)
      .catch(() => fail('References unavailable'))
  }, [token, project])
  const ids = m.connections
    .filter((c) => c.source_id === scene.id || c.target_id === scene.id)
    .map((c) => (c.source_id === scene.id ? c.target_id : c.source_id))
  const notes = m.ideas.filter(
    (i) => ids.includes(i.id) && ['dialogue', 'note', 'audio'].includes(i.category),
  )
  async function add(value: string) {
    if (!value || busy) return
    wait(true)
    fail('')
    try {
      if (type === 'image') {
        const updated = await api.addVisualReferenceLink(token, project, value, scene.id, 'scene still')
        images(refs.map((r) => (r.id === value ? updated : r)))
      } else {
        const audio = type === 'audio' ? m.recordings.find((r) => r.id === value) : null
        const idea = await api.createIdea(token, project, {
          title:
            scene.title.slice(0, 100) +
            ' · ' +
            type +
            ' · ' +
            (audio?.filename || value).slice(0, 54) +
            ' · ' +
            crypto.randomUUID().slice(0, 5),
          description: audio ? audio.transcript || audio.filename : value,
          category: type,
          origin: 'user',
          source_recording_id: audio?.id || null,
        })
        await api.createConnection(token, project, scene.id, idea.id, type)
        write('')
        await refresh()
      }
    } catch (e) {
      fail(String(e))
    } finally {
      wait(false)
    }
  }
  return (
    <details className="materials">
      <summary>Scene materials · saved separately</summary>
      {notes.map((n) => (
        <p key={n.id}>
          <b>{n.category}</b> {n.description}
          {n.source_recording_id && <AudioNote token={token} id={n.source_recording_id} />}
        </p>
      ))}
      {refs
        .filter((r) => r.linked_ideas.some((i) => i.id === scene.id))
        .map((r) => (
          <p key={r.id}>◇ {r.title}</p>
        ))}
      <select
        disabled={busy}
        aria-label="Material type"
        value={type}
        onChange={(e) => choose(e.target.value)}
      >
        <option value="dialogue">Dialogue</option>
        <option value="note">Note</option>
        <option value="audio">Voice archive</option>
        <option value="image">Inspiration board</option>
      </select>
      {type === 'audio' || type === 'image' ? (
        <select
          disabled={busy}
          aria-label="Attach reference"
          value=""
          onChange={(e) => void add(e.target.value)}
        >
          <option value="">Attach from project…</option>
          {type === 'audio'
            ? m.recordings
                .filter((r) => !notes.some((n) => n.source_recording_id === r.id))
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.filename}
                  </option>
                ))
            : refs
                .filter((r) => !r.linked_ideas.some((i) => i.id === scene.id))
                .map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.title}
                  </option>
                ))}
        </select>
      ) : (
        <>
          <textarea
            readOnly={busy}
            placeholder="Add to this scene…"
            maxLength={9000}
            value={text}
            onChange={(e) => write(e.target.value)}
          />
          <button
            type="button"
            className="button outline"
            disabled={!text.trim() || busy}
            onClick={() => add(text.trim())}
          >
            Attach {type}
          </button>
        </>
      )}
      <small role="alert">{error}</small>
    </details>
  )
}

export function suggest(m: Memory) {
  const links: Memory['connections'] = []
  const sources = m.ideas.map((i) => ({
    id: i.id,
    body: ' ' + (i.title + ' ' + i.description).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ') + ' ',
  }))
  const used = new Set(m.connections.map((c) => [c.source_id, c.target_id].sort().join('/')))
  const entities = m.ideas.filter(
    (i) =>
      ['character', 'theme', 'location', 'scene'].includes(i.category.toLowerCase()) &&
      i.title.trim().length > 1,
  )
  for (const target of entities) {
    const name = target.title
      .toLowerCase()
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
    if (!name) continue
    for (const source of sources) {
      if (source.id === target.id) continue
      const key = [source.id, target.id].sort().join('/')
      if (used.has(key)) continue
      if (source.body.includes(' ' + name + ' ')) {
        links.push({ id: 'guess:' + key, source_id: source.id, target_id: target.id, label: 'mentions' })
        used.add(key)
        if (links.length >= 100) return links
      }
    }
  }
  return links
}
