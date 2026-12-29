import { useEffect, useMemo, useRef, useState } from 'react'
import {
  api,
  type Memory,
  type DocumentVersion,
  type SceneCard,
  type VisualReference,
  type CharacterProfile,
} from './api'
import { ask, drag, flash, History, Photo, piece, Sheet, useStudio } from './Workspace'
import { AudioNote, usePlace, WriterShelf } from './StudioTools'

export function sceneText(s: SceneCard) {
  const loc = s.location || s.title
  return (/^(INT|EXT)\./i.test(loc) ? '' : 'INT. ') + loc.toUpperCase() + '\n\n' + s.description + '\n\n'
}
function dialogue(body: string) {
  const lines = body.split('\n'),
    parts: { name: string; line: string }[] = []
  let speaker = ''
  lines.forEach((s, i) => {
    s = s.trim()
    if (!s) {
      speaker = ''
      return
    }
    if (
      !lines[i - 1]?.trim() &&
      s === s.toUpperCase() &&
      /\p{Lu}/u.test(s) &&
      s.length < 55 &&
      !/^(INT\.|EXT\.|I\/E\.|INT\/EXT\.)|:$/.test(s) &&
      lines[i + 1]?.trim()
    ) {
      speaker = s.replace(/\s*\(.+?\)$/, '')
    } else if (!s.startsWith('(')) parts.push({ name: speaker || 'Narrator', line: s })
  })
  return parts
}
function Read({ body, close }: { body: string; close: () => void }) {
  const parts = useMemo(() => dialogue(body), [body])
  const names = [...new Set(parts.map((p) => p.name))]
  const [voices, load] = useState<SpeechSynthesisVoice[]>([]),
    [assigned, assign] = useState<Record<string, string>>({})
  const [position, seek] = useState(0),
    [playing, run] = useState(false),
    [error, fail] = useState('')
  const synth = window.speechSynthesis
  useEffect(() => {
    if (!synth) return
    const get = () => load(synth.getVoices().filter((v) => v.localService))
    get()
    synth.addEventListener('voiceschanged', get)
    return () => synth.removeEventListener('voiceschanged', get)
  }, [synth])
  useEffect(() => {
    if (!playing || !voices.length || !synth) return
    const item = parts[position],
      msg = new SpeechSynthesisUtterance(item.line)
    msg.voice =
      voices.find((v) => v.voiceURI === assigned[item.name]) ||
      voices[names.indexOf(item.name) % voices.length]
    msg.lang = msg.voice.lang
    msg.onend = () => {
      if (position + 1 < parts.length) seek(position + 1)
      else {
        run(false)
        seek(0)
      }
    }
    msg.onerror = () => {
      run(false)
      fail('Voice unavailable. Select another local voice.')
    }
    synth.speak(msg)
    return () => {
      msg.onend = msg.onerror = null
      synth.cancel()
    }
  }, [playing, position, assigned, voices, parts, synth])
  return (
    <Sheet title="Table read" close={close}>
      <p>
        Assign a voice installed on this device to each speaker. Use uppercase character cues on their own
        lines.
      </p>
      {names.map((n, i) => (
        <div className="studio-row inset" key={n}>
          <b>{n}</b>
          <small>
            {
              parts
                .filter((p) => p.name === n)
                .map((p) => p.line)
                .join(' ')
                .split(/\s+/).length
            }{' '}
            words
          </small>
          <select
            aria-label={'Voice for ' + n}
            disabled={playing}
            value={assigned[n] || voices[i % voices.length]?.voiceURI || ''}
            onChange={(e) => assign({ ...assigned, [n]: e.target.value })}
          >
            {voices.map((v, j) => (
              <option key={j} value={v.voiceURI}>
                {v.name} · {v.lang}
              </option>
            ))}
          </select>
        </div>
      ))}
      {!voices.length && <p>No local speech voices available in this browser.</p>}
      <h3>{parts[position]?.name}</h3>
      <p>{parts[position]?.line}</p>
      <div className="studio-row">
        <button disabled={!voices.length || !parts.length} onClick={() => run(!playing)}>
          {playing ? 'Stop' : 'Read aloud'}
        </button>
        <input
          type="range"
          min="0"
          max={Math.max(0, parts.length - 1)}
          aria-label="Read position"
          value={position}
          onChange={(e) => seek(+e.target.value)}
        />
      </div>
      {error}
    </Sheet>
  )
}
type Props = {
  memory: Memory
  versions: DocumentVersion[]
  content: string
  id: string
  insert: (s: string) => void
  editor: React.RefObject<HTMLTextAreaElement>
}
export function Writer({ memory: m, versions, content, id, insert, editor }: Props) {
  const { pieces, put, remove, project, token } = useStudio()
  const [mode, panel] = useState(''),
    [reading, play] = useState(false)
  const [scenes, load] = useState<SceneCard[]>([]),
    [cast, people] = useState<CharacterProfile[]>([]),
    [images, collect] = useState<VisualReference[]>([])
  const [chosen, select] = useState(''),
    [note, write] = useState('')
  const [width, size] = usePlace<string>('shelf-width', '38')
  const [font, type] = usePlace<string>('editor-font', 'Monospace')
  const [scale, zoom] = usePlace<string>('editor-size', '16')
  const [page, set] = usePlace<string>('editor-surface', 'Studio')
  const [margin, pad] = usePlace<string>('editor-pad', '6')
  const el = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const style = el.current!.parentElement!.style
    style.setProperty(
      '--reading-font',
      font === 'Monospace' ? 'Courier New,monospace' : font === 'Serif' ? 'Georgia,serif' : 'system-ui',
    )
    style.setProperty('--reading-size', scale + 'px')
    style.setProperty('--reading-space', margin + '%')
    style.setProperty(
      '--reading-bg',
      page === 'Paper' ? '#f1e8da' : page === 'Black' ? '#100e18' : 'var(--panel)',
    )
    style.setProperty(
      '--reading-ink',
      page === 'Paper' ? '#302637' : page === 'Black' ? '#f6efff' : 'var(--ink)',
    )
    style.setProperty('--split', width + '%')
  }, [font, scale, page, margin, width])
  useEffect(() => {
    if (mode !== 'Director') return
    Promise.all([
      api.scenes(token, project),
      api.characters(token, project),
      api.visualReferences(token, project),
    ])
      .then(([s, p, i]) => {
        load(s)
        people(p)
        collect(i)
      })
      .catch((e) => flash(String(e)))
  }, [token, project, mode])
  const current =
    scenes.find((s) => s.id === chosen) || scenes.find((s) => s.screenplay_document_id === id) || scenes[0]
  const comments = pieces.filter((p) => p.kind === 'comment' && p.subject === id)
  const revision = versions.find((v) => v.content !== content)
  const original = new Set(revision?.content.split('\n'))
  const ids = m.connections
    .filter((c) => c.source_id === current?.id || c.target_id === current?.id)
    .map((c) => (c.source_id === current?.id ? c.target_id : c.source_id))
  return (
    <div ref={el} className={'writer-kit studio-ui ' + (mode ? 'opened' : '')}>
      <div className="studio-row">
        {['Director', 'Development', 'Comments', 'Appearance'].map((t) => (
          <button key={t} aria-pressed={mode === t} onClick={() => panel(mode === t ? '' : t)}>
            {t}
            {t === 'Comments' && comments.length ? ' · ' + comments.length : ''}
          </button>
        ))}
        <button disabled={!content.trim()} onClick={() => play(true)}>
          Table read
        </button>
      </div>
      {reading && <Read body={content} close={() => play(false)} />}
      {!mode ? (
        <WriterShelf memory={m} versions={versions} id={id} content={content} token={token} />
      ) : (
        <div className="writer-side studio-stack">
          <div className="studio-row">
            <b>{mode}</b>
            <input
              type="range"
              min="28"
              max="60"
              aria-label="Split width"
              value={width}
              onChange={(e) => size(e.target.value)}
            />
            <button onClick={() => panel('')}>×</button>
          </div>
          {mode === 'Appearance' ? (
            <>
              <label>
                Typeface
                <select value={font} onChange={(e) => type(e.target.value)}>
                  {['Monospace', 'Serif', 'Sans'].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                Background
                <select value={page} onChange={(e) => set(e.target.value)}>
                  {['Studio', 'Black', 'Paper'].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
              <label>
                Text · {scale}px
                <input type="range" min="13" max="26" value={scale} onChange={(e) => zoom(e.target.value)} />
              </label>
              <label>
                Margins
                <input type="range" min="1" max="18" value={margin} onChange={(e) => pad(e.target.value)} />
              </label>
            </>
          ) : mode === 'Comments' ? (
            <>
              <small>Select text in the draft and add a comment.</small>
              <textarea
                placeholder="Comment"
                maxLength={2000}
                value={note}
                onChange={(e) => write(e.target.value)}
              />
              <button
                disabled={!note.trim()}
                onClick={() => {
                  const ed = editor.current,
                    at = ed?.selectionStart || 0
                  put(
                    piece('comment', {
                      subject: id,
                      text: note,
                      value: at,
                      title: content.slice(at, Math.min(ed?.selectionEnd || at, at + 250)),
                    }),
                  )
                  write('')
                }}
              >
                Add comment
              </button>
              <History />
              {comments.map((c) => (
                <div key={c.id} className="inset">
                  <button
                    onClick={() => {
                      const pos = c.value ?? 0,
                        start =
                          c.title && content.slice(pos, pos + c.title.length) !== c.title
                            ? content.indexOf(c.title)
                            : pos
                      if (start < 0 || !editor.current) {
                        flash('Return to the editor or check if the quoted text has changed.')
                        return
                      }
                      editor.current.focus()
                      editor.current.setSelectionRange(start, start + (c.title?.length || 0))
                      editor.current.scrollTop = Math.max(
                        0,
                        (content.slice(0, start).split('\n').length - 3) * Number(scale) * 1.75,
                      )
                    }}
                  >
                    {c.title || 'Go to position'}
                  </button>
                  <p>{c.text}</p>
                  <button onClick={() => remove(c.id)}>Resolve</button>
                </div>
              ))}
            </>
          ) : mode === 'Development' ? (
            <>
              {[
                'Review pacing and suggest specific cuts.',
                'Check dialogue against character behaviour.',
                'Propose three alternate endings.',
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => ask(q, [{ title: 'Current excerpt', text: content.slice(0, 4000) }])}
                >
                  {q}
                </button>
              ))}
              <small>New or revised lines since the last different version</small>
              {revision ? (
                <pre>
                  {content
                    .split('\n')
                    .map((l, i) => (original.has(l) ? l + '\n' : <mark key={i}>{l + '\n'}</mark>))}
                </pre>
              ) : (
                <p>Save a revision to compare changes.</p>
              )}
            </>
          ) : (
            <>
              <select
                aria-label="Director scene"
                value={current?.id || ''}
                onChange={(e) => select(e.target.value)}
              >
                {scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
              {current ? (
                <>
                  <h3
                    draggable
                    onDragStart={(e) => {
                      drag(e, current)
                      e.dataTransfer.setData('text/scene', current.id)
                    }}
                  >
                    {current.title}
                  </h3>
                  <small>
                    {current.location} · {current.estimated_minutes} min
                  </small>
                  <button disabled={!editor.current} onClick={() => insert(sceneText(current))}>
                    Insert scene at cursor
                  </button>
                  <p>{current.description}</p>
                  {images
                    .filter((r) => r.has_image && r.linked_ideas.some((i) => i.id === current.id))
                    .map((r) => (
                      <Photo key={r.id} id={r.id} />
                    ))}
                  {cast
                    .filter((p) => ids.includes(p.id))
                    .map((p) => (
                      <details key={p.id}>
                        <summary>{p.title}</summary>
                        <Photo id={p.portrait_reference_id || ''} />
                        {p.dialogue_notes || p.description}
                      </details>
                    ))}
                  {m.ideas
                    .filter((i) => ids.includes(i.id) && i.category !== 'character')
                    .map((i) => (
                      <div key={i.id}>
                        {i.description}
                        {i.source_recording_id && <AudioNote token={token} id={i.source_recording_id} />}
                      </div>
                    ))}
                </>
              ) : (
                <p>Add scenes in the corkboard.</p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  )
}
