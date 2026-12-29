import { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, Clapperboard, Images, UsersRound } from 'lucide-react'
import { api, type Memory, type VisualReference } from './api'
import { Photo, Sheet, piece, useStudio } from './Workspace'

export function ProjectStyle({ name }: { name: string }) {
  const { pieces, put } = useStudio()
  const [open, show] = useState(false),
    [palette, choose] = useState<string[]>([])
  const badge = pieces.find((p) => p.kind === 'badge')
  function edit() {
    const image = document.querySelector<HTMLImageElement>('.story-feature .story-cover img')
    if (image?.naturalWidth) {
      const ctx = document.createElement('canvas').getContext('2d')!
      ctx.drawImage(image, 0, 0, 6, 2)
      const { data } = ctx.getImageData(0, 0, 6, 2)
      choose(
        Array.from(
          { length: 12 },
          (_, i) => '#' + [0, 1, 2].map((j) => data[4 * i + j].toString(16).padStart(2, '0')).join(''),
        ),
      )
    }
    show(true)
  }
  return (
    <>
      <button
        className="monogram"
        title="Project icon and colours"
        aria-label="Project icon and colours"
        onClick={edit}
        style={{ background: badge?.color }}
      >
        {badge?.title || name[0]}
      </button>
      {open && (
        <Sheet title="Project identity" close={() => show(false)}>
          <form
            className="studio-stack"
            onSubmit={(e) => {
              e.preventDefault()
              const f = new FormData(e.currentTarget)
              put({
                ...(badge || piece('badge')),
                title: String(f.get('icon')),
                color: String(f.get('colour')),
              })
              show(false)
            }}
          >
            <label>
              Initials or symbol
              <input name="icon" defaultValue={badge?.title || name[0]} maxLength={3} />
            </label>
            <label>
              Accent <input type="color" name="colour" defaultValue={badge?.color || getComputedStyle(document.documentElement).getPropertyValue('--project-default').trim() || '#bc9beb'} />
            </label>
            <small>
              {palette.length ? 'Sampled from your cover' : 'Upload a cover to sample your own palette'}
            </small>
            <div className="palette">
              {palette.map((color, i) => (
                <button
                  type="button"
                  key={i}
                  style={{ background: color }}
                  title={color}
                  onClick={(e) => {
                    const input = e.currentTarget.form!.elements.namedItem('colour') as HTMLInputElement
                    input.value = color
                  }}
                />
              ))}
            </div>
            <button>Save identity</button>
          </form>
        </Sheet>
      )}
    </>
  )
}

export function Portals({
  memory: m,
  recent,
  open,
}: {
  memory: Memory
  recent: VisualReference[]
  open: (k: 'characters' | 'corkboard' | 'inspiration') => void
}) {
  const people = m.ideas.filter((i) => i.category === 'character'),
    scenes = m.ideas.filter((i) => i.category === 'scene')
  const photos = recent.filter((r) => r.has_image)
  const anchor = useRef<HTMLDivElement>(null)
  const { pieces } = useStudio()
  useEffect(() => {
    const style = anchor.current?.closest<HTMLElement>('.dashboard-page')?.style
    const accent = pieces.find((p) => p.kind === 'badge')?.color || '#c9a7ff'
    const luminance = [1, 3, 5]
      .map((i) => parseInt(accent.slice(i, i + 2), 16) / 255)
      .reduce(
        (sum, c, i) =>
          sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4),
        0,
      )
    style?.setProperty('--identity', pieces.some(p=>p.kind==='badge')?accent:'var(--project-default,#c9a7ff)')
    style?.setProperty('--identity-text', luminance > 0.179 ? '#070410' : '#ffffff')
  }, [pieces])
  return (
    <div ref={anchor} className="portals">
      <button onClick={() => open('characters')}>
        <div className="portal-art web-art">
          <svg viewBox="0 0 300 100" preserveAspectRatio="none">
            <path
              d="M0 74L67 35L141 57L220 24L305 72 M67 35L220 24L257 84L141 57L35 115 M0 12L67 35L85 100"
              stroke="#dfc2ff88"
              fill="none"
              strokeDasharray="4 3"
            />
          </svg>
          {[0, 1, 2].map((n) => (
            <i key={n}>{people[n]?.title.slice(0, 1) || <UsersRound size={18} />}</i>
          ))}
        </div>
        <span>
          <b>Character universe</b>
          <small>{people.length} characters</small>
          <ArrowUpRight size={17} />
        </span>
      </button>
      <button onClick={() => open('corkboard')}>
        <div className="portal-art index-art">
          {[0, 1, 2].map((n) => (
            <i key={n}>
              <Clapperboard size={13} /> 0{n + 1}
              <strong>{scenes[n]?.title || ['Opening', 'Turning point', 'Finale'][n]}</strong>
              <hr />
              <hr />
            </i>
          ))}
        </div>
        <span>
          <b>Story corkboard</b>
          <small>{scenes.length} scenes</small>
          <ArrowUpRight size={17} />
        </span>
      </button>
      <button onClick={() => open('inspiration')}>
        <div className="portal-art still-art">
          {[0, 1, 2].map((n) => (
            <i key={n}>
              {photos[n] ? (
                <Photo id={photos[n].id} />
              ) : n === 1 ? (
                <img src="/dusk.webp" alt="" />
              ) : (
                <Images size={17} />
              )}
            </i>
          ))}
        </div>
        <span>
          <b>Inspiration board</b>
          <small>Explore references</small>
          <ArrowUpRight size={17} />
        </span>
      </button>
    </div>
  )
}

export function LiveTimeline({ focus }: { focus: (id: string) => void }) {
  const { token, project } = useStudio()
  const [scenes, set] = useState<Awaited<ReturnType<typeof api.scenes>>>([])
  const [ready, done] = useState(false)
  async function reload() {
    set(await api.scenes(token, project))
  }
  useEffect(() => {
    reload()
      .catch(() => {})
      .finally(() => done(true))
  }, [token, project])
  const [render, component] = useState<(typeof import('./Story'))['Tracks']>()
  useEffect(() => {
    import('./Story').then((m) => component(() => m.Tracks))
  }, [])
  const Tracks = render
  return ready && Tracks ? <Tracks scenes={scenes} edit={(s) => focus(s.id)} reload={reload} /> : null
}
