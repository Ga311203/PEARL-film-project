import {Materials,Palette,Arc,usePlace} from './StudioTools'
import {
  Activity, ArrowLeft, ArrowUpRight, Check, ChevronDown, Columns3, ExternalLink,
  FileImage, Focus, Images, LayoutGrid, LoaderCircle, Maximize2, Mic, Plus, Search, Sparkles,
  Trash2, UsersRound, X,
} from 'lucide-react'
import {
  Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow,
  type Connection, type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import { useEffect, useRef, useState } from 'react'
import {
  ApiError, api, type CharacterProfile, type DocumentRecord, type Memory, type SceneCard,
  type StorySettings, type VisualCollection, type VisualReference, type VoiceArchiveItem,
} from './api'

type CharacterField = keyof Pick<CharacterProfile,
  'age' | 'narrative_role' | 'appearance' | 'personality' | 'backstory' | 'motivations' |
  'desires_fears' | 'internal_conflict' | 'external_conflict' | 'secrets' |
  'emotional_development' | 'character_arc' | 'dialogue_notes' | 'costume_notes' | 'casting_notes' | 'development_status'>
type CharacterDraft = Record<CharacterField, string>
type CharacterNodeData = {
  character: CharacterProfile
  token: string
  onOpen: (character: CharacterProfile) => void
  onError: (message: string) => void
}
type CharacterNode = Node<CharacterNodeData, 'character'>
type SceneDraft = Pick<SceneCard,
  'title' | 'description' | 'act' | 'sequence' | 'location' | 'emotional_tone' |
  'conflict' | 'dramatic_purpose' | 'estimated_minutes' | 'development_status' | 'screenplay_document_id'>

const profileFields: { key: CharacterField; label: string }[] = [
  { key: 'age', label: 'Age' },
  { key: 'narrative_role', label: 'Narrative role' },
  { key: 'appearance', label: 'Physical appearance' },
  { key: 'personality', label: 'Personality' },
  { key: 'backstory', label: 'Backstory' },
  { key: 'motivations', label: 'Motivations' },
  { key: 'desires_fears', label: 'Desires and fears' },
  { key: 'internal_conflict', label: 'Internal conflict' },
  { key: 'external_conflict', label: 'External conflict' },
  { key: 'secrets', label: 'Secrets' },
  { key: 'emotional_development', label: 'Emotional development' },
  { key: 'character_arc', label: 'Character arc' },
  { key: 'dialogue_notes', label: 'Dialogue notes' },
  { key: 'costume_notes', label: 'Costume references' },
  { key: 'casting_notes', label: 'Casting references' },
]
const structures = [
  { value: 'three-act', label: 'Three acts', acts: ['Act I', 'Act II', 'Act III'] },
  { value: 'five-act', label: 'Five acts', acts: ['Act I', 'Act II', 'Act III', 'Act IV', 'Act V'] },
  { value: 'nonlinear', label: 'Nonlinear', acts: ['Timeline'] },
  { value: 'tv-season', label: 'TV season', acts: ['Season'] },
  { value: 'episode', label: 'Episode', acts: ['Episode'] },
]
const visualCategories = [
  'cinematography', 'lighting', 'colour grading', 'locations', 'architecture', 'costumes',
  'production design', 'casting', 'character appearance', 'makeup', 'props', 'composition',
  'film reference', 'atmosphere and emotion', 'pinterest',
]

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'Something unexpected happened.'
}

function BlankSlate({ icon, title, copy, action }: { icon: React.ReactNode; title: string; copy: string; action?: React.ReactNode }) {
  return <div className="workspace-empty"><div className="workspace-empty-mark">{icon}</div><h3>{title}</h3><p>{copy}</p>{action}</div>
}

function WorkspaceModal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="workspace-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="workspace-modal" role="dialog" aria-modal="true" aria-label={title}>
      <header><span className="eyebrow">PEARL STUDIO</span><button className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={17} /></button></header>
      <h2>{title}</h2>{children}
    </section>
  </div>
}

function PortraitImage({ token, projectId, referenceId, alt }: {
  token: string
  projectId: string
  referenceId: string | null
  alt: string
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    let currentUrl = ''
    if (!referenceId) { setUrl(''); return }
    api.visualReferenceImage(token, projectId, referenceId).then((value) => {
      currentUrl = value
      if (active) setUrl(value)
      else URL.revokeObjectURL(value)
    }).catch(() => undefined)
    return () => { active = false; if (currentUrl) URL.revokeObjectURL(currentUrl) }
  }, [projectId, referenceId, token])
  return url ? <img src={url} alt={alt} loading="lazy" /> : null
}

function CharacterMapNode({ data, selected }: NodeProps<CharacterNode>) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    let currentUrl = ''
    if (!data.character.portrait_reference_id) { setUrl(''); return }
    api.visualReferenceImage(data.token, data.character.project_id, data.character.portrait_reference_id).then((value) => {
      currentUrl = value
      if (active) setUrl(value)
      else URL.revokeObjectURL(value)
    }).catch((problem) => {
      if (active && (!(problem instanceof ApiError) || problem.status !== 404)) data.onError(messageFrom(problem))
    })
    return () => { active = false; if (currentUrl) URL.revokeObjectURL(currentUrl) }
  }, [data.character.id, data.character.portrait_reference_id, data.token])
  return <button className={`character-map-node ${selected ? 'selected' : ''}`} onClick={() => data.onOpen(data.character)}>
    <Handle type="target" position={Position.Left} />
    <span className="character-map-portrait">{url ? <img src={url} alt="" /> : data.character.title.slice(0, 1).toUpperCase()}</span>
    <strong>{data.character.title}</strong><small>{data.character.narrative_role || 'Character'}</small>
    <Handle type="source" position={Position.Right} />
  </button>
}

const characterNodeTypes = { character: CharacterMapNode }

export function CharacterUniverse({ memory, token, onError, onNotice }: {
  memory: Memory
  token: string
  onError: (message: string) => void
  onNotice: (message: string) => void
}) {
  const [characters, setCharacters] = useState<CharacterProfile[]>([])
  const [visuals, setVisuals] = useState<VisualReference[]>([])
  const [tab, setTab] = usePlace<'gallery' | 'map' | 'profile'>('cast'+memory.project.id,'gallery')
  const [selectedId, setSelectedId] = usePlace<string>('person'+memory.project.id,'')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)
  const [newName, setNewName] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [draft, setDraft] = useState<CharacterDraft | null>(null)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [portraitId, setPortraitId] = useState('')
  const [relationOpen, setRelationOpen] = useState(false)
  const [relationFrom, setRelationFrom] = useState('')
  const [relationTo, setRelationTo] = useState('')
  const [relationLabel, setRelationLabel] = useState('friendship')
  const [activeEdge, setActiveEdge] = useState<{ id: string; label: string } | null>(null)
  const mapRef = useRef<HTMLDivElement>(null)

  async function refresh() {
    try {
      const [nextCharacters, nextVisuals] = await Promise.all([
        api.characters(token, memory.project.id),
        api.visualReferences(token, memory.project.id),
      ])
      setCharacters(nextCharacters)
      setVisuals(nextVisuals)
      if (selectedId && !nextCharacters.some((character) => character.id === selectedId)) {
        setSelectedId('')
        setTab('gallery')
      }
    } catch (problem) { onError(messageFrom(problem)) }
  }
  useEffect(() => { void refresh() }, [memory.project.id, token])

  const selected = characters.find((character) => character.id === selectedId) ?? null
  useEffect(() => {
    if (!selected) { setDraft(null); return }
    const values = Object.fromEntries(profileFields.map(({ key }) => [key, selected[key] ?? ''])) as CharacterDraft
    setDraft({...values,development_status:selected.development_status||'developing'})
    setTitle(selected.title)
    setDescription(selected.description)
    setPortraitId(selected.portrait_reference_id ?? '')
  }, [selectedId, characters])

  const filtered = characters.filter((character) =>
    `${character.title} ${character.narrative_role} ${character.description} ${character.personality}`
      .toLowerCase().includes(query.toLowerCase()))
  const mapNodes: CharacterNode[] = filtered.map((character) => ({
    id: character.id,
    type: 'character',
    position: { x: character.x, y: character.y },
    data: { character, token, onOpen: (item) => { setSelectedId(item.id); setTab('profile') }, onError },
  }))
  const mapEdges: Edge[] = filtered.flatMap((character) => character.relationships
    .filter((relationship) => filtered.some((item) => item.id === relationship.id) && character.id < relationship.id)
    .map((relationship) => ({
      id: relationship.connection_id,
      source: character.id,
      target: relationship.id,
      label: relationship.relationship,
      type: 'smoothstep',
      animated: false,
      style: { stroke: '#b8aa91', strokeWidth: 1.5 },
      labelStyle: { fill: '#70695d', fontSize: 10 },
      labelBgStyle: { fill: '#f8f6f0', fillOpacity: .94 },
    })))

  async function addCharacter(event: React.FormEvent) {
    event.preventDefault()
    if (!newName.trim()) return
    setBusy(true)
    try {
      const idea = await api.createIdea(token, memory.project.id, {
        title: newName.trim(), description: newDescription.trim(), category: 'character',
        origin: 'user', source_recording_id: null,
      })
      await api.saveCharacterProfile(token, memory.project.id, idea.id, {})
      await refresh()
      setSelectedId(idea.id)
      setTab('profile')
      setNewName('')
      setNewDescription('')
      setCreateOpen(false)
      onNotice('Character added to your shared creative universe.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function saveProfile(event: React.FormEvent) {
    event.preventDefault()
    if (!selected || !draft || !title.trim()) return
    setBusy(true)
    try {
      await api.patchIdea(token, memory.project.id, selected.id, { title: title.trim(), description: description.trim() })
      await api.saveCharacterProfile(token, memory.project.id, selected.id, draft)
      const oldPortraitId = selected.portrait_reference_id
      if (oldPortraitId && oldPortraitId !== portraitId) {
        await api.unlinkVisualReference(token, memory.project.id, oldPortraitId, selected.id)
      }
      if (portraitId && portraitId !== oldPortraitId) {
        await api.addVisualReferenceLink(token, memory.project.id, portraitId, selected.id, 'portrait')
      }
      await refresh()
      onNotice('Character dossier saved. Its shared creative idea remains intact.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function connectCharacters(event: React.FormEvent) {
    event.preventDefault()
    if (!relationFrom || !relationTo || relationFrom === relationTo) return
    setBusy(true)
    try {
      await api.createConnection(token, memory.project.id, relationFrom, relationTo, relationLabel.trim() || 'related')
      await refresh()
      setRelationOpen(false)
      onNotice('Character relationship saved to the shared creative universe.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function autoArrange() {
    const arranged = filtered.map((character, index) => ({
      id: character.id,
      x: 90 + (index % 4) * 260,
      y: 80 + Math.floor(index / 4) * 205,
    }))
    try {
      await Promise.all(arranged.map((point) => api.patchIdea(token, memory.project.id, point.id, { x: point.x, y: point.y })))
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function createMapConnection(connection: Connection) {
    if (!connection.source || !connection.target) return
    try {
      await api.createConnection(token, memory.project.id, connection.source, connection.target, 'connected to')
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function saveEdgeLabel(event: React.FormEvent) {
    event.preventDefault()
    if (!activeEdge || !activeEdge.label.trim()) return
    try {
      await api.updateConnection(token, memory.project.id, activeEdge.id, activeEdge.label.trim())
      setActiveEdge(null)
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function deleteEdge() {
    if (!activeEdge) return
    try {
      await api.deleteConnection(token, memory.project.id, activeEdge.id)
      setActiveEdge(null)
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await mapRef.current?.requestFullscreen()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  const relatedScenes = selected ? memory.connections
    .filter((edge) => edge.source_id === selected.id || edge.target_id === selected.id)
    .map((edge) => memory.ideas.find((idea) => idea.id === (edge.source_id === selected.id ? edge.target_id : edge.source_id)))
    .filter((idea): idea is Memory['ideas'][number] => Boolean(idea && idea.category.toLowerCase() === 'scene')) : []
  const sourceRecording = selected?.source_recording_id
    ? memory.recordings.find((recording) => recording.id === selected.source_recording_id)
    : undefined

  return <div className="filmmaker-page character-page">
    <header className="workspace-heading">
      <div><span className="eyebrow">A CAST OF INNER WORLDS</span><h1>Character <em>universe.</em></h1><p>Build a living dossier for every character, connected to the thoughts and scenes that already belong to this project.</p></div>
      <button className="button primary" onClick={() => setCreateOpen(true)}><Plus size={15} /> New character</button>
    </header>
    <div className="workspace-toolbar character-toolbar">
      <div className="workspace-tabs" role="tablist" aria-label="Character views">
        <button className={tab === 'gallery' ? 'active' : ''} onClick={() => setTab('gallery')}><LayoutGrid size={14} /> Gallery</button>
        <button className={tab === 'map' ? 'active' : ''} onClick={() => setTab('map')}><UsersRound size={14} /> Relationship map</button>
        <button className={tab === 'profile' ? 'active' : ''} onClick={() => selected && setTab('profile')} disabled={!selected}><FileImage size={14} /> Dossier</button>
      </div>
      <label className="workspace-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a character…" aria-label="Search characters" /></label>
    </div>
    {tab === 'gallery' && <section className="character-gallery">
      {filtered.map((character, index) => <button key={character.id} className={`character-gallery-card character-gallery-card-${index % 3}`} onClick={() => { setSelectedId(character.id); setTab('profile') }}>
        <div className="character-gallery-portrait">
          <PortraitImage token={token} projectId={memory.project.id} referenceId={character.portrait_reference_id} alt={`Portrait reference for ${character.title}`} />
          {!character.portrait_reference_id && <span className="character-monogram">{character.title.slice(0, 1).toUpperCase()}</span>}
          <span className="portrait-caption">{character.narrative_role || 'CHARACTER STUDY'}</span>
        </div>
        <div className="character-gallery-copy"><span className="eyebrow">{character.development_status || 'IN DEVELOPMENT'}{character.age ? ` · ${character.age}` : ''}</span><h2>{character.title}</h2><p>{character.description || character.personality || 'A character waiting to be discovered.'}</p><small>{character.relationships.length} relationship{character.relationships.length === 1 ? '' : 's'} · {character.emotional_development ? 'Arc in progress' : 'Dossier in progress'}</small></div>
      </button>)}
      {!filtered.length && <BlankSlate icon={<UsersRound size={22} />} title={query ? 'No matching characters' : 'An ensemble takes shape'} copy={query ? 'Try another name, role, or characteristic.' : 'Create a character dossier to connect a person to the story, scenes, and visual references.'} action={!query ? <button className="button outline small" onClick={() => setCreateOpen(true)}><Plus size={13} /> Create a character</button> : undefined} />}
    </section>}
    {tab === 'map' && <section className="character-map-layout">
      <div className="character-map-panel" ref={mapRef}>
        <div className="canvas-toolbar"><span>{filtered.length} characters · Drag between nodes to connect</span><button className="button subtle small" onClick={() => void autoArrange()}><Sparkles size={13} /> Arrange</button><button className="button subtle small" onClick={() => void toggleFullscreen()}><Maximize2 size={13} /> Full screen</button><button className="button subtle small" onClick={() => setRelationOpen(true)}><Plus size={13} /> Relationship</button></div>
        {filtered.length ? <ReactFlow<CharacterNode, Edge>
          nodes={mapNodes} edges={mapEdges} nodeTypes={characterNodeTypes}
          onNodesChange={(changes) => {
            const positions = changes.flatMap((change) =>
              change.type === 'position' && change.position
                ? [{ id: change.id, position: change.position }]
                : [])
            if (positions.length) {
              const updates = new Map(positions.map((change) => [change.id, change.position]))
              setCharacters((current) => current.map((character) => updates.has(character.id)
                ? { ...character, x: updates.get(character.id)?.x ?? character.x, y: updates.get(character.id)?.y ?? character.y }
                : character))
            }
          }}
          onNodeDragStop={(_, node) => {
            void api.patchIdea(token, memory.project.id, node.id, node.position)
              .then(() => refresh()).catch((problem) => onError(messageFrom(problem)))
          }}
          onConnect={(connection) => void createMapConnection(connection)}
          onNodeClick={(_, node) => { setSelectedId(node.id); setTab('profile') }}
          onEdgeClick={(_, edge) => setActiveEdge({ id: edge.id, label: String(edge.label ?? 'related') })}
          fitView minZoom={0.25} maxZoom={1.5} proOptions={{ hideAttribution: true }}
        ><Background variant={BackgroundVariant.Dots} gap={24} size={1} color="#dcd5c9" /><MiniMap pannable zoomable nodeColor={() => '#dcd4c2'} /><Controls /></ReactFlow>
          : <BlankSlate icon={<UsersRound size={22} />} title="No characters in the map yet" copy="Create character ideas in the universe to begin connecting their relationships." />}
      </div>
      <aside className="character-map-notes"><span className="eyebrow">RELATIONSHIPS</span><h2>Every bond changes the story.</h2><p>Drag between character nodes, label family ties, friendship, rivalry, secrets, or anything else that shapes the ensemble.</p><div className="relationship-list">{filtered.flatMap((character) => character.relationships.filter((edge) => character.id < edge.id).map((edge) => <div key={edge.connection_id}><span>{character.title}</span><i>{edge.relationship}</i><span>{edge.title}</span></div>))}</div><p className="canvas-note">Character-to-character links are stored as the same labelled edges used by the Creative Universe.</p></aside>
    </section>}
    {tab === 'profile' && (selected && draft ? <section className="character-dossier">
      <header className="dossier-cover">
        <div className="dossier-portrait"><PortraitImage token={token} projectId={memory.project.id} referenceId={portraitId || null} alt={`Portrait reference for ${title}`} />{!portraitId && <span>{title.slice(0, 1).toUpperCase()}</span>}</div>
        <div className="dossier-heading"><button className="text-button" onClick={() => setTab('gallery')}><ArrowLeft size={13} /> Ensemble</button><input className="dossier-name-input" value={title} onChange={(event) => setTitle(event.target.value)} aria-label="Character name" /><span className="eyebrow">{draft.narrative_role || 'CHARACTER DOSSIER'} · {draft.development_status.toUpperCase()}</span><p>{description || 'An original idea at the heart of this story.'}</p><div className="dossier-image-picker"><label>Portrait / casting reference <ChevronDown size={13} /><select value={portraitId} onChange={(event) => setPortraitId(event.target.value)}><option value="">No portrait linked</option>{visuals.filter((visual) => visual.has_image).map((visual) => <option key={visual.id} value={visual.id}>{visual.title}</option>)}</select></label><span>Upload or link images in the Inspiration Board.</span></div></div>
      </header>
      <form className="dossier-form" onSubmit={(event) => void saveProfile(event)}>
        <section className="dossier-primary"><label className="dossier-field"><span>Short description</span><textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Who are they at first glance?" /></label>
          <div className="dossier-facts">{profileFields.map(({ key, label }) => <label className={`dossier-field ${['backstory', 'motivations', 'character_arc', 'internal_conflict', 'external_conflict', 'dialogue_notes', 'costume_notes', 'casting_notes'].includes(key) ? 'wide' : ''}`} key={key}><span>{label}</span><textarea rows={key === 'age' || key === 'narrative_role' ? 1 : 3} value={draft[key]} onChange={(event) => setDraft((current) => current ? { ...current, [key]: event.target.value } : current)} /></label>)}</div>
          <div className="dossier-form-footer"><span>Character notes are your original material and are not sent to AI.</span><button className="button primary" type="submit" disabled={busy}>{busy ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} Save dossier</button></div>
        </section>
        <aside className="dossier-aside">
          <div><span className="eyebrow">RELATIONSHIPS</span>{selected.relationships.length ? selected.relationships.map((relationship) => <button key={relationship.connection_id} className="dossier-link" onClick={() => { setSelectedId(relationship.id); setTab('profile') }}><span>{relationship.relationship}</span><strong>{relationship.title}</strong><ArrowUpRight size={13} /></button>) : <p className="dossier-empty-note">Use the relationship map to connect this character to others.</p>}</div>
          <Arc token={token} project={memory.project.id} id={selected.id}/><div><span className="eyebrow">ASSOCIATED SCENES</span>{relatedScenes.length ? relatedScenes.map((scene) => <div className="dossier-scene" key={scene.id}><Columns3 size={14} /><span>{scene.title}</span></div>) : <p className="dossier-empty-note">Link this character to scenes from the Story Corkboard.</p>}</div>
          {sourceRecording && <div><span className="eyebrow">ORIGINAL TRANSCRIPT</span><div className="dossier-transcript"><Mic size={13} /><p>{sourceRecording.transcript || 'The source recording is saved; no transcript has been added.'}</p></div></div>}
          <div><span className="eyebrow">VISUAL REFERENCES</span>{visuals.filter((visual) => visual.linked_ideas.some((idea) => idea.id === selected.id)).map((visual) => <button className="dossier-link" key={visual.id} onClick={() => onNotice(`Reference: ${visual.title}`)}><span>{visual.category}</span><strong>{visual.title}</strong><ArrowUpRight size={13} /></button>)}{!visuals.some((visual) => visual.linked_ideas.some((idea) => idea.id === selected.id)) && <p className="dossier-empty-note">Link image references to this character from the Inspiration Board.</p>}</div>
        </aside>
      </form>
    </section> : <BlankSlate icon={<UsersRound size={22} />} title="Choose a character dossier" copy="Select a character in the gallery, or create one to begin." action={<button className="button outline small" onClick={() => setTab('gallery')}>Open ensemble</button>} />)}
    {createOpen && <WorkspaceModal title="Create a character" onClose={() => setCreateOpen(false)}><form className="workspace-form" onSubmit={(event) => void addCharacter(event)}><label>Character name<input autoFocus value={newName} onChange={(event) => setNewName(event.target.value)} required maxLength={200} /></label><label>First impression<textarea rows={3} value={newDescription} onChange={(event) => setNewDescription(event.target.value)} /></label><div className="modal-actions"><button type="button" className="button subtle small" onClick={() => setCreateOpen(false)}>Cancel</button><button className="button primary small" disabled={busy}><Plus size={13} /> Create dossier</button></div></form></WorkspaceModal>}
    {relationOpen && <WorkspaceModal title="Map a character relationship" onClose={() => setRelationOpen(false)}><form className="workspace-form" onSubmit={(event) => void connectCharacters(event)}><label>First character<select value={relationFrom} onChange={(event) => setRelationFrom(event.target.value)} required><option value="">Choose a character</option>{characters.map((character) => <option key={character.id} value={character.id}>{character.title}</option>)}</select></label><label>Relationship<input value={relationLabel} onChange={(event) => setRelationLabel(event.target.value)} placeholder="family, rivalry, secret…" required /></label><label>Connected character<select value={relationTo} onChange={(event) => setRelationTo(event.target.value)} required><option value="">Choose a character</option>{characters.filter((character) => character.id !== relationFrom).map((character) => <option key={character.id} value={character.id}>{character.title}</option>)}</select></label><div className="modal-actions"><button type="button" className="button subtle small" onClick={() => setRelationOpen(false)}>Cancel</button><button className="button primary small" disabled={busy}>Save relationship</button></div></form></WorkspaceModal>}
    {activeEdge && <WorkspaceModal title="Edit relationship" onClose={() => setActiveEdge(null)}><form className="workspace-form" onSubmit={(event) => void saveEdgeLabel(event)}><label>Relationship label<input value={activeEdge.label} onChange={(event) => setActiveEdge((current) => current ? { ...current, label: event.target.value } : current)} required maxLength={80} /></label><div className="modal-actions"><button type="button" className="button danger small" onClick={() => void deleteEdge()}><Trash2 size={13} /> Remove</button><button className="button primary small">Save label</button></div></form></WorkspaceModal>}
  </div>
}

function SceneEditor({ materials, scene, documents, characters, onClose, onSave }: {
  materials: React.ReactNode
  scene: SceneCard | null
  documents: DocumentRecord[]
  characters: Memory['ideas']
  onClose: () => void
  onSave: (draft: SceneDraft, characterIds: string[]) => Promise<void>
}) {
  const [draft, setDraft] = useState<SceneDraft>(() => scene ? {
    title: scene.title, description: scene.description, act: scene.act, sequence: scene.sequence,
    location: scene.location, emotional_tone: scene.emotional_tone, conflict: scene.conflict,
    dramatic_purpose: scene.dramatic_purpose, estimated_minutes: scene.estimated_minutes,
    development_status: scene.development_status, screenplay_document_id: scene.screenplay_document_id,
  } : {
    title: '', description: '', act: 'Act I', sequence: '', location: '', emotional_tone: '',
    conflict: '', dramatic_purpose: '', estimated_minutes: 2, development_status: 'idea',
    screenplay_document_id: null,
  })
  const [characterIds, setCharacterIds] = useState(scene?.characters.map((character) => character.id) ?? [])
  const [customAct, setCustomAct] = useState(scene ? !structures.some((structure) => structure.acts.includes(scene.act)) : false)
  const [busy, setBusy] = useState(false)
  const fields: { key: keyof SceneDraft; label: string; multiline?: boolean }[] = [
    { key: 'description', label: 'Scene summary', multiline: true },
    { key: 'sequence', label: 'Sequence / grouping' },
    { key: 'location', label: 'Location' },
    { key: 'emotional_tone', label: 'Emotional tone' },
    { key: 'conflict', label: 'Conflict', multiline: true },
    { key: 'dramatic_purpose', label: 'Dramatic purpose', multiline: true },
  ]
  return <WorkspaceModal title={scene ? 'Edit scene card' : 'Add a story beat'} onClose={onClose}>
    <form className="workspace-form scene-edit-form" onSubmit={(event) => {
      event.preventDefault()
      setBusy(true)
      void onSave(draft, characterIds).finally(() => setBusy(false))
    }}>
      <label>Scene / beat title<input autoFocus value={draft.title} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} required maxLength={200} /></label>
      <div className="workspace-form-grid"><label>Act or episode<select value={customAct ? 'custom' : draft.act} onChange={(event) => { const custom = event.target.value === 'custom'; setCustomAct(custom); if (!custom) setDraft((current) => ({ ...current, act: event.target.value })) }}>{Array.from(new Set(structures.flatMap((structure) => structure.acts))).map((act) => <option key={act}>{act}</option>)}<option value="custom">Custom</option></select></label><label>Development status<select value={draft.development_status} onChange={(event) => setDraft((current) => ({ ...current, development_status: event.target.value }))}><option value="idea">Idea</option><option value="outlined">Outlined</option><option value="draft">Draft</option><option value="revised">Revised</option><option value="locked">Locked</option></select></label></div>
      {customAct && <label>Custom act / episode<input value={draft.act} onChange={(event) => setDraft((current) => ({ ...current, act: event.target.value }))} /></label>}
      <div className="workspace-form-grid">{fields.slice(1, 4).map(({ key, label }) => <label key={key}>{label}<input value={String(draft[key] ?? '')} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} /></label>)}</div>
      {fields.filter(({ key }) => ['description', 'conflict', 'dramatic_purpose'].includes(key)).map(({ key, label }) => <label key={key}>{label}<textarea rows={key === 'description' ? 3 : 2} value={String(draft[key] ?? '')} onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))} /></label>)}
      <div className="workspace-form-grid"><label>Estimated duration (minutes)<input type="number" min="0.1" max="300" step="0.5" value={draft.estimated_minutes} onChange={(event) => setDraft((current) => ({ ...current, estimated_minutes: Number(event.target.value) }))} /></label><label>Linked screenplay<select value={draft.screenplay_document_id ?? ''} onChange={(event) => setDraft((current) => ({ ...current, screenplay_document_id: event.target.value || null }))}><option value="">No document linked</option>{documents.map((document) => <option key={document.id} value={document.id}>{document.title}</option>)}</select></label></div>
      <fieldset className="scene-character-select"><legend>Characters in this scene</legend><div>{characters.filter((idea) => idea.category.toLowerCase() === 'character').map((character) => <label key={character.id}><input type="checkbox" checked={characterIds.includes(character.id)} onChange={(event) => setCharacterIds((current) => event.target.checked ? [...current, character.id] : current.filter((id) => id !== character.id))} />{character.title}</label>)}</div></fieldset>
      {materials}<p className="form-caution">Linking a screenplay document does not modify its text. Scene cards remain separate from your original screenplay.</p>
      <div className="modal-actions"><button type="button" className="button subtle small" onClick={onClose}>Cancel</button><button className="button primary small" disabled={busy || !draft.title.trim()}>{busy ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} Save scene card</button></div>
    </form>
  </WorkspaceModal>
}

export function StoryCorkboard({ memory, token, onError, onNotice,refreshProject,write }: {
  refreshProject:()=>Promise<void>
  write:(id:string|null)=>void
  memory: Memory
  token: string
  onError: (message: string) => void
  onNotice: (message: string) => void
}) {
  const [scenes, setScenes] = useState<SceneCard[]>([])
  const [settings, setSettings] = useState<StorySettings | null>(null)
  const [tab, setTab] = usePlace<'board' | 'timeline' | 'outline' | 'acts'>('board'+memory.project.id,'board')
  const [editing, setEditing] = useState<SceneCard | null | undefined>(undefined)
  const [dragged, setDragged] = useState('')
  const boardRef = useRef<HTMLDivElement>(null)

  async function refresh() {
    try {
      const [nextScenes, nextSettings] = await Promise.all([
        api.scenes(token, memory.project.id), api.storySettings(token, memory.project.id),
      ])
      setScenes(nextScenes)
      setSettings(nextSettings)
    } catch (problem) { onError(messageFrom(problem)) }
  }
  useEffect(() => { void refresh() }, [memory.project.id, token])
  const orderedScenes = [...scenes].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at))
  const [extra,addLane]=useState<string[]>([])
  const [cast,filterCast]=useState('')
  const [previous,undo]=useState<SceneCard>()
  const [stills,pictures]=useState<VisualReference[]>([])
  useEffect(()=>{api.visualReferences(token,memory.project.id).then(pictures).catch(e=>onError(String(e)))},[token,memory.project.id,onError,tab,editing])
  async function move(scene:SceneCard,act:string,revert=false){
    try{
      const changed=await api.updateScene(token,memory.project.id,scene.id,{act})
      setScenes(list=>list.map(i=>i.id===changed.id?changed:i))
      undo(revert?undefined:scene)
    }catch(e){onError(String(e))}
  }
  const baseActs = structures.find((structure) => structure.value === settings?.structure)?.acts ?? ['Act I', 'Act II', 'Act III']
  const orderedActs=Array.from(new Set([...baseActs,...orderedScenes.map(s=>s.act),...extra]))
  const canvasHeight = Math.max(570, ...scenes.map((scene) => scene.y + 250))

  async function saveScene(draft: SceneDraft, characterIds: string[]) {
    try {
      let saved: SceneCard
      if (editing) {
        saved = await api.updateScene(token, memory.project.id, editing.id, draft)
        const existingIds = editing.characters.map((character) => character.id)
        await Promise.all([
          ...characterIds.filter((id) => !existingIds.includes(id)).map((id) =>
            api.createConnection(token, memory.project.id, saved.id, id, 'features')),
          ...editing.characters.filter((character) => !characterIds.includes(character.id)).map((character) =>
            api.deleteConnection(token, memory.project.id, character.connection_id)),
        ])
      } else {
        saved = await api.createScene(token, memory.project.id, draft)
        await Promise.all(characterIds.map((id) =>
          api.createConnection(token, memory.project.id, saved.id, id, 'features')))
      }
      await refresh()
      await refreshProject()
      setEditing(undefined)
      onNotice(editing ? 'Scene card updated. Screenplay text was left untouched.' : 'Scene card saved to the shared story universe.')
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function duplicateScene(scene: SceneCard) {
    try {
      const created = await api.createScene(token, memory.project.id, {
        title: `${scene.title} — variation`, description: scene.description, act: scene.act,
        sequence: scene.sequence, location: scene.location, emotional_tone: scene.emotional_tone,
        conflict: scene.conflict, dramatic_purpose: scene.dramatic_purpose,
        estimated_minutes: scene.estimated_minutes, development_status: 'idea',
        screenplay_document_id: scene.screenplay_document_id,
      })
      await Promise.all(scene.characters.map((character) =>
        api.createConnection(token, memory.project.id, created.id, character.id, character.relationship)))
      await refresh()
      onNotice('A separate scene-card variation was created.')
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function deleteScene(scene: SceneCard) {
    if (!window.confirm(`Permanently remove the scene card “${scene.title}”? The linked screenplay text will not be changed.`)) return
    try {
      await api.deleteIdea(token, memory.project.id, scene.id)
      await refresh()
      onNotice('Scene card removed. Screenplay text remains unchanged.')
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function dropOnBoard(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const sceneId = event.dataTransfer.getData('text/pearl-scene') || dragged
    if (!sceneId || !boardRef.current) return
    const scene = scenes.find((item) => item.id === sceneId)
    if (!scene) return
    const rect = boardRef.current.getBoundingClientRect()
    try {
      await api.updateScene(token, memory.project.id, scene.id, {
        x: Math.max(0, Math.round(event.clientX - rect.left - 100)),
        y: Math.max(0, Math.round(event.clientY - rect.top - 42)),
        sort_order: Math.max(0, orderedScenes.findIndex((item) => item.id === scene.id)),
      })
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
    setDragged('')
  }

  async function saveStructure(structure: string) {
    if (!settings) return
    setSettings({ ...settings, structure })
    try {
      const saved = await api.saveStorySettings(token, memory.project.id, { structure, episode_label: settings.episode_label })
      setSettings(saved)
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await boardRef.current?.requestFullscreen()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  function SceneCardView({ scene, index, movable = false }: { scene: SceneCard; index: number; movable?: boolean }) {
    const still=stills.find(r=>r.has_image&&r.linked_ideas.some(i=>i.id===scene.id))
    return <article className={`scene-card scene-card-${index % 4} ${movable ? 'draggable' : ''}`}
      draggable={movable}
      style={movable ? { left: scene.x, top: scene.y } : undefined}
      onDragStart={(event) => { setDragged(scene.id); event.dataTransfer.setData('text/pearl-scene', scene.id); event.dataTransfer.effectAllowed = 'move' }}
      onDragEnd={() => setDragged('')}
      >
      <div className="scene-card-image">{still&&<PortraitImage token={token} projectId={memory.project.id} referenceId={still.id} alt={still.title}/>}<span className="scene-number">{String(index + 1).padStart(2, '0')}</span><span className={`scene-status status-${scene.development_status}`}>{scene.development_status}</span><span className="scene-image-glow" /></div>
      <div className="scene-card-copy"><div className="scene-card-kicker">{scene.act}{scene.sequence ? ` · ${scene.sequence}` : ''}</div><h3>{scene.title}</h3><p>{scene.description || 'Add a summary to capture the shape of the scene.'}</p><div className="scene-card-meta">{scene.location && <span>{scene.location}</span>}<span>{scene.estimated_minutes} min</span></div>
        <div className="scene-character-chips">{scene.characters.map((character) => <span key={character.id}>{character.title}</span>)}</div>
        <div className="scene-card-actions"><button className="text-button" onClick={() => setEditing(scene)}>Edit card</button><button className="small-icon-button" onClick={() => void duplicateScene(scene)} title="Duplicate scene"><Plus size={13} /></button><button className="small-icon-button danger-text" onClick={() => void deleteScene(scene)} title="Delete scene"><Trash2 size={13} /></button></div>
      </div>
    </article>
  }

  return <div className="filmmaker-page corkboard-page">
    <header className="workspace-heading">
      <div><span className="eyebrow">BEATS, SCENES, AND THE SPACE BETWEEN</span><h1>Story <em>corkboard.</em></h1><p>Arrange the story visually. Cards link to characters and drafts, but never silently rewrite your screenplay.</p></div>
      <button className="button primary" onClick={() => setEditing(null)}><Plus size={15} /> Add scene card</button>
    </header>
    <div className="corkboard-toolbar">
      <label className="structure-select"><span className="eyebrow">STRUCTURE</span><select value={settings?.structure ?? 'three-act'} onChange={(event) => void saveStructure(event.target.value)}>{structures.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      {(settings?.structure === 'episode' || settings?.structure === 'tv-season') && <label className="episode-label"><span className="eyebrow">EPISODE / SEASON</span><input value={settings?.episode_label ?? ''} placeholder="Optional label" onChange={(event) => settings && setSettings({ ...settings, episode_label: event.target.value })} onBlur={() => settings && void api.saveStorySettings(token, memory.project.id, { structure: settings.structure, episode_label: settings.episode_label }).catch((problem) => onError(messageFrom(problem)))} /></label>}
      <div className="workspace-tabs"><button className={tab === 'board' ? 'active' : ''} onClick={() => setTab('board')}><Columns3 size={14} /> Visual board</button><button className={tab==='acts'?'active':''} onClick={()=>setTab('acts')}>Acts &amp; episodes</button><button className={tab === 'timeline' ? 'active' : ''} onClick={() => setTab('timeline')}><Activity size={14} /> Timeline</button><button className={tab === 'outline' ? 'active' : ''} onClick={() => setTab('outline')}><FileImage size={14} /> Outline</button></div>
      {tab==='board'&&<button className="button subtle small canvas-fullscreen" onClick={() => void toggleFullscreen()}><Maximize2 size={13} /> Full screen</button>}
    </div>
    {tab==='acts'&&<>
    <div className="link-controls">
    <select aria-label="Filter by appearance" value={cast} onChange={e=>filterCast(e.target.value)}><option value="">All characters</option>{memory.ideas.filter(i=>i.category==='character').map(i=><option key={i.id} value={i.id}>{i.title}</option>)}</select>
    <button onClick={()=>{const name=prompt('Act or episode name')?.trim().slice(0,80);if(name)addLane([...extra,name])}}>＋ Act or episode</button>
    {previous&&<button onClick={()=>void move(previous,previous.act,true)}>Undo move</button>}
    <button onClick={()=>write(null)}>Screenplay →</button></div>
    <div className="act-grid">{orderedActs.map(act=>{
     const list=orderedScenes.filter(s=>s.act===act&&(!cast||s.characters.some(c=>c.id===cast)))
     return <section key={act} onDragOver={e=>e.preventDefault()} onDrop={e=>{
       e.preventDefault();const scene=scenes.find(s=>s.id===e.dataTransfer.getData('text/scene'))
       if(scene&&scene.act!==act)void move(scene,act)
     }}><header><strong>{act}</strong><small>{list.reduce((v,s)=>v+s.estimated_minutes,0)} min</small></header>
     {!list.length&&<p>Drop a scene here</p>}
     {list.map(s=>{
       const still=stills.find(r=>r.has_image&&r.linked_ideas.some(i=>i.id===s.id))
       return <article key={s.id} draggable onDragStart={e=>e.dataTransfer.setData('text/scene',s.id)}>
       {still&&<PortraitImage token={token} projectId={memory.project.id} referenceId={still.id} alt={still.title}/>}
       <small>{s.emotional_tone||'Tone open'} · {s.estimated_minutes} min</small>
       <button className="beat" onClick={()=>setEditing(s)}>{s.title}</button><p>{s.description}</p>
       <small>{s.characters.map(c=>c.title).join(' · ')}</small>
       <select aria-label={'Move '+s.title} value={s.act} onChange={e=>void move(s,e.target.value)}>{orderedActs.map(a=><option key={a}>{a}</option>)}</select>
       {s.screenplay_document_id&&<button className="text-button" onClick={()=>write(s.screenplay_document_id)}>Open draft →</button>}</article>
     })}</section>
    })}</div></>}
    {tab === 'board' && <div className="story-canvas" ref={boardRef} style={{ minHeight: canvasHeight }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => void dropOnBoard(event)}>
      {orderedScenes.map((scene, index) => <SceneCardView key={scene.id} scene={scene} index={index} movable />)}
      {!orderedScenes.length && <BlankSlate icon={<Columns3 size={22} />} title="A blank board, full of possibility" copy="Create your first scene card. Choose a story structure, add beats, and move them around the canvas." action={<button className="button outline small" onClick={() => setEditing(null)}><Plus size={13} /> Create the first scene</button>} />}
    </div>}
    {tab === 'timeline' && <div className="scene-timeline">
      {orderedScenes.length ? orderedScenes.map((scene, index) => <div className="scene-timeline-item" key={scene.id}><div className="scene-timeline-marker">{String(index + 1).padStart(2, '0')}</div><div className="scene-timeline-connector" /><div className="scene-timeline-copy"><small>{scene.emotional_tone} · {scene.characters.map(c=>c.title).join(", ")}</small><span className="eyebrow">{scene.act} · {scene.estimated_minutes} MIN</span><h3>{scene.title}</h3><p>{scene.description || 'No scene summary yet.'}</p><button className="text-button" onClick={() => setEditing(scene)}>Edit details <ArrowUpRight size={12} /></button></div></div>) : <BlankSlate icon={<Activity size={22} />} title="The chronology begins with a beat" copy="Add scene cards to shape a story timeline." />}
    </div>}
    {tab === 'outline' && <div className="scene-outline">
      {orderedActs.map((act) => {
        const actScenes = orderedScenes.filter((scene) => scene.act === act)
        return <section className="scene-outline-act" key={act}><header><span className="eyebrow">{act}</span><span>{actScenes.length} beat{actScenes.length === 1 ? '' : 's'}</span></header>{actScenes.length ? <ol>{actScenes.map((scene) => <li key={scene.id}><button onClick={() => setEditing(scene)}><span>{scene.title}</span><small>{scene.location || scene.emotional_tone || 'Scene in progress'}</small></button></li>)}</ol> : <p>No beats assigned to this act yet.</p>}</section>
      })}
      {!orderedScenes.length && <BlankSlate icon={<FileImage size={22} />} title="Your structured outline" copy="Scene cards will appear in their act or episode groups here." />}
    </div>}
    {editing !== undefined && <SceneEditor materials={editing?<Materials memory={memory} token={token} scene={editing} refresh={refreshProject}/>:null} scene={editing} documents={memory.documents} characters={memory.ideas} onClose={() => setEditing(undefined)} onSave={saveScene} />}
  </div>
}

function isPinterestUrl(value: string) {
  try {
    const parsed = new URL(value)
    return ['www.pinterest.com', 'pinterest.com', 'pin.it'].includes(parsed.hostname.toLowerCase())
      && ['http:', 'https:'].includes(parsed.protocol)
  } catch { return false }
}

function PinterestPreview({ url }: { url: string }) {
  useEffect(() => {
    const scriptId = 'pearl-pinterest-widget-script'
    const render = () => window.PinUtils?.build()
    let script = document.getElementById(scriptId) as HTMLScriptElement | null
    if (!script) {
      script = document.createElement('script')
      script.id = scriptId
      script.async = true
      script.defer = true
      script.src = 'https://assets.pinterest.com/js/pinit.js'
      script.onload = render
      document.body.appendChild(script)
    } else if (window.PinUtils) render()
    else script.addEventListener('load', render, { once: true })
    return () => script?.removeEventListener('load', render)
  }, [url])
  const parsed = new URL(url)
  const widgetType = /\/pin\/\d+/i.test(parsed.pathname) ? 'embedPin' : 'embedBoard'
  return <div className="pinterest-embed-frame"><p>Official Pinterest embed. Loading this preview contacts Pinterest.</p><a href={url} data-pin-do={widgetType} data-pin-board-width="600" data-pin-scale-height="400" data-pin-scale-width="120">Open this Pinterest reference</a></div>
}

function VisualReferenceImage({ token, projectId, reference, onError }: {
  token: string
  projectId: string
  reference: VisualReference
  onError: (message: string) => void
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    let currentUrl = ''
    if (!reference.has_image) { setUrl(''); return }
    api.visualReferenceImage(token, projectId, reference.id).then((value) => {
      currentUrl = value
      if (active) setUrl(value)
      else URL.revokeObjectURL(value)
    }).catch((problem) => {
      if (active && (!(problem instanceof ApiError) || problem.status !== 404)) onError(messageFrom(problem))
    })
    return () => { active = false; if (currentUrl) URL.revokeObjectURL(currentUrl) }
  }, [projectId, reference.has_image, reference.id, token])
  return url ? <img src={url} alt={reference.title} loading="lazy" /> : <div className="visual-image-placeholder"><Images size={20} /><span>{reference.source_url ? 'Source link saved' : 'No image attached'}</span></div>
}

export function VisualInspiration({ memory, token, onError, onNotice }: {
  memory: Memory
  token: string
  onError: (message: string) => void
  onNotice: (message: string) => void
}) {
  const [collections, setCollections] = useState<VisualCollection[]>([])
  const [references, setReferences] = useState<VisualReference[]>([])
  const [collectionId, setCollectionId] = usePlace<string>('collection'+memory.project.id,'all')
  const [viewMode, setViewMode] = usePlace<'gallery' | 'canvas'>('visual'+memory.project.id,'gallery')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [selectedId, setSelectedId] = useState('')
  const [createOpen, setCreateOpen] = useState(false)
  const [collectionOpen, setCollectionOpen] = useState(false)
  const [showReel,reel]=useState(false)
  const [frame,advance]=useState(0)
  const [pinterestSearch, setPinterestSearch] = useState('')
  const [title, setTitle] = useState('')
  const [sourceUrl, setSourceUrl] = useState('')
  const [description, setDescription] = useState('')
  const [creator, setCreator] = useState('')
  const [attribution, setAttribution] = useState('')
  const [tags, setTags] = useState('')
  const [refCategory, setRefCategory] = useState('cinematography')
  const [collectionTitle, setCollectionTitle] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [linkedIdeaIds, setLinkedIdeaIds] = useState<string[]>([])
  const [relation, setRelation] = useState('reference')
  const [previewId, setPreviewId] = useState('')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  async function refresh() {
    try {
      const [nextCollections, nextReferences] = await Promise.all([
        api.visualCollections(token, memory.project.id),
        api.visualReferences(token, memory.project.id),
      ])
      setCollections(nextCollections)
      if(!nextCollections.some(c=>c.id===collectionId))setCollectionId("all")
      setReferences(nextReferences)
      if (selectedId && !nextReferences.some((item) => item.id === selectedId)) setSelectedId('')
    } catch (problem) { onError(messageFrom(problem)) }
  }
  useEffect(() => { void refresh() }, [memory.project.id, token])
  useEffect(() => {
    const collection = collections.find((item) => item.id === collectionId)
    if (collection) setViewMode(collection.view_mode)
  }, [collectionId, collections])
  const selected = references.find((item) => item.id === selectedId) ?? null
  const visible = references.filter((item) =>
    (collectionId === 'all' || item.collection_id === collectionId)
    && (category === 'all' || item.category.toLowerCase() === category)
    && `${item.title} ${item.description} ${item.category} ${item.tags} ${item.creator}`.toLowerCase().includes(query.toLowerCase()))
  const photos=visible.filter(r=>r.has_image)
  const photo=photos[frame%photos.length]
  useEffect(()=>{
    if(!showReel||!photos.length)return
    function key(e:KeyboardEvent){
      if(e.key==='ArrowRight')advance(i=>(i+1)%photos.length)
      if(e.key==='ArrowLeft')advance(i=>(i+photos.length-1)%photos.length)
      if(e.key==='Escape')reel(false)
    }
    window.addEventListener('keydown',key)
    return()=>window.removeEventListener('keydown',key)
  },[showReel,photos.length])
  const categories = Array.from(new Set(references.map((item) => item.category.toLowerCase()))).sort()

  async function saveCollection(event: React.FormEvent) {
    event.preventDefault()
    if (!collectionTitle.trim()) return
    setBusy(true)
    try {
      const created = await api.createVisualCollection(token, memory.project.id, collectionTitle.trim(), '', viewMode)
      await refresh()
      setCollectionId(created.id)
      setCollectionOpen(false)
      setCollectionTitle('')
      onNotice('Moodboard collection created.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function uploadFile(nextFile: File) {
    const nextTitle = title.trim() || nextFile.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ')
    setBusy(true)
    try {
      const saved = await api.uploadVisualReference(token, memory.project.id, nextFile, {
        title: nextTitle,
        description,
        category: refCategory,
        source_url: sourceUrl,
        creator,
        attribution,
        tags,
        ...(collectionId !== 'all' ? { collection_id: collectionId } : {}),
      })
      await refresh()
      setSelectedId(saved.id)
      setCreateOpen(false)
      setTitle('')
      setDescription('')
      setSourceUrl('')
      setCreator('')
      setAttribution('')
      setTags('')
      setFile(null)
      onNotice('Original image saved privately to this project.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function saveExternalReference(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim() || !sourceUrl.trim()) return
    setBusy(true)
    try {
      const details = {
        title: title.trim(), description, category: refCategory, source_url: sourceUrl.trim(),
        creator, attribution, tags, ...(collectionId !== 'all' ? { collection_id: collectionId } : {}),
      }
      const saved = isPinterestUrl(sourceUrl)
        ? await api.importPinterestReference(token, memory.project.id, details)
        : await api.createVisualReference(token, memory.project.id, details)
      await refresh()
      setSelectedId(saved.id)
      setCreateOpen(false)
      setTitle('')
      setDescription('')
      setSourceUrl('')
      setCreator('')
      setAttribution('')
      setTags('')
      onNotice(isPinterestUrl(saved.source_url) ? 'Pinterest source link saved without scraping.' : 'Source reference saved.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function saveDetails(event: React.FormEvent) {
    event.preventDefault()
    if (!selected) return
    setBusy(true)
    try {
      await api.updateVisualReference(token, memory.project.id, selected.id, {
        title: selected.title, description: selected.description, category: selected.category,
        source_url: selected.source_url, creator: selected.creator, attribution: selected.attribution,
        tags: selected.tags, collection_id: selected.collection_id,
      })
      await api.linkVisualReference(token, memory.project.id, selected.id, linkedIdeaIds, relation)
      await refresh()
      onNotice('Visual reference details and links saved.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function updatePosition(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault()
    const referenceId = event.dataTransfer.getData('text/pearl-reference')
    if (!referenceId) return
    const reference = references.find((item) => item.id === referenceId)
    if (!reference) return
    const rect = event.currentTarget.getBoundingClientRect()
    try {
      await api.updateVisualReference(token, memory.project.id, referenceId, {
        x: Math.max(0, Math.round(event.clientX - rect.left - 100)),
        y: Math.max(0, Math.round(event.clientY - rect.top - 50)),
      })
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    if (event.dataTransfer.files.length) {
      event.preventDefault()
      const dropped = event.dataTransfer.files[0]
      if (dropped) { setFile(dropped); setTitle(dropped.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, '')); setCreateOpen(true) }
      return
    }
    if (viewMode === 'canvas') await updatePosition(event)
  }

  async function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    const pasted = Array.from(event.clipboardData.files).find((item) => item.type.startsWith('image/'))
    if (!pasted) return
    event.preventDefault()
    setFile(pasted)
    setTitle(pasted.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ''))
    setCreateOpen(true)
  }

  async function changeView(nextMode: 'gallery' | 'canvas') {
    setViewMode(nextMode)
    const collection = collections.find((item) => item.id === collectionId)
    if (!collection) return
    try {
      const saved = await api.updateVisualCollection(token, memory.project.id, collection.id, { view_mode: nextMode })
      setCollections((current) => current.map((item) => item.id === saved.id ? saved : item))
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function deleteReference() {
    if (!selected || !window.confirm(`Delete “${selected.title}” and its private image from this project?`)) return
    try {
      await api.deleteVisualReference(token, memory.project.id, selected.id)
      setPreviewId('')
      await refresh()
      onNotice('Visual reference and its private image deleted.')
    } catch (problem) { onError(messageFrom(problem)) }
  }

  function launchPinterestSearch(event: React.FormEvent) {
    event.preventDefault()
    const term = pinterestSearch.trim()
    if (!term) return
    window.open(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(term)}`, '_blank', 'noopener,noreferrer')
  }

  return <div className="filmmaker-page inspiration-page">
    <header className="workspace-heading">
      <div><span className="eyebrow">IMAGES, LIGHT, TEXTURE, AND FEELING</span><h1>Inspiration <em>board.</em></h1><p>A visual research library for this project. Save a source, preserve attribution, and connect references to the ideas they inform.</p></div>
      <button className="button primary" onClick={() => { setFile(null); setCreateOpen(true) }}><Plus size={15} /> Save a reference</button>
    </header>
    {showReel&&photo&&<div className="lightbox" role="dialog" aria-modal="true" aria-label="Reference screening">
      <header><span>{frame+1} / {photos.length} · {photo.title}</span><button autoFocus onClick={()=>reel(false)}>Close <X size={15}/></button></header>
      <VisualReferenceImage key={photo.id} reference={photo} projectId={memory.project.id} token={token} onError={onError}/>
      <footer><button disabled={photos.length===1} onClick={()=>advance((frame+photos.length-1)%photos.length)}>← Previous</button>
      <Palette token={token} project={memory.project.id} item={photo}/>
      <button disabled={photos.length===1} onClick={()=>advance((frame+1)%photos.length)}>Next →</button></footer>
    </div>}
    <section className="pinterest-discover">
      <div className="pinterest-brand-mark">P</div><div className="pinterest-discover-copy"><span className="eyebrow">DISCOVER, THEN BRING BACK A SOURCE</span><strong>Search Pinterest in its own tab</strong><small>Paste a Pin or board link to keep it with your film.</small></div>
      <form onSubmit={launchPinterestSearch}><input value={pinterestSearch} onChange={(event) => setPinterestSearch(event.target.value)} placeholder="e.g. 1970s Rome interiors" aria-label="Pinterest search" /><button className="button dark-ink" type="submit" disabled={!pinterestSearch.trim()}>Search Pinterest <ExternalLink size={13} /></button></form>
    </section>
    <div className="inspiration-controls">
      <div className="inspiration-collection-select"><span className="eyebrow">COLLECTION</span><select value={collectionId} onChange={(event) => setCollectionId(event.target.value)}><option value="all">All references</option>{collections.map((item) => <option key={item.id} value={item.id}>{item.title} · {item.reference_count ?? 0}</option>)}</select><button className="small-icon-button" onClick={() => setCollectionOpen(true)} title="Create moodboard collection"><Plus size={15} /></button></div>
      <label className="workspace-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search visual research…" /></label>
      <select className="inspiration-category-select" value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select>
      {photos.length>0&&<button className="button outline" onClick={()=>{advance(0);reel(true)}}><Maximize2 size={15}/>Screening view</button>}<div className="workspace-tabs inspiration-view-tabs"><button className={viewMode === 'gallery' ? 'active' : ''} onClick={() => void changeView('gallery')}><Images size={14} /> Gallery</button><button className={viewMode === 'canvas' ? 'active' : ''} onClick={() => void changeView('canvas')}><Focus size={14} /> Moodboard</button></div>
    </div>
    <p className="inspiration-drop-hint"><FileImage size={13} /> Drop an image, or paste one while this board is focused. JPEG, PNG, and WebP files are kept in private project storage.</p>
    <div className={`visual-board ${viewMode === 'canvas' ? 'moodboard-canvas' : 'visual-masonry'}`}
      onDragOver={(event) => event.preventDefault()} onDrop={(event) => void handleDrop(event)} onPaste={(event) => void handlePaste(event)} tabIndex={0} aria-label="Visual inspiration board">
      {visible.map((reference, index) => <article key={reference.id} className={`visual-reference-card visual-reference-${index % 4} ${selectedId === reference.id ? 'selected' : ''}`}
        tabIndex={0} role="button" onKeyDown={event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();event.currentTarget.click()}}}
        draggable={viewMode === 'canvas'} style={viewMode === 'canvas' ? { left: reference.x, top: reference.y } : undefined}
        onDragStart={(event) => event.dataTransfer.setData('text/pearl-reference', reference.id)}
        onClick={() => { setSelectedId(reference.id); setLinkedIdeaIds(reference.linked_ideas.map((idea) => idea.id)); setRelation(reference.linked_ideas[0]?.relation ?? 'reference') }}>
        <div className="visual-reference-image"><VisualReferenceImage token={token} projectId={memory.project.id} reference={reference} onError={onError} /><span className="visual-category-tag">{reference.category}</span></div>
        <div className="visual-reference-copy"><h3>{reference.title}</h3>{reference.description && <p>{reference.description}</p>}<div><span>{reference.creator || reference.collection_title || 'Project reference'}</span>{reference.source_url && <ExternalLink size={12} />}</div></div>
      </article>)}
      {!visible.length && <BlankSlate icon={<Images size={22} />} title={references.length ? 'No matching references' : 'A board before the image'} copy={references.length ? 'Adjust your search or category filters.' : 'Save an image, import a Pin URL, or add a source link. Your project will become a visual research space.'} action={!references.length ? <button className="button outline small" onClick={() => setCreateOpen(true)}><Plus size={13} /> Add the first reference</button> : undefined} />}
    </div>
    <aside className="visual-board-footnote"><span>PEARL stores uploaded files privately; external links remain linked to their original source.</span><button onClick={() => setCreateOpen(true)}>Add image or source <Plus size={13} /></button></aside>
    {selected && <WorkspaceModal title="Reference details" onClose={() => { setSelectedId(''); setPreviewId('') }}><form className="workspace-form reference-inspector-form" onSubmit={(event) => void saveDetails(event)}>{selected.has_image&&<Palette token={token} project={memory.project.id} item={selected}/>}
      <label>Title<input value={selected.title} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, title: event.target.value } : item))} required /></label>
      <label>Category<select value={selected.category} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, category: event.target.value } : item))}>{visualCategories.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Notes<textarea rows={3} value={selected.description} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, description: event.target.value } : item))} /></label>
      <div className="workspace-form-grid"><label>Creator<input value={selected.creator} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, creator: event.target.value } : item))} /></label><label>Attribution<input value={selected.attribution} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, attribution: event.target.value } : item))} /></label></div>
      <label>Original source URL<input type="url" value={selected.source_url} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, source_url: event.target.value } : item))} /></label>
      <label>Tags<input value={selected.tags} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, tags: event.target.value } : item))} placeholder="night, 35mm, warm haze" /></label>
      <label>Collection<select value={selected.collection_id ?? ''} onChange={(event) => setReferences((current) => current.map((item) => item.id === selected.id ? { ...item, collection_id: event.target.value || null } : item))}><option value="">Uncollected</option>{collections.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      <fieldset className="scene-character-select"><legend>Connected story material</legend><div>{memory.ideas.map((idea) => <label key={idea.id}><input type="checkbox" checked={linkedIdeaIds.includes(idea.id)} onChange={(event) => setLinkedIdeaIds((current) => event.target.checked ? [...current, idea.id] : current.filter((id) => id !== idea.id))} />{idea.title} <small>{idea.category}</small></label>)}</div></fieldset>
      {linkedIdeaIds.length > 0 && <label>Relationship label<input value={relation} onChange={(event) => setRelation(event.target.value)} maxLength={80} /></label>}
      {selected.source_url && isPinterestUrl(selected.source_url) && <div className="pinterest-source-actions"><a className="text-button" href={selected.source_url} target="_blank" rel="noreferrer">Open original source <ExternalLink size={12} /></a><button type="button" className="button outline small" onClick={() => setPreviewId(previewId === selected.id ? '' : selected.id)}>Preview official Pinterest embed</button></div>}
      {previewId === selected.id && <PinterestPreview url={selected.source_url} />}
      <div className="modal-actions"><button type="button" className="button danger small" onClick={() => void deleteReference()}><Trash2 size={13} /> Delete reference</button><button className="button primary small" disabled={busy}>{busy ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} Save changes</button></div>
    </form></WorkspaceModal>}
    {createOpen && <WorkspaceModal title="Add a visual reference" onClose={() => setCreateOpen(false)}><form className="workspace-form" onSubmit={(event) => { event.preventDefault(); if (file) void uploadFile(file); else void saveExternalReference(event) }}>
      <label>Title<input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
      <label>Category<select value={refCategory} onChange={(event) => setRefCategory(event.target.value)}>{visualCategories.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Image upload<input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} /><small>Only upload images you have permission to use. Max 10 MB.</small></label>
      <label>Or source URL<input type="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="Pinterest Pin, board, or another source" /></label>
      <label>Notes<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <div className="workspace-form-grid"><label>Creator<input value={creator} onChange={(event) => setCreator(event.target.value)} /></label><label>Attribution<input value={attribution} onChange={(event) => setAttribution(event.target.value)} /></label></div>
      <label>Tags<input value={tags} onChange={(event) => setTags(event.target.value)} placeholder="35mm, dusk, texture" /></label>
      <p className="form-caution">{isPinterestUrl(sourceUrl) ? 'Pinterest URL will be saved as a source link; PEARL will not download or scrape its image.' : 'External sources open at their original site. PEARL never fetches external images.'}</p>
      <div className="modal-actions"><button type="button" className="button subtle small" onClick={() => setCreateOpen(false)}>Cancel</button><button className="button primary small" disabled={busy || (!file && !sourceUrl.trim())}>{busy ? <LoaderCircle size={13} className="spin" /> : <Plus size={13} />} Save reference</button></div>
    </form></WorkspaceModal>}
    {collectionOpen && <WorkspaceModal title="Create a visual collection" onClose={() => setCollectionOpen(false)}><form className="workspace-form" onSubmit={(event) => void saveCollection(event)}><label>Collection name<input autoFocus value={collectionTitle} onChange={(event) => setCollectionTitle(event.target.value)} required /></label><label>Starting layout<select value={viewMode} onChange={(event) => setViewMode(event.target.value as 'gallery' | 'canvas')}><option value="gallery">Masonry gallery</option><option value="canvas">Freeform moodboard</option></select></label><div className="modal-actions"><button type="button" className="button subtle small" onClick={() => setCollectionOpen(false)}>Cancel</button><button className="button primary small" disabled={busy}>Create collection</button></div></form></WorkspaceModal>}
  </div>
}

function VoiceArchiveEntry({ item, token, onError, onSelectProject }: {
  item: VoiceArchiveItem
  token: string
  onError: (message: string) => void
  onSelectProject: (projectId: string) => void
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    let currentUrl = ''
    const load = item.source_type === 'inbox'
      ? api.inboxRecordingAudio(token, item.id)
      : api.recordingAudio(token, item.id)
    load.then((value) => {
      currentUrl = value
      if (active) setUrl(value)
      else URL.revokeObjectURL(value)
    }).catch((problem) => active && onError(messageFrom(problem)))
    return () => { active = false; if (currentUrl) URL.revokeObjectURL(currentUrl) }
  }, [item.id, item.source_type, token])
  return <article className="voice-archive-entry"><div className="voice-archive-icon"><Mic size={16} /></div><div className="voice-archive-main"><div className="voice-archive-meta"><span className="eyebrow">{item.project_name}</span><time>{new Date(item.created_at).toLocaleString()}</time></div><h3>{item.filename}</h3>{url && <audio controls src={url} />}{item.transcript && <p>{item.transcript}</p>}<div className="voice-archive-footer"><span>{item.transcription_status.replace(/_/g, ' ')}</span>{item.source_type === 'project' && item.project_id && <button className="text-button" onClick={() => onSelectProject(item.project_id!)}>Open project <ArrowUpRight size={12} /></button>}</div></div></article>
}

export function VoiceArchive({ token, onError, onSelectProject }: {
  token: string
  onError: (message: string) => void
  onSelectProject: (projectId: string) => void
}) {
  const [items, setItems] = useState<VoiceArchiveItem[]>([])
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(true)
  useEffect(() => {
    let active = true
    api.voiceArchive(token).then((result) => active && setItems(result)).catch((problem) => active && onError(messageFrom(problem))).finally(() => active && setBusy(false))
    return () => { active = false }
  }, [token])
  const filtered = items.filter((item) => `${item.filename} ${item.transcript} ${item.project_name}`.toLowerCase().includes(query.toLowerCase()))
  return <div className="filmmaker-page voice-archive-page"><header className="workspace-heading"><div><span className="eyebrow">THE ORIGINAL VOICE OF THE STORY</span><h1>Voice <em>archive.</em></h1><p>Listen across project recordings and inbox captures. The source audio remains separate from any transcript.</p></div><label className="workspace-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a recording or transcript…" /></label></header>
    <div className="voice-archive-list">{busy ? <div className="empty-loading"><LoaderCircle className="spin" /> Loading private recordings…</div> : filtered.length ? filtered.map((item) => <VoiceArchiveEntry key={`${item.source_type}-${item.id}`} item={item} token={token} onError={onError} onSelectProject={onSelectProject} />) : <BlankSlate icon={<Mic size={22} />} title={query ? 'No recordings match that search' : 'No voice notes yet'} copy={query ? 'Try a different title, transcript word, or project.' : 'Project audio and inbox captures will gather here when you record or upload them.'} />}</div>
  </div>
}

declare global {
  interface Window {
    PinUtils?: { build: () => void }
  }
}
