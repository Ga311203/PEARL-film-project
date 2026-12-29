import { useCallback, useEffect, useState } from 'react'
import {
  ArrowRight,
  Check,
  CircleHelp,
  Link2,
  List,
  Move,
  MousePointer2,
  Plus,
  Search,
  X,
} from 'lucide-react'
import { api, type Idea, type Memory } from './api'
import { flash, Sheet, useStudio } from './Workspace'

export function travel() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
    document.documentElement.dataset.motion === 'reduce'
    ? 0
    : 250
}

export function MapHelp({ cast = false }: { cast?: boolean }) {
  const [open, show] = useState(false)
  const steps = cast
    ? [
        [
          'Choose a character',
          'Select a portrait to see their relationships. Open Dossier to edit their story, or drop an image onto the portrait.',
        ],
        [
          'Build a relationship',
          'Choose Connect, then select two people and name the relationship. You can also drag from the dot on the right of a portrait to the left dot of another.',
        ],
        [
          'Follow a change',
          'Use the scene slider below the map. Select a character, then the relationship label in the side panel to add a change at that scene.',
        ],
        [
          'Explore the cast',
          'Drag portraits to rearrange them. Drag the background to pan. Fit brings everyone back into view.',
        ],
      ]
    : [
        [
          'Create an idea',
          'Choose Add an idea or double click empty space to put one there. Select a card to edit it or listen to its recording.',
        ],
        [
          'Connect two ideas',
          'Choose Connect, select two cards and name their link. Or drag from the right dot of one card to the left dot of another.',
        ],
        [
          'Explore connections',
          'Solid lines are saved. Dashed lines are suggestions based on names. Select a line to review it. Focus idea shows just the selected idea and its neighbours.',
        ],
        [
          'Find your way',
          'Drag a card to move it. Drag the background to pan. Fit brings everything back into view. List shows the same ideas without the map.',
        ],
      ]
  return (
    <>
      <button className="u-help" aria-label="How to use this map" onClick={() => show(true)}>
        <CircleHelp size={16} /> <span>How to use</span>
      </button>
      {open && (
        <Sheet
          title={cast ? 'Using the character map' : 'Using your creative universe'}
          close={() => show(false)}
        >
          <div className="u-steps">
            {steps.map(([title, text], i) => {
              const Icon = [MousePointer2, Link2, Search, Move][i]
              return (
                <div key={title}>
                  <span>
                    <Icon size={18} />
                  </span>
                  <div>
                    <b>{title}</b>
                    <p>{text}</p>
                  </div>
                </div>
              )
            })}
          </div>
          <button className="u-main" onClick={() => show(false)}>
            Back to the map <ArrowRight size={14} />
          </button>
        </Sheet>
      )}
    </>
  )
}

type Pair = { from: string; to: string; label?: string }
type Item = Pick<Idea, 'id' | 'title' | 'category'>
// The canvas and the keyboard-friendly picker share one draft. No link is
// written until the author confirms the two endpoints and the label.
export function useLinker(rows: Item[], memory: Memory, after: (id: string) => Promise<void>, cast = false) {
  const { project, token } = useStudio()
  const [draft, set] = useState<Pair>()
  const [error, fail] = useState('')
  const [busy, wait] = useState(false)
  const [picking, select] = useState<string | null>(null)
  const noun = cast ? 'character' : 'idea'
  const first = rows.find((i) => i.id === picking)
  const cancel = useCallback(() => {
    select(null)
    set(undefined)
    fail('')
  }, [])
  const open = useCallback((from = '', to = '', label?: string) => {
    if (from && from === to) {
      flash('Choose two different items.')
      return
    }
    select(null)
    fail('')
    set({ from, to, label })
  }, [])
  const pick = useCallback(
    (id: string) => {
      if (picking === null) return false
      if (!picking) select(id)
      else open(picking, id)
      return true
    },
    [picking, open],
  )
  function start(from = '') {
    select(from)
    fail('')
  }
  useEffect(() => {
    if (picking === null) return
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') cancel()
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [picking, cancel])
  const presets = cast
    ? ['Friends', 'Family', 'Rivals', 'Allies', 'Lovers', 'Mentor']
    : ['Related', 'Features', 'Inspires', 'Foreshadows', 'Contrasts', 'Mentions']
  const a = rows.find((i) => i.id === draft?.from)
  const b = rows.find((i) => i.id === draft?.to)
  const prior = memory.connections.find(
    (c) =>
      (c.source_id === a?.id && c.target_id === b?.id) ||
      (cast && c.source_id === b?.id && c.target_id === a?.id),
  )
  const value = draft?.label ?? prior?.label ?? presets[0]
  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!a || !b || a.id === b.id || busy || !value.trim()) return
    wait(true)
    fail('')
    try {
      if (prior) await api.updateConnection(token, project, prior.id, value.trim())
      else await api.createConnection(token, project, a.id, b.id, value.trim())
      cancel()
      await after(a.id)
      flash(a.title + ' · ' + value.trim() + ' · ' + b.title)
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Could not save this connection.'
      fail(msg)
      flash(msg)
    } finally {
      wait(false)
    }
  }
  const ordered = [...rows].sort((a, b) => a.title.localeCompare(b.title))
  const banner =
    picking !== null ? (
      <div className="u-picking">
        <Link2 size={16} />
        <span role="status">
          {first ? (
            <>
              Select another {noun} to connect to <b>{first.title}</b>
            </>
          ) : (
            <>Select the first {noun} on the map.</>
          )}
        </span>
        <button onClick={() => open(first?.id)}>
          <List size={15} /> Choose from list
        </button>
        <button aria-label="Cancel connecting" onClick={cancel}>
          <X size={15} /> Cancel
        </button>
      </div>
    ) : null
  const dialog = draft ? (
    <Sheet
      title={prior ? 'Edit connection' : cast ? 'Connect characters' : 'Connect ideas'}
      close={() => {
        if (!busy) cancel()
      }}
    >
      <form className="u-pair" onSubmit={submit}>
        <div className="u-ends">
          <label>
            First {noun}
            <select
              required
              value={draft.from}
              onChange={(e) => set({ from: e.target.value, to: e.target.value === draft.to ? '' : draft.to })}
            >
              <option value="">Choose {cast ? 'a character' : 'an idea'}</option>
              {ordered.map((i) => (
                <option key={i.id} value={i.id}>
                  {i.title}
                </option>
              ))}
            </select>
          </label>
          <ArrowRight size={18} />
          <label>
            Second {noun}
            <select required value={draft.to} onChange={(e) => set({ from: draft.from, to: e.target.value })}>
              <option value="">Choose {cast ? 'a character' : 'an idea'}</option>
              {ordered
                .filter((i) => i.id !== draft.from)
                .map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <label>
          {cast ? 'Relationship' : 'Connection label'}
          <input
            value={value}
            onFocus={(e) => e.target.select()}
            required
            maxLength={80}
            onChange={(e) => set({ ...draft, label: e.target.value })}
          />
        </label>
        <div className="u-presets">
          {presets.map((label) => (
            <button
              type="button"
              aria-pressed={value.toLowerCase() === label.toLowerCase()}
              key={label}
              onClick={() => set({ ...draft, label })}
            >
              {label}
            </button>
          ))}
        </div>
        {prior && <p role="status">These two are already connected. Saving updates the existing label.</p>}
        {error && <p role="alert">{error}</p>}
        <footer>
          <button type="button" disabled={busy} onClick={cancel}>
            Cancel
          </button>
          <button className="u-main" disabled={busy || !a || !b || !value.trim()}>
            <Check size={16} />
            {prior ? 'Update label' : cast ? 'Save relationship' : 'Save connection'}
          </button>
        </footer>
      </form>
    </Sheet>
  ) : null
  return { picking, pick, start, open, cancel, banner, dialog }
}

export function GuideBlank({
  cast = false,
  filtered,
  reset,
  create,
}: {
  cast?: boolean
  filtered: boolean
  reset: () => void
  create: () => void
}) {
  return (
    <div className="u-blank">
      <div aria-hidden="true" className="u-sketch">
        <i />
        <span />
        <i />
      </div>
      <h2>{filtered ? 'No matches' : cast ? 'Who’s in your story?' : 'Start with one idea'}</h2>
      <p>
        {filtered
          ? 'Try another search or clear the filters.'
          : cast
            ? 'Add a character, then a second one to explore how they know each other.'
            : 'A line of dialogue, a location or a question is enough. Add a second idea to connect them.'}
      </p>
      <button className="u-main" onClick={filtered ? reset : create}>
        {filtered ? (
          <>
            <X size={16} />
            Clear filters
          </>
        ) : (
          <>
            <Plus size={16} />
            {cast ? 'Add first character' : 'Add first idea'}
          </>
        )}
      </button>
    </div>
  )
}
