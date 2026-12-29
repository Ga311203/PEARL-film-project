import {useLinker,MapHelp,GuideBlank,travel} from './Universe'
import {List, Scan, SlidersHorizontal, Network, ArrowRight, Pencil, Unlink, LocateFixed} from 'lucide-react'
import {Studio,Bin,drag,Sheet} from './Workspace'
import {Portals,ProjectStyle,LiveTimeline} from './Home'
import {Writer,sceneText} from './Writer'
import {Tools,usePlace,suggest} from './StudioTools'
import {
  LogOut, Activity, ArrowDownToLine, AudioLines, BookOpen, Check, ChevronDown, CircleHelp,
  Clapperboard, Columns3, FileText, Film, Focus, Headphones, Images, LayoutGrid, Lightbulb, Link2, LoaderCircle, LockKeyhole,
  Map, Maximize2, Menu, Mic, Minimize2, Moon, MoreHorizontal, Plus, Redo2, Search, Send, UsersRound,
  Settings as SettingsIcon, Sparkles, Sun, Undo2, Upload, WandSparkles, X, MapPin, Camera, Grid3x3,
} from 'lucide-react'
import {
  Background, BackgroundVariant, Controls, MiniMap, ReactFlow,
  type ReactFlowInstance, type Edge, type Node, type NodeProps,
  Handle, Position, applyEdgeChanges, applyNodeChanges,
} from '@xyflow/react'
import { lazy,Suspense,useLayoutEffect,useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ApiError, api, type DocumentVersion, type GlobalMemory, type Idea, type InboxItem, type Memory, type Project, type Recording, type SearchResults, type Settings, type TimelineEvent, type VisualReference } from './api'
const FilmLab=lazy(()=>import('./Visual').then(m=>({default:m.FilmLab})))
const CharacterUniverse=lazy(()=>import('./workspaces').then(m=>({default:m.CharacterUniverse})))
const StoryCorkboard=lazy(()=>import('./workspaces').then(m=>({default:m.StoryCorkboard})))
const VisualInspiration=lazy(()=>import('./workspaces').then(m=>({default:m.VisualInspiration})))
const VoiceArchive=lazy(()=>import('./workspaces').then(m=>({default:m.VoiceArchive})))
const ProductionPage=lazy(()=>import('./pages').then(m=>({default:m.ProductionPage})))

type View = 'lab' | 'home' | 'projects' | 'map' | 'partner' | 'writing' | 'inbox' | 'global' | 'timeline' | 'voice' | 'characters' | 'corkboard' | 'inspiration' | 'locations' | 'cinematography' | 'storyboards'
type IdeaNodeData = { idea: Idea; count:number; onOpen: (idea: Idea) => void }
type IdeaNode = Node<IdeaNodeData, 'idea'>
type MapPerspective = 'universe' | 'characters' | 'narrative' | 'timeline' | 'themes' | 'locations' | 'visual' | 'unfinished'
type PositionSnapshot = Record<string, { x: number; y: number }>

const mapPerspectives: { id: MapPerspective; label: string }[] = [
  { id: 'universe', label: 'Creative universe' },
  { id: 'characters', label: 'Characters' },
  { id: 'narrative', label: 'Narrative' },
  { id: 'timeline', label: 'Timeline' },
  { id: 'themes', label: 'Themes' },
  { id: 'locations', label: 'Locations' },
  { id: 'visual', label: 'Visuals' },
  { id: 'unfinished', label: 'Unfinished' },
]

const categoryColors: Record<string, string> = {
  character: 'lavender',
  scene: 'sage',
  theme: 'rose',
  dialogue: 'gold',
  'voice note': 'blue',
  thought: 'pearl',
}

function messageFrom(error: unknown) {
  return error instanceof Error ? error.message : 'Something unexpected happened.'
}

function IdeaCard({ data, selected }: NodeProps<IdeaNode>) {
  const category = data.idea.category.toLowerCase()
  const tone = categoryColors[category] ?? 'pearl'
  return (
    <button className={`idea-node ${tone} ${selected ? 'node-selected' : ''} ${category === 'character' ? 'round-node' : category === 'scene' ? 'scene-node' : ''}`} onClick={() => data.onOpen(data.idea)} aria-label={`Open ${data.idea.title}`}>
      <Handle type="target" position={Position.Left} />
      <span className="node-category"><i/>{data.idea.category}</span>
      <strong>{data.idea.title}</strong>
      <span className="node-origin"><span><Link2 size={12}/>{data.count}</span>{data.idea.origin === 'ai' ? 'AI suggestion' : data.idea.origin === 'transcript' ? 'From recording' : 'Your idea'}</span>
      <Handle type="source" position={Position.Right} />
    </button>
  )
}

const nodeTypes = { idea: IdeaCard }

function Login({ onLogin }: { onLogin: (token: string) => void }) {
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await api.login(password)
      onLogin(result.token)
    } catch (problem) {
      setError(messageFrom(problem))
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login-shell">
      <div className="login-orbit orbit-one" /><div className="login-orbit orbit-two" />
      <section className="login-card">
        <div className="brand-mark large-mark"><span>p</span></div>
        <div className="eyebrow">PEARL STUDIO</div>
        <h1>Welcome <em>back.</em></h1>
        <p>Sign in to your private film studio.</p>
        <form onSubmit={submit}>
          <label htmlFor="access-password">Studio password</label>
          <div className="password-field"><LockKeyhole size={17} /><input id="access-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" required /></div>
          {error && <div className="form-error" role="alert">{error}</div>}
          <button className="button primary wide" type="submit" disabled={busy}>{busy ? <LoaderCircle className="spin" size={17} /> : 'Enter your studio'} <span aria-hidden="true">→</span></button>
        </form>
        <small>Your ideas stay in your private workspace.</small>
      </section>
      
    </main>
  )
}

function App() {
  const [token, setToken] = useState(() => sessionStorage.getItem('pearl-session') ?? '')
  const [projects, setProjects] = useState<Project[]>([])
  const [projectId, setProjectId] = useState('')
  const [loadedMemory, setMemory] = useState<Memory | null>(null)
  const memory=loadedMemory?.project.id===projectId?loadedMemory:null
  const [settings, setSettings] = useState<Settings>({
    display_name: 'Andrea',
    greeting: 'Welcome back',
    subtitle: 'Every great story begins with a thought.',
  })
  const [view, setView] = useState<View>('home')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(()=>{
    if(!notice)return
    const dismiss=window.setTimeout(()=>setNotice(''),6500)
    return()=>window.clearTimeout(dismiss)
  },[notice])
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('pearl-theme-v2') !== 'light')
  const [tabs,putTabs]=useState<View[]>([])
  const [bin,openBin]=useState(false)
  const [motion,setMotion]=usePlace<string>('motion','auto')
  const [sounds,setSounds]=usePlace<string>('sounds','off')
  const sound=useRef<AudioContext>()
  useEffect(()=>{document.documentElement.dataset.motion=motion},[motion])
  useEffect(()=>{
   if(sounds!=='on')return
   function tick(e:MouseEvent){
    if(!(e.target as Element).closest('button')||!window.AudioContext)return
    const a=sound.current??=new AudioContext()
    const o=a.createOscillator(),g=a.createGain()
    o.frequency.value=560;g.gain.value=.025;g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+.055)
    o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+.06)
   }
   document.addEventListener('click',tick);return()=>document.removeEventListener('click',tick)
  },[sounds])
  useEffect(()=>{putTabs([]);openBin(false)},[projectId])
  useEffect(()=>{if(view!=='home'&&view!=='projects')putTabs(t=>t.includes(view)?t:[...t.slice(-5),view])},[view,projectId])
  const [creating, setCreating] = useState(false)
  const [mood,chooseMood]=usePlace<string>('mood-v3','fuchsia')
  const [layout,arrange]=usePlace<string>('layout','cinema')
  useEffect(()=>{document.documentElement.dataset.mood=mood},[mood])
  useEffect(()=>{
    document.title=token?viewTitles[view]+' · PEARL Studio':'PEARL Studio'
  },[token,view])
  useEffect(() => {
    document.querySelector('.page-scroll')?.scrollTo({ top: 0, behavior: 'instant' })
  }, [view,projectId])
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(()=>localStorage.getItem('pearl-nav')==='compact')
  const [folded,fold]=usePlace<string>('nav-fold','')
  function section(key:string,label:string,items:View[]){
    const visible=menuOpen||sidebarCollapsed||items.includes(view)||!folded.includes(key)
    return <button className="nav-label nav-section-label fold" aria-expanded={visible} disabled={menuOpen||items.includes(view)} onClick={()=>fold(visible?folded+key:folded.replace(key,''))}>{label}<ChevronDown size={12}/></button>
  }
  const [jump,setJump]=useState(0)
  useEffect(()=>localStorage.setItem('pearl-nav',sidebarCollapsed?'compact':'wide'),[sidebarCollapsed])
  useEffect(()=>{
    const main=document.querySelector<HTMLElement>('.page-scroll')
    if(!main||!projectId||!memory||memory.project.id!==projectId||view==='home')return
    const key='pearl:scroll:'+projectId+view
    const frame=requestAnimationFrame(()=>{main.scrollTop=Number(localStorage.getItem(key))||0})
    const save=()=>localStorage.setItem(key,String(main.scrollTop))
    main.addEventListener('scroll',save)
    return()=>{cancelAnimationFrame(frame);main.removeEventListener('scroll',save)}
  },[projectId,view,memory?.project.id])
  const [helpOpen, setHelpOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false)
  const [lastSession, setLastSession] = useState(() => {
    try {
      const saved = localStorage.getItem('pearl-last-session')
      return saved ? JSON.parse(saved) as { projectId: string; view: View } : null
    } catch { return null }
  })

  const acceptToken = (newToken: string) => {
    sessionStorage.setItem('pearl-session', newToken)
    setToken(newToken)
  }
  const signOut = () => {
    sessionStorage.removeItem('pearl-session')
    setToken('')
    setProjects([])
    setMemory(null)
  }

  const activeProject=useRef(projectId)
  activeProject.current=token?projectId:""
  const refreshSerial=useRef(0)
  const refresh = useCallback(async (id = projectId) => {
    const serial=++refreshSerial.current
    if (!token || !id) return
    const result = await api.memory(token, id)
    if(activeProject.current!==id||serial!==refreshSerial.current)return
    setMemory(result)
    const updatedProjects = await api.projects(token)
    setProjects(updatedProjects)
  }, [token, projectId])

  useEffect(() => {
    if (!token) return
    let alive = true
    setLoading(true)
    setError('')
    Promise.all([api.projects(token), api.settings(token)]).then(([result, preferences]) => {
      if (!alive) return
      setProjects(result)
      setSettings(preferences)
      const activeProjects = result.filter((project) => !project.archived_at)
      setProjectId((current) => current && activeProjects.some((project) => project.id === current)
        ? current
        : lastSession && activeProjects.some((project) => project.id === lastSession.projectId)
          ? lastSession.projectId
          : activeProjects[0]?.id ?? '')
    }).catch((problem: unknown) => {
      if (alive) {
        if (problem instanceof ApiError && problem.status === 401) signOut()
        else setError(messageFrom(problem))
      }
    }).finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [token])

  useEffect(() => {
    if (!token || !projectId) return
    let alive = true
    setMemory(previous=>previous?.project.id===projectId?previous:null)
    api.memory(token, projectId).then((result) => alive && setMemory(result)).catch((problem: unknown) => alive && setError(messageFrom(problem)))
    return () => { alive = false }
  }, [token, projectId])

  useEffect(() => {
    document.documentElement.dataset.theme = darkMode ? 'dark' : 'light'
    localStorage.setItem('pearl-theme-v2',document.documentElement.dataset.theme)
  }, [darkMode])

  useEffect(() => {
    if (!token) return
    const handleShortcut = (event: KeyboardEvent) => {
      if(document.querySelector('dialog[open]'))return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setGlobalSearchOpen(true)
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [token])

  async function createProject(name: string, description: string) {
    try {
      const project = await api.createProject(token, name, description)
      setProjects((current) => [project, ...current])
      setProjectId(project.id)
      setView('home')
      const session = { projectId: project.id, view: 'home' as View }
      setLastSession(session)
      localStorage.setItem('pearl-last-session', JSON.stringify(session))
      await api.openProject(token, project.id)
      setNotice('Your new story space is ready.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function updateProject(projectIdToUpdate: string, patch: Partial<Pick<Project, 'name' | 'description' | 'genre' | 'status'>>) {
    try {
      const updated = await api.updateProject(token, projectIdToUpdate, patch)
      setProjects((current) => current.map((item) => item.id === updated.id ? { ...item, ...updated } : item))
      if (projectIdToUpdate === projectId) await refresh(projectIdToUpdate)
      setNotice('Project details saved.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function duplicateProject(projectIdToDuplicate: string) {
    try {
      const duplicate = await api.duplicateProject(token, projectIdToDuplicate)
      setProjects((current) => [duplicate, ...current])
      setProjectId(duplicate.id)
      setView('home')
      const session = { projectId: duplicate.id, view: 'home' as View }
      setLastSession(session)
      localStorage.setItem('pearl-last-session', JSON.stringify(session))
      setNotice('A separate copy of the project is ready.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function archiveProject(projectIdToArchive: string) {
    try {
      const archived = await api.archiveProject(token, projectIdToArchive)
      setProjects((current) => current.map((item) => item.id === archived.id ? { ...item, ...archived } : item))
      if (projectIdToArchive === projectId) {
        const nextProject = projects.find((item) => item.id !== projectIdToArchive && !item.archived_at)
        setProjectId(nextProject?.id ?? '')
        setMemory(null)
        setView('home')
      }
      setNotice('Project moved to your archive.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function restoreProject(projectIdToRestore: string) {
    try {
      const restored = await api.restoreProject(token, projectIdToRestore)
      setProjects((current) => current.map((item) => item.id === restored.id ? { ...item, ...restored } : item))
      if (!projects.some((item) => !item.archived_at)) {
        selectProject(restored.id)
      }
      setNotice('Project restored to your stories.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function deleteProject(projectIdToDelete: string) {
    try {
      await api.deleteProject(token, projectIdToDelete)
      const remaining = projects.filter((item) => item.id !== projectIdToDelete)
      setProjects(remaining)
      if (projectIdToDelete === projectId) {
        setProjectId(remaining.find((item) => !item.archived_at)?.id ?? '')
        setMemory(null)
        setView('home')
      }
      setNotice('Project and its private recordings were deleted.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function uploadProjectCover(projectIdToUpdate: string, file: File) {
    try {
      const result = await api.uploadProjectCover(token, projectIdToUpdate, file)
      setProjects((current) => current.map((item) => item.id === projectIdToUpdate
        ? { ...item, cover_image: result.cover_image }
        : item))
      setMemory(prev=>prev?.project.id===projectIdToUpdate?{...prev,project:{...prev.project,cover_image:result.cover_image}}:prev)
      setNotice('Project cover updated.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function exportProjectBackup(projectIdToExport: string) {
    try {
      const backup = await api.projectBackup(token, projectIdToExport)
      const projectName = projects.find((item) => item.id === projectIdToExport)?.name ?? 'pearl-project'
      const url = URL.createObjectURL(backup)
      const link = document.createElement('a')
      link.href = url
      link.download = `${projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-backup.zip`
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      setNotice('Private project backup downloaded.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function restoreProjectBackup(file: File) {
    try {
      const restored = await api.restoreProjectBackup(token, file)
      setProjects((current) => [restored, ...current])
      selectProject(restored.id)
      setNotice('Project and included creative material restored.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  function navigate(nextView: View) {
    setView(nextView)
    setMenuOpen(false)
    if(projectId && ['characters','corkboard','inspiration'].includes(view))void refresh().catch(e=>setError(messageFrom(e)))
    if (projectId && nextView !== 'home' && nextView !== 'projects') {
      const session = { projectId, view: nextView }
      localStorage.setItem('pearl:last'+projectId,nextView)
      setLastSession(session)
      localStorage.setItem('pearl-last-session', JSON.stringify(session))
    }
  }

  function selectProject(nextProjectId: string, nextView: View = 'home') {
    if(nextProjectId!==projectId)setMemory(null)
    setJump(n=>n+1)
    setProjectId(nextProjectId)
    setView(nextView)
    setMenuOpen(false)
    const openedAt = new Date().toISOString()
    setProjects((current) => current.map((item) => item.id === nextProjectId ? { ...item, last_opened_at: openedAt } : item))
    void api.openProject(token, nextProjectId).catch((problem) => setError(messageFrom(problem)))
    if(nextView==='home'){
      const view=localStorage.getItem('pearl:last'+nextProjectId) as View
      setLastSession(view?{view,projectId:nextProjectId}:null)
      localStorage.setItem('pearl-last-session',JSON.stringify({view:view||'home',projectId:nextProjectId}))
      return
    }
    localStorage.setItem('pearl:last'+nextProjectId,nextView)
    const session = { projectId: nextProjectId, view: nextView }
    setLastSession(session)
    localStorage.setItem('pearl-last-session', JSON.stringify(session))
  }

  function resumeLastSession() {
    if (!lastSession || !projects.some((item) => item.id === lastSession.projectId && !item.archived_at)) {
      setNotice('Your last creative session is no longer available. Choose a project to continue.')
      return
    }
    selectProject(lastSession.projectId, lastSession.view)
  }

  async function saveSettings(updated: Settings) {
    try {
      const saved = await api.updateSettings(token, updated)
      setSettings(saved)
      setSettingsOpen(false)
      setNotice('Your studio preferences are saved.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  async function createProjectFromInbox(itemId: string, values: { name: string; description: string; genre: string }) {
    try {
      const created = await api.createProjectFromInbox(token, itemId, values)
      setProjects((current) => [created, ...current])
      selectProject(created.id)
      setNotice('A new project was created with the inbox idea linked as its first thought.')
    } catch (problem) { setError(messageFrom(problem)) }
  }

  if (!token) return <Login onLogin={acceptToken} />
  if (loading && projects.length === 0) return <div className="loading-screen"><div className="brand-mark"><span>p</span></div><LoaderCircle className="spin" /></div>

  const project = projects.find((item) => item.id === projectId)

  return (
    <Studio key={projectId} project={projectId} token={token} refresh={refresh}><div className="app-shell" data-layout={layout}>
      <aside className={`sidebar ${menuOpen ? 'mobile-open' : ''} ${sidebarCollapsed && !menuOpen ? 'collapsed' : ''}`}>
        <div className="brand-row"><div className="brand-mark"><span>p</span></div><div className="brand-name">PEARL<span>STUDIO</span></div><button className="icon-button sidebar-collapse" onClick={() => setSidebarCollapsed((value) => !value)} aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}><Menu size={17} /></button><button className="icon-button mobile-close" onClick={() => setMenuOpen(false)} aria-label="Close menu"><X size={18} /></button></div>
        <button className="project-switcher" aria-label="Switch project" onClick={() => navigate('projects')}><div className="project-avatar">{project?.name.slice(0, 1) ?? 'P'}</div><span className="switcher-copy"><small>YOUR PROJECT</small><strong>{project?.name ?? 'Loading project'}</strong></span><ChevronDown size={15} /></button>
        <nav className="main-nav" aria-label="Main navigation">
          <div className="nav-label">STUDIO</div>
          <NavButton active={view === 'home'} icon={<Film size={17} />} label="Home" onClick={() => navigate('home')} />
          <NavButton active={view === 'projects'} icon={<Clapperboard size={17} />} label="Projects" onClick={() => navigate('projects')} />
          <NavButton active={view === 'inbox'} icon={<AudioLines size={17} />} label="Creative inbox" onClick={() => navigate('inbox')} />
          <NavButton active={view === 'voice'} icon={<Headphones size={17} />} label="Voice archive" onClick={() => navigate('voice')} />
          {section('s','STORY DEVELOPMENT',['map', 'characters', 'corkboard', 'timeline', 'writing'])}<div className="nav-children">
          <NavButton active={view === 'map'} icon={<Map size={17} />} label="Creative universe" onClick={() => navigate('map')} count={memory?.ideas.length} />
          <NavButton active={view === 'characters'} icon={<UsersRound size={17} />} label="Character universe" onClick={() => navigate('characters')} />
          <NavButton active={view === 'corkboard'} icon={<Columns3 size={17} />} label="Story corkboard" onClick={() => navigate('corkboard')} />
          <NavButton active={view === 'timeline'} icon={<Activity size={17} />} label="Story timeline" onClick={() => navigate('timeline')} />
          <NavButton active={view === 'writing'} icon={<FileText size={17} />} label="Screenplay" onClick={() => navigate('writing')} count={memory?.documents.length} /></div>
          {section('v','VISUAL DEVELOPMENT',['lab','inspiration', 'locations', 'cinematography', 'storyboards'])}<div className="nav-children">
          <NavButton active={view === 'inspiration'} icon={<Images size={17} />} label="Inspiration board" onClick={() => navigate('inspiration')} />
          <NavButton active={view === 'locations'} icon={<MapPin size={17} />} label="Locations" onClick={() => navigate('locations')} />
          <NavButton active={view === 'cinematography'} icon={<Camera size={17} />} label="Cinematography" onClick={() => navigate('cinematography')} />
          <NavButton active={view === 'storyboards'} icon={<Grid3x3 size={17} />} label="Storyboards" onClick={() => navigate('storyboards')} />
          <NavButton active={view==='lab'} icon={<Camera size={17}/>} label="Director’s desk" onClick={()=>navigate('lab')}/></div>
          {section('t','TOOLS',['partner', 'global'])}<div className="nav-children">
          <NavButton active={view === 'partner'} icon={<Sparkles size={17} />} label="AI creative partner" onClick={() => navigate('partner')} />
          <NavButton active={view === 'global'} icon={<Lightbulb size={17} />} label="Global creative memory" onClick={() => navigate('global')} />
          {!!projectId&&<button className="nav-item bin-link" aria-label="Recently removed" onClick={()=>{openBin(true);setMenuOpen(false)}}><Undo2 size={17}/><span>Recently removed</span></button>}</div>
        </nav>
        <div className="nav-label project-label">YOUR PROJECTS <button className="small-icon-button" onClick={() => {navigate('home'); setCreating(true)}} aria-label="Create a project" ><Plus size={15} /></button></div>
        <div className="story-list">{projects.filter((item) => !item.archived_at).map((item) => <button key={item.id} className={`story-item ${item.id === projectId ? 'selected' : ''}`} onClick={() => selectProject(item.id)}><span className="story-dot" />{item.name}</button>)}</div>
        <div className="sidebar-bottom">
          <div className="storage-note"><div className="storage-note-icon"><LockKeyhole size={15} /></div><div><strong>Private by design</strong><small>Your work is yours alone.</small></div></div>
          <div className="profile-row"><div className="profile-avatar">{settings.display_name.slice(0, 1).toUpperCase()}</div><div className="profile-copy"><strong>{settings.display_name}</strong><small>Personal workspace</small></div><button className="icon-button" onClick={() => setSettingsOpen(true)} title="Studio settings" aria-label="Studio settings"><SettingsIcon size={17} /></button><button className="icon-button" onClick={signOut} title="Sign out" aria-label="Sign out"><LogOut size={19} /></button></div>
        </div>
      </aside>
      {menuOpen && <button className="mobile-backdrop" onClick={() => setMenuOpen(false)} aria-label="Close navigation" />}
      <main className="main-content">
        <header className="topbar"><button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Open menu"><Menu size={19} /></button><div className="breadcrumbs"><span>Studio</span><span className="crumb-slash">/</span><strong>{viewTitles[view]}</strong></div><div className="topbar-actions">{memory && memory.project.id===projectId && <Tools key={projectId} memory={memory} token={token} refresh={refresh} view={view}/>}<button className="global-search-trigger" onClick={() => setGlobalSearchOpen(true)} aria-label="Search all creative work"><Search size={14} /><span>Search</span><kbd>⌘K</kbd></button><div className="save-status"><LockKeyhole size={12} /> Private workspace</div><button className="icon-button help-button" title="Help and setup" aria-label="Help and setup" onClick={() => setHelpOpen(true)}><CircleHelp size={18} /></button><button className="theme-toggle"  onClick={() => setDarkMode((value) => !value)} aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}>{darkMode ? <Sun size={16} /> : <Moon size={16} />}</button><button className="topbar-avatar" onClick={() => setSettingsOpen(true)} aria-label="Open settings">{settings.display_name.slice(0, 1).toUpperCase()}</button></div></header>
        {!!tabs.length&&view!=='home'&&<div className="open-tabs">{tabs.map(t=><div key={t} className={view===t?'chosen':''}><button onClick={()=>navigate(t)}>{viewTitles[t]}</button><button aria-label={'Close '+viewTitles[t]} onClick={()=>{const rest=tabs.filter(k=>k!==t);putTabs(rest);if(t===view)navigate(rest[rest.length-1]||'home')}}>×</button></div>)}</div>}
        <div key={projectId+':'+jump} className="page-scroll" data-view={view}>
          {error && <div className="global-alert" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={15} /></button></div>}
          {notice && <div className="global-notice" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss notice"><X size={15} /></button></div>}
          {!memory && projects.every((item) => Boolean(item.archived_at)) && (view === 'home' || view === 'projects') && <EmptyWorkspace archivedProjects={projects.filter((item) => item.archived_at)} onCreate={createProject} onRestore={restoreProject} onRestoreBackup={restoreProjectBackup} />}
          {!memory && (projects.some((item) => !item.archived_at) || ['home', 'projects', 'map', 'partner', 'writing', 'characters', 'corkboard', 'inspiration', 'timeline', 'locations', 'cinematography', 'storyboards'].includes(view)) && <div className="empty-loading"><LoaderCircle className="spin" /> Preparing your studio…</div>}
          {memory && (view === 'home' || view === 'projects') && <Dashboard newProjectOpen={creating} setNewProjectOpen={setCreating} project={memory.project} projects={projects} memory={memory} settings={settings} lastSession={lastSession} onResume={resumeLastSession} onNavigate={navigate} onSelectProject={selectProject} onNewProject={createProject} onUpdateProject={updateProject} onDuplicateProject={duplicateProject} onArchiveProject={archiveProject} onRestoreProject={restoreProject} onDeleteProject={deleteProject} onUploadCover={uploadProjectCover} onExportBackup={exportProjectBackup} onRestoreBackup={restoreProjectBackup} onRefresh={refresh} onNotice={setNotice} onError={setError} token={token} />}
          {bin&&<Bin close={()=>{openBin(false);setJump(j=>j+1)}}/>}
          <Suspense fallback={<div className="empty-loading">Opening workspace…</div>}>
          {memory&&view==='lab'&&<FilmLab memory={memory}/>}
          {memory && view === 'map' && <IdeaMap memory={memory} token={token} onRefresh={refresh} onError={setError} />}
          {memory && view === 'characters' && <CharacterUniverse memory={memory} token={token} onError={setError} onNotice={setNotice} />}
          {memory && view === 'corkboard' && <StoryCorkboard refreshProject={refresh} write={(id)=>{if(id)localStorage.setItem('pearl:doc'+projectId,id);navigate('writing')}} memory={memory} token={token} onError={setError} onNotice={setNotice} />}
          {memory && view === 'inspiration' && <VisualInspiration memory={memory} token={token} onError={setError} onNotice={setNotice} />}
          {projectId && (view === 'locations' || view === 'cinematography' || view === 'storyboards') &&
            <ProductionPage key={projectId + view} projectId={projectId} token={token} kind={view} />}
          {view === 'inbox' && <CreativeInbox token={token} projects={projects.filter((item) => !item.archived_at)} onError={setError} onNotice={setNotice} onCreateProject={createProjectFromInbox} />}
          {view === 'voice' && <VoiceArchive token={token} onError={setError} onSelectProject={selectProject} />}
          {view === 'global' && <GlobalMemoryPage token={token} />}
          {memory&&view==='timeline'&&<><LiveTimeline focus={id=>{sessionStorage.setItem('pearl-edit-scene',id);navigate('corkboard')}}/><TimelinePage token={token} project={memory.project}/></>}
          {memory && view === 'partner' && <CreativePartner memory={memory} token={token} onRefresh={refresh} onError={setError} />}
          {memory && view === 'writing' && <Screenwriting memory={memory} token={token} onRefresh={refresh} onError={setError} />}
          </Suspense>
        </div>
      </main>
      {helpOpen && <Modal title="A few notes for your studio" onClose={() => setHelpOpen(false)}><div className="help-content"><p>Your ideas, audio and drafts are stored in the private SQLite workspace on the server. They are not sent to an AI service unless you request transcription, chat, or a generated draft.</p><p>To enable those AI features, add <code>OPENAI_API_KEY</code> to the server's environment and restart the backend. See <a href="https://github.com/Ga311203/PEARL-film-project#local-setup" target="_blank" rel="noreferrer">the setup guide</a>.</p><p>Ideas marked as AI suggestions are kept separate from your original contributions. Edit a generated screenplay and save it to create a user-owned revision.</p></div></Modal>}
      {globalSearchOpen && <GlobalSearchModal token={token} projects={projects} onClose={() => setGlobalSearchOpen(false)} onSelectProject={selectProject} onNavigate={navigate} />}
      {settingsOpen && <SettingsModal options={<><label>Motion<select value={motion} onChange={e=>setMotion(e.target.value)}><option value="auto">Match device</option><option value="reduce">Reduced</option></select></label><label>Interface sound<select value={sounds} onChange={e=>setSounds(e.target.value)}><option value="off">Off</option><option value="on">Soft clicks</option></select></label></>} palette={mood} arrangement={layout} settings={settings} onSave={async (form,color,order)=>{await saveSettings(form);chooseMood(color);arrange(order)}} onClose={() => setSettingsOpen(false)} />}
    </div></Studio>
  )
}

const viewTitles: Record<View, string> = {
  lab:'Director’s desk',home: 'Home', projects: 'Projects', map: 'Creative universe', partner: 'AI creative partner', writing: 'Screenplay',
  inbox: 'Creative inbox', global: 'Global creative memory', timeline: 'Story timeline', voice: 'Voice archive',
  characters: 'Character universe', corkboard: 'Story corkboard', inspiration: 'Inspiration board',
  locations: 'Filming Locations', cinematography: 'Cinematography', storyboards: 'Storyboards',
}

function NavButton({ active, icon, label, onClick, count, disabled = false }: { active?: boolean; icon: React.ReactNode; label: string; onClick: () => void; count?: number; disabled?: boolean }) {
  return <button aria-current={active ? "page" : undefined} className={`nav-item ${active ? 'active' : ''} ${disabled ? 'nav-item-disabled' : ''}`} onClick={onClick} title={disabled ? `${label} — in development` : label} aria-label={disabled ? `${label}, in development` : label} aria-disabled={disabled} disabled={disabled}>{icon}<span>{label}</span>{disabled ? <small className="nav-soon">SOON</small> : count !== undefined && count > 0 && <span className="nav-count">{count}</span>}</button>
}

function EmptyWorkspace({ archivedProjects, onCreate, onRestore, onRestoreBackup }: {
  archivedProjects: Project[]
  onCreate: (name: string, description: string) => Promise<void>
  onRestore: (id: string) => Promise<void>
  onRestoreBackup: (file: File) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const backupRef = useRef<HTMLInputElement>(null)
  return <section className="empty-workspace">
    <div className="empty-orbit">✧</div><div className="eyebrow">A FRESH PAGE</div><h1>Your studio is ready.</h1><p>Create a new project or restore one from your archive or a private backup.</p>
    <form className="modal-form" onSubmit={(event) => { event.preventDefault(); if (name.trim()) void onCreate(name.trim(), description.trim()) }}>
      <label>Project name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} placeholder="A name, a working title, a feeling…" required /></label>
      <label>Description<textarea rows={2} value={description} onChange={(event) => setDescription(event.target.value)} /></label>
      <button className="button primary" type="submit">Create a project <Plus size={14} /></button>
    </form>
    <button className="button outline" onClick={() => backupRef.current?.click()}><ArrowDownToLine size={14} /> Restore a project backup</button>
    <input ref={backupRef} type="file" accept=".zip,application/zip" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void onRestoreBackup(file); event.target.value = '' }} />
    {archivedProjects.length > 0 && <div className="empty-archived-list"><div className="eyebrow">YOUR ARCHIVE</div>{archivedProjects.map((item) => <div key={item.id}><span>{item.name}</span><button className="text-button" onClick={() => void onRestore(item.id)}>Restore</button></div>)}</div>}
  </section>
}

function Dashboard({ newProjectOpen, setNewProjectOpen, project, projects, memory, settings, lastSession, onResume, onNavigate, onSelectProject, onNewProject, onUpdateProject, onDuplicateProject, onArchiveProject, onRestoreProject, onDeleteProject, onUploadCover, onExportBackup, onRestoreBackup, onRefresh, onNotice, onError, token }: {
  newProjectOpen: boolean
  setNewProjectOpen: (open:boolean)=>void
  project: Project
  projects: Project[]
  memory: Memory
  settings: Settings
  lastSession: { projectId: string; view: View } | null
  onResume: () => void
  onNavigate: (view: View) => void
  onSelectProject: (id: string, view?: View) => void
  onNewProject: (name: string, description: string) => Promise<void>
  onUpdateProject: (id: string, patch: Partial<Pick<Project, 'name' | 'description' | 'genre' | 'status'>>) => Promise<void>
  onDuplicateProject: (id: string) => Promise<void>
  onArchiveProject: (id: string) => Promise<void>
  onRestoreProject: (id: string) => Promise<void>
  onDeleteProject: (id: string) => Promise<void>
  onUploadCover: (id: string, file: File) => Promise<void>
  onExportBackup: (id: string) => Promise<void>
  onRestoreBackup: (file: File) => Promise<void>
  onRefresh: () => Promise<void>
  onNotice: (notice: string) => void
  onError: (error: string) => void
  token: string
}) {
  const [showIdeaForm, setShowIdeaForm] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('thought')
  const [recording, setRecording] = useState(false)
  const [paused, setPaused] = useState(false)
  const [recordingBusy, setRecordingBusy] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const mediaRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const timerRef = useRef<number | null>(null)

  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [recentVisuals, setRecentVisuals] = useState<VisualReference[]>([])

  useEffect(() => () => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    streamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])
  useEffect(() => {
    let active = true
    api.visualReferences(token, project.id).then((items) => active && setRecentVisuals(items.slice(0, 3)))
      .catch((problem) => active && onError(messageFrom(problem)))
    return () => { active = false }
  }, [project.id, token])

  const uploadAudio = async (file: File | Blob, filename: string) => {
    setRecordingBusy(true)
    try {
      const result = await api.uploadRecording(token, project.id, file, filename)
      await onRefresh()
      onNotice(result.analysis_notice ?? (result.transcript ? `Audio saved and transcribed${result.suggestions_added ? `; ${result.suggestions_added} idea suggestions added` : ''}.` : result.notice ?? 'Audio saved. Add an OpenAI key to transcribe it.'))
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setRecordingBusy(false) }
  }

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      onError('Audio recording is not supported in this browser. Try a recent Chrome, Edge, or Firefox, or upload an audio file.')
      return
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const preferredType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) => MediaRecorder.isTypeSupported(type))
      const recorder = preferredType ? new MediaRecorder(stream, { mimeType: preferredType }) : new MediaRecorder(stream)
      chunksRef.current = []
      streamRef.current = stream
      recorder.ondataavailable = (event) => event.data.size > 0 && chunksRef.current.push(event.data)
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || 'audio/webm'
        const extension = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('ogg') ? 'ogg' : 'webm'
        const blob = new Blob(chunksRef.current, { type: mimeType })
        stream.getTracks().forEach((track) => track.stop())
        streamRef.current = null
        void uploadAudio(blob, `pearl-recording-${Date.now()}.${extension}`)
      }
      recorder.start()
      mediaRef.current = recorder
      setRecording(true)
      setPaused(false)
      setElapsed(0)
      timerRef.current = window.setInterval(() => setElapsed((seconds) => seconds + 1), 1000)
    } catch (problem) {
      onError(problem instanceof Error && problem.name === 'NotAllowedError' ? 'Microphone access was denied. Allow microphone access in browser settings or upload a recording.' : messageFrom(problem))
    }
  }

  const stopRecording = () => {
    if (timerRef.current) window.clearInterval(timerRef.current)
    if (mediaRef.current?.state !== 'inactive') mediaRef.current?.stop()
    mediaRef.current = null
    setRecording(false)
    setPaused(false)
  }

  async function addIdea(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    try {
      await api.createIdea(token, project.id, { title: title.trim(), description: description.trim(), category, origin: 'user', source_recording_id: null })
      setTitle('')
      setDescription('')
      setShowIdeaForm(false)
      await onRefresh()
      onNotice('Idea added to your creative memory.')
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function handleUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (file) await uploadAudio(file, file.name)
    event.target.value = ''
  }

  const recentIdeas = memory.ideas.slice(0, 3)
  const draft=memory.documents[0]
  const person=memory.ideas.find(i=>i.category==='character')
  const beat=memory.ideas.find(i=>i.category==='scene')
  function openIdea(id:string){
    localStorage.setItem('pearl:node'+project.id,id)
    localStorage.setItem('pearl:perspective'+project.id,'universe')
    localStorage.removeItem('pearl:camera'+project.id+'universe')
    onNavigate('map')
  }
  const recentProjects = projects.filter((item) => !item.archived_at)
    .sort((a, b) => (b.last_opened_at ?? b.updated_at ?? '').localeCompare(a.last_opened_at ?? a.updated_at ?? ''))
    .slice(0, 4)
  return (
    <div className="dashboard-page">
      <section className="welcome-row">
        <div><div className="eyebrow">{new Intl.DateTimeFormat(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date()).toUpperCase()} <span className="eyebrow-line" /></div><h1>{settings.greeting}, {settings.display_name}</h1><p className="welcome-copy">{settings.subtitle}</p>{lastSession && lastSession.projectId===project.id && lastSession.view !== 'home' && <button className="resume-session" onClick={onResume}>Continue in {viewTitles[lastSession.view]} <span>→</span></button>}</div>
        <button className="button primary" onClick={()=>setNewProjectOpen(true)}><Plus size={16}/>New project</button>
      </section>
      <section className="story-feature"><ProjectStyle name={project.name}/>
        <label className="change-cover" title="Change project cover"><Camera size={16}/><span>Change cover</span><input aria-label="Change project cover" type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>{const f=e.target.files?.[0];if(f)void onUploadCover(project.id,f);e.target.value=''}}/></label><div className="story-cover"><ProjectCover token={token} project={project} onError={onError} /></div>
        <div className="story-details"><div className="story-meta"><span className="status-pill"><span /> {(project.status || 'in development').toUpperCase()}</span><span className="story-updated">{project.updated_at ? `Updated ${new Date(project.updated_at).toLocaleDateString()}` : 'Your current project'}</span></div><h3>{project.name}</h3><p>{project.description || ''}</p><div className="story-stats"><div><strong>{memory.ideas.length.toString().padStart(2, '0')}</strong><span>IDEAS</span></div><div><strong>{memory.ideas.filter((idea) => idea.category.toLowerCase() === 'character').length.toString().padStart(2, '0')}</strong><span>CHARACTERS</span></div><div><strong>{memory.ideas.filter((idea) => idea.category.toLowerCase() === 'scene').length.toString().padStart(2, '0')}</strong><span>SCENES</span></div><div><strong>{memory.recordings.length.toString().padStart(2, '0')}</strong><span>RECORDINGS</span></div><div><strong>{memory.documents.filter((doc) => doc.doc_type.toLowerCase().includes('screenplay')).length.toString().padStart(2, '0')}</strong><span>SCREENPLAYS</span></div></div><button className="button dark-ink" onClick={() => onNavigate('map')}>Explore ideas <span>→</span></button><button className="write-now" onClick={()=>onNavigate('writing')}><FileText size={15}/>Screenplay</button></div>
      </section>
      <Portals memory={memory} recent={recentVisuals} open={onNavigate}/>
      {(draft||person||beat)&&<div className="desk">
        {draft&&<button onClick={()=>{localStorage.setItem('pearl:doc'+project.id,draft.id);onNavigate('writing')}}><FileText size={19}/><span><small>Recent draft</small><strong>{draft.title}</strong></span>↗</button>}
        {person&&<button onClick={()=>{localStorage.setItem('pearl:cast'+project.id,'profile');localStorage.setItem('pearl:person'+project.id,person.id);onNavigate('characters')}}><UsersRound size={19}/><span><small>Character dossier</small><strong>{person.title}</strong></span>↗</button>}
        {beat&&<button onClick={()=>openIdea(beat.id)}><Clapperboard size={19}/><span><small>Recent scene</small><strong>{beat.title}</strong></span>↗</button>}
      </div>}
      <section className="capture-panel">
        <div className="capture-heading"><div className="capture-icon"><AudioLines size={17} /></div><div><h2>Capture a thought</h2><p>Save to {project.name}</p></div><span className="capture-live"><span /> PRIVATE</span></div>
        <div className="capture-actions">
          {!recording ? <button className="record-button" onClick={() => void startRecording()} disabled={recordingBusy}><span className="record-indicator" />{recordingBusy ? 'Saving recording…' : 'Record a voice note'}<Mic size={16} /></button> : <div className="recording-controls"><span className="recording-pulse" /><strong>{formatTime(elapsed)}</strong><button className="button subtle small" onClick={() => { const recorder = mediaRef.current; if (!recorder) return; if (recorder.state === 'recording') { recorder.pause(); setPaused(true) } else { recorder.resume(); setPaused(false) } }}>{paused ? 'Resume' : 'Pause'}</button><button className="button danger small" onClick={stopRecording}>Stop & save</button></div>}
          <span className="action-divider">or</span>
          <button className="button outline" onClick={() => fileRef.current?.click()} disabled={recordingBusy}><Upload size={15} /> Upload audio</button>
          <button className="button outline" onClick={() => setShowIdeaForm((show) => !show)}><Plus size={16} /> Write an idea</button>
          <button className="button outline" onClick={() => onNavigate('inbox')}><AudioLines size={15} /> Open inbox</button>
          <input ref={fileRef} type="file" accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg" hidden onChange={(event) => void handleUpload(event)} />
        </div>
        {recording && <p className="capture-tip">Recording in progress. Your audio is saved only when you stop.</p>}
        {recordingBusy && <p className="capture-tip">Keeping your original recording safe…</p>}
        {showIdeaForm && <form className="idea-entry-form" onSubmit={(event) => void addIdea(event)}><input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Give this thought a name" required /><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="thought">Thought</option><option value="character">Character</option><option value="scene">Scene</option><option value="theme">Theme</option><option value="dialogue">Dialogue</option><option value="location">Location</option></select><textarea value={description} onChange={(event) => setDescription(event.target.value)} placeholder="What are you imagining?" rows={2} /><div className="form-actions"><button type="button" className="button subtle small" onClick={() => setShowIdeaForm(false)}>Cancel</button><button className="button primary small" type="submit">Save to memory <ArrowDownToLine size={14} /></button></div></form>}
      </section>
      {memory.recordings.length > 0 && <RecentRecordings recordings={memory.recordings} projectId={project.id} token={token} onRefresh={onRefresh} onError={onError} onNotice={onNotice} />}

        <div className="quick-tools"><button className="tool-link" onClick={() => onNavigate('characters')}><span className="tool-icon lavender-bg"><UsersRound size={17} /></span><span><strong>Meet the characters</strong><small>Open the character universe</small></span><span className="tool-arrow">↗</span></button><button className="tool-link" onClick={() => onNavigate('corkboard')}><span className="tool-icon sage-bg"><Columns3 size={17} /></span><span><strong>Arrange the story</strong><small>Open the visual corkboard</small></span><span className="tool-arrow">↗</span></button><button className="tool-link" onClick={() => onNavigate('writing')}><span className="tool-icon rose-bg"><BookOpen size={17} /></span><span><strong>Shape it into a screenplay</strong><small>Open the writing studio</small></span><span className="tool-arrow">↗</span></button><button className="tool-link" onClick={() => onNavigate('inspiration')}><span className="tool-icon gold-bg"><Images size={17} /></span><span><strong>Gather visual references</strong><small>Open the inspiration board</small></span><span className="tool-arrow">↗</span></button></div>
      <section className="recent-projects">
        <div className="editorial-section-heading"><div><span className="eyebrow">BACK INTO THE STORY</span><h2>Recently opened</h2></div><button className="text-button" onClick={() => onNavigate('projects')}>Project library <span>→</span></button></div>
        <div className="recent-project-strip">{recentProjects.map((item, index) => {
          const markers = [Boolean(item.idea_count), Boolean(item.scene_count), Boolean(item.screenplay_count)]
          return <button className={`recent-project-tile tile-tone-${index % 4}`} key={item.id} onClick={() => onSelectProject(item.id)}>
            <div className="recent-project-cover"><ProjectCover token={token} project={item} onError={onError} /><span>{item.genre || item.status || 'STORY IN DEVELOPMENT'}</span></div>
            <div className="recent-project-info"><strong>{item.name}</strong><small>{item.description || 'A story still taking shape.'}</small><div className="progress-evidence"><span>Story development</span><i>{markers.filter(Boolean).length} / 3</i><div>{markers.map((complete, marker) => <b className={complete ? 'complete' : ''} key={marker} />)}</div></div></div>
          </button>
        })}</div>
      </section>

      <section className="bottom-grid">
        <div className="memory-section"><div className="section-title-row compact"><div><div className="eyebrow">JUST GATHERED</div><h2>Recent ideas</h2></div><button className="icon-text-button" onClick={() => onNavigate('map')}>View all <span>→</span></button></div>
          {recentIdeas.length ? <div className="recent-list">{recentIdeas.map((idea) => <button className="recent-idea" key={idea.id} draggable onDragStart={e=>drag(e,{title:idea.title,text:idea.description})} onClick={() => openIdea(idea.id)}><span className={`recent-symbol ${categoryColors[idea.category.toLowerCase()] ?? 'pearl'}`}>{idea.category === 'character' ? '◌' : idea.category === 'scene' ? '⌁' : '✳'}</span><span className="recent-copy"><strong>{idea.title}</strong><small>{idea.category} · {idea.origin === 'ai' ? 'AI suggestion' : idea.origin === 'transcript' ? 'From a voice note' : 'Your idea'}</small></span><span className="recent-arrow">↗</span></button>)}</div> : <div className="empty-ideas"><Lightbulb size={18} /><span>Your first idea is waiting to be captured.</span><button onClick={() => setShowIdeaForm(true)}>Add an idea</button></div>}
        </div>
      </section>
      <section className="recent-inspiration-section"><div className="editorial-section-heading"><div><span className="eyebrow">VISUAL NOTES, JUST SAVED</span><h2>In the frame</h2></div><button className="text-button" onClick={() => onNavigate('inspiration')}>Open inspiration board <span>→</span></button></div>{recentVisuals.length ? <div className="recent-inspiration-grid">{recentVisuals.map((visual) => <RecentVisualTile key={visual.id} token={token} projectId={project.id} visual={visual} onError={onError} onClick={() => onNavigate('inspiration')} />)}</div> : <button className="inspiration-empty-link" onClick={() => onNavigate('inspiration')}><Images size={17} /><span>Save a still, location, palette, or visual reference to begin a project mood.</span><span>Open board →</span></button>}</section>
      <ProjectLibrary projects={projects} activeId={project.id} token={token} onSelect={onSelectProject} onNewProject={() => setNewProjectOpen(true)} onUpdate={onUpdateProject} onDuplicate={onDuplicateProject} onArchive={onArchiveProject} onRestore={onRestoreProject} onDelete={onDeleteProject} onUploadCover={onUploadCover} onExportBackup={onExportBackup} onRestoreBackup={onRestoreBackup} onError={onError} />

      {newProjectOpen && <Modal title="Begin a new story" onClose={() => setNewProjectOpen(false)}><form className="modal-form" onSubmit={(event) => { event.preventDefault(); if (!projectName.trim()) return; void onNewProject(projectName.trim(), projectDescription.trim()); setNewProjectOpen(false); setProjectName(''); setProjectDescription('') }}><label>Project name<input autoFocus value={projectName} onChange={(event) => setProjectName(event.target.value)} placeholder="A name, a working title, a feeling…" required /></label><label>What’s it about? <span className="optional">(optional)</span><textarea rows={3} value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} placeholder="A sentence about the world you're imagining." /></label><div className="form-actions"><button type="button" className="button subtle small" onClick={() => setNewProjectOpen(false)}>Not now</button><button className="button primary small" type="submit">Create project <Plus size={14} /></button></div></form></Modal>}
    </div>
  )
}

function formatTime(seconds: number) {
  return `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className="modal-card" role="dialog" aria-modal="true" aria-label={title}><div className="modal-heading"><h2>{title}</h2><button className="icon-button" onClick={onClose} aria-label="Close"><X size={18} /></button></div>{children}</section></div>
}

function GlobalSearchModal({ token, projects, onClose, onSelectProject, onNavigate }: {
  token: string
  projects: Project[]
  onClose: () => void
  onSelectProject: (id: string, view?: View) => void
  onNavigate: (view: View) => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<SearchResults | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    inputRef.current?.focus()
  }, [])
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [onClose])
  useEffect(() => {
    if (!query.trim()) {
      setResults(null)
      setBusy(false)
      return
    }
    let active = true
    setBusy(true)
    const timer = window.setTimeout(() => {
      api.search(token, query.trim()).then((value) => {
        if (active) { setResults(value); setError('') }
      }).catch((problem) => active && setError(messageFrom(problem)))
        .finally(() => active && setBusy(false))
    }, 180)
    return () => { active = false; window.clearTimeout(timer) }
  }, [query, token])

  function chooseProject(projectId: string, view: View) {
    onSelectProject(projectId, view)
    onClose()
  }
  return <Modal title="Search your creative world" onClose={onClose}><div className="global-search-modal">
    <label className="global-search-field"><Search size={16} /><input ref={inputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Projects, ideas, screenplays, inbox…" /><kbd>ESC</kbd></label>
    {!query.trim() && <p className="global-search-hint">Search across project names, captured thoughts, documents and the Creative Inbox.</p>}
    <div className="studio-ui studio-row global-search-results">{(Object.keys(viewTitles) as View[]).filter(v=>viewTitles[v].toLowerCase().includes(query.toLowerCase())).map(v=><button key={v} onClick={()=>{onNavigate(v);onClose()}}>{viewTitles[v]}</button>)}</div>
    {busy && <div className="global-search-hint">Searching your private workspace…</div>}
    {error && <div className="global-alert" role="alert">{error}</div>}
    {results && !busy && <div className="global-search-results">
      {results.projects.map((project) => <button key={`project-${project.id}`} onClick={() => chooseProject(project.id, 'home')}><Film size={14} /><span><strong>{project.name}</strong><small>Project{project.archived_at ? ' · Archived' : ''}</small></span></button>)}
      {results.ideas.map((idea) => <button key={`idea-${idea.id}`} onClick={() => {localStorage.setItem('pearl:node'+idea.project_id,idea.id);localStorage.removeItem('pearl:camera'+idea.project_id+'universe');localStorage.setItem('pearl:perspective'+idea.project_id,'universe');chooseProject(idea.project_id, 'map')}}><Lightbulb size={14} /><span><strong>{idea.title}</strong><small>{idea.category} · {idea.project_name}</small></span></button>)}
      {results.documents.map((doc) => <button key={`doc-${doc.id}`} onClick={() => {localStorage.setItem('pearl:doc'+doc.project_id,doc.id);chooseProject(doc.project_id, 'writing')}}><FileText size={14} /><span><strong>{doc.title}</strong><small>{doc.doc_type} · {doc.project_name}</small></span></button>)}
      {results.inbox.map((item) => <button key={`inbox-${item.id}`} onClick={() => { onNavigate('inbox'); onClose() }}><AudioLines size={14} /><span><strong>{item.title}</strong><small>{item.category} · Creative Inbox</small></span></button>)}
      {!results.projects.length && !results.ideas.length && !results.documents.length && !results.inbox.length && <div className="global-search-hint">No matches yet. Try another word.</div>}
    </div>}
    <div className="global-search-footer">{projects.filter((project) => !project.archived_at).length} active projects · Private search</div>
  </div></Modal>
}

function SettingsModal({ settings, onSave, onClose,palette,arrangement,options }: {
  options:React.ReactNode
  palette:string
  arrangement:string
  settings: Settings
  onSave: (settings: Settings,color:string,order:string) => Promise<void>
  onClose: () => void
}) {
  const [form, setForm] = useState(settings)
  const [mood,chooseMood]=useState(palette)
  const [layout,arrange]=useState(arrangement)
  const [busy, setBusy] = useState(false)
  return <Modal title="Personalise your studio" onClose={onClose}><form className="modal-form" onSubmit={(event) => {
    event.preventDefault()
    setBusy(true)
    void onSave(form,mood,layout).finally(() => setBusy(false))
  }}>
    <label>Studio palette<select className="mood" aria-label="Studio colour palette" title="Studio colour palette" value={mood} onChange={e=>chooseMood(e.target.value)}><option value="fuchsia">Fuchsia</option><option value="lilac">Amethyst</option><option value="forest">Forest</option><option value="ocean">Atlantic</option><option value="wine">Merlot</option></select></label>
    <label>Home layout<select value={layout} onChange={e=>arrange(e.target.value)}><option value="cinema">Cinematic</option><option value="capture">Capture first</option><option value="compact">Compact</option></select></label>
    {options}<label>Your name<input value={form.display_name} onChange={(event) => setForm({ ...form, display_name: event.target.value })} maxLength={80} required /></label>
    <label>Greeting<input value={form.greeting} onChange={(event) => setForm({ ...form, greeting: event.target.value })} maxLength={120} required /></label>
    <label>Dashboard subtitle<textarea rows={2} value={form.subtitle} onChange={(event) => setForm({ ...form, subtitle: event.target.value })} maxLength={240} /></label>
    <div className="form-actions"><button type="button" className="button subtle small" onClick={onClose}>Cancel</button><button type="submit" className="button primary small" disabled={busy}>{busy ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} Save preferences</button></div>
  </form></Modal>
}

function ProjectLibrary({ projects, activeId, token, onSelect, onNewProject, onUpdate, onDuplicate, onArchive, onRestore, onDelete, onUploadCover, onExportBackup, onRestoreBackup, onError }: {
  projects: Project[]
  activeId: string
  token: string
  onSelect: (id: string, view?: View) => void
  onNewProject: () => void
  onUpdate: (id: string, patch: Partial<Pick<Project, 'name' | 'description' | 'genre' | 'status'>>) => Promise<void>
  onDuplicate: (id: string) => Promise<void>
  onArchive: (id: string) => Promise<void>
  onRestore: (id: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
  onUploadCover: (id: string, file: File) => Promise<void>
  onExportBackup: (id: string) => Promise<void>
  onRestoreBackup: (file: File) => Promise<void>
  onError: (error: string) => void
}) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'opened' | 'created' | 'updated' | 'name'>('opened')
  const [showArchived, setShowArchived] = useState(false)
  const [editing, setEditing] = useState<Project | null>(null)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [genre, setGenre] = useState('')
  const [status, setStatus] = useState('in development')
  const [busy, setBusy] = useState(false)
  const [menuId, setMenuId] = useState('')
  const backupInputRef = useRef<HTMLInputElement>(null)

  const visibleProjects = useMemo(() => projects.filter((item) => Boolean(item.archived_at) === showArchived)
    .filter((item) => `${item.name} ${item.description} ${item.genre ?? ''} ${item.status ?? ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => sort === 'name'
      ? a.name.localeCompare(b.name)
      : sort === 'created'
        ? (b.created_at ?? '').localeCompare(a.created_at ?? '')
        : sort === 'updated'
          ? (b.updated_at ?? '').localeCompare(a.updated_at ?? '')
          : (b.last_opened_at ?? b.updated_at ?? '').localeCompare(a.last_opened_at ?? a.updated_at ?? '')),
  [projects, query, showArchived, sort])

  function editProject(item: Project) {
    setEditing(item)
    setName(item.name)
    setDescription(item.description)
    setGenre(item.genre ?? '')
    setStatus(item.status ?? 'in development')
    setMenuId('')
  }

  async function saveProject(event: React.FormEvent) {
    event.preventDefault()
    if (!editing || !name.trim()) return
    setBusy(true)
    try {
      await onUpdate(editing.id, { name: name.trim(), description: description.trim(), genre: genre.trim(), status })
      setEditing(null)
    } finally { setBusy(false) }
  }

  return <section className="project-library" id="project-library">
    <div className="section-title-row">
      <div><div className="eyebrow">YOUR CREATIVE UNIVERSE</div><h2>{showArchived ? 'Archived projects' : 'Project library'}</h2></div>
      <button className="text-button" onClick={onNewProject}>New project <Plus size={15} /></button>
    </div>
    <div className="project-library-toolbar">
      <label className="project-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a story…" aria-label="Search projects" /></label>
      <label className="project-sort">Sort by <select value={sort} onChange={(event) => setSort(event.target.value as typeof sort)}><option value="opened">Last opened</option><option value="updated">Last modified</option><option value="created">Creation date</option><option value="name">Name</option></select></label>
      <button className="button subtle small" onClick={() => backupInputRef.current?.click()}><ArrowDownToLine size={12} /> Restore backup</button><input ref={backupInputRef} type="file" accept=".zip,application/zip" hidden onChange={(event) => { const file = event.target.files?.[0]; if (file) void onRestoreBackup(file); event.target.value = '' }} />
      <button className="button subtle small" onClick={() => { setShowArchived((value) => !value); setQuery('') }}>{showArchived ? 'Active projects' : `Archive (${projects.filter((item) => item.archived_at).length})`}</button>
    </div>
    {visibleProjects.length ? <div className="project-card-grid">{visibleProjects.map((item) => <article className={`project-card ${item.id === activeId ? 'current' : ''}`} key={item.id}>
      <div className="project-card-cover"><ProjectCover token={token} project={item} onError={onError} /><span className="project-status">{item.status || 'in development'}</span><div className="project-card-menu-wrap"><button className="icon-button" onClick={() => setMenuId((current) => current === item.id ? '' : item.id)} aria-label={`Options for ${item.name}`}><MoreHorizontal size={18} /></button>{menuId === item.id && <div className="project-card-menu">
        <button onClick={() => editProject(item)}>Edit details</button>
        <button onClick={() => { setMenuId(''); void onDuplicate(item.id) }}>Duplicate project</button>
        <button onClick={() => { setMenuId(''); void onExportBackup(item.id) }}>Download project backup</button>
        {item.archived_at ? <button onClick={() => { setMenuId(''); void onRestore(item.id) }}>Restore project</button> : <button onClick={() => { setMenuId(''); void onArchive(item.id) }}>Archive project</button>}
        <button className="danger-text" onClick={() => { setMenuId(''); if (window.confirm(`Permanently delete “${item.name}” and its recordings, ideas, and screenplays? This cannot be undone.`)) void onDelete(item.id) }}>Delete permanently</button>
      </div>}</div></div>
      <div className="project-card-body"><div className="project-card-meta"><span>{item.genre || 'Untitled genre'}</span><span>{item.idea_count ?? 0} ideas</span></div><h3>{item.name}</h3><p>{item.description || 'A story still taking shape.'}</p><div className="project-card-footer"><small>{item.updated_at ? `Edited ${new Date(item.updated_at).toLocaleDateString()}` : 'New project'}</small><button className="text-button" onClick={() => onSelect(item.id)}>Open story <span>→</span></button></div></div>
    </article>)}</div> : <div className="project-library-empty">{query ? 'No projects match your search.' : showArchived ? 'Your archive is quiet for now.' : 'Your next story can begin whenever you are.'}</div>}
    {editing && <Modal title="Edit project" onClose={() => setEditing(null)}><form className="modal-form" onSubmit={(event) => void saveProject(event)}>
      <label>Project name<input autoFocus value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required /></label>
      <label>Genre<input value={genre} onChange={(event) => setGenre(event.target.value)} maxLength={80} placeholder="Drama, documentary, fantasy…" /></label>
      <label>Development status<select value={status} onChange={(event) => setStatus(event.target.value)}><option>in development</option><option>research</option><option>outlining</option><option>writing</option><option>production</option><option>complete</option></select></label>
      <label>Description<textarea rows={3} value={description} onChange={(event) => setDescription(event.target.value)} maxLength={2000} /></label>
      <label>Cover image<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) void onUploadCover(editing.id, file) }} /></label>
      <div className="form-actions"><button type="button" className="button subtle small" onClick={() => setEditing(null)}>Cancel</button><button type="submit" className="button primary small" disabled={busy}>{busy ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} Save project</button></div>
    </form></Modal>}
  </section>
}

function ProjectCover({ token, project, onError }: { token: string; project: Project; onError: (error: string) => void }) {
  const [coverUrl, setCoverUrl] = useState('')
  useEffect(() => {
    if (!project.cover_image) {
      setCoverUrl('')
      return
    }
    let active = true
    let objectUrl = ''
    api.projectCover(token, project.id).then((url) => {
      objectUrl = url
      if (active) setCoverUrl(url)
      else URL.revokeObjectURL(url)
    }).catch((problem) => {
      if (active && (!(problem instanceof ApiError) || problem.status !== 404)) onError(messageFrom(problem))
    })
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [project.cover_image, project.id, token])
  return coverUrl ? <img src={coverUrl} alt="" /> : <div className="project-cover-fallback"><div className="cover-glow" /><div className="cover-mark">P<span>·</span></div></div>
}

function RecentVisualTile({ token, projectId, visual, onError, onClick }: {
  token: string
  projectId: string
  visual: VisualReference
  onError: (error: string) => void
  onClick: () => void
}) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let active = true
    let objectUrl = ''
    if (!visual.has_image) { setUrl(''); return }
    api.visualReferenceImage(token, projectId, visual.id).then((value) => {
      objectUrl = value
      if (active) setUrl(value)
      else URL.revokeObjectURL(value)
    }).catch((problem) => active && onError(messageFrom(problem)))
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [projectId, token, visual.id, visual.has_image])
  return <button className="recent-inspiration-tile" onClick={onClick}><div>{url ? <img src={url} alt="" /> : <Images size={17} />}</div><span><strong>{visual.title}</strong><small>{visual.category}</small></span></button>
}

function CreativeInbox({ token, projects, onError, onNotice, onCreateProject }: {
  token: string
  projects: Project[]
  onError: (error: string) => void
  onNotice: (notice: string) => void
  onCreateProject: (itemId: string, values: { name: string; description: string; genre: string }) => Promise<void>
}) {
  const [items, setItems] = useState<InboxItem[]>([])
  const [query, setQuery] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('thought')
  const [audioFile, setAudioFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [linking, setLinking] = useState<InboxItem | null>(null)
  const [projectIds, setProjectIds] = useState<string[]>([])
  const [creating, setCreating] = useState<InboxItem | null>(null)
  const [projectName, setProjectName] = useState('')
  const [projectDescription, setProjectDescription] = useState('')
  const [projectGenre, setProjectGenre] = useState('')

  const refresh = useCallback(async () => {
    try {
      const result = await api.inbox(token, query, showArchived)
      setItems(result.filter((item) => Boolean(item.archived_at) === showArchived))
    }
    catch (problem) { onError(messageFrom(problem)) }
  }, [onError, query, showArchived, token])
  useEffect(() => { void refresh() }, [refresh])

  async function capture(event: React.FormEvent) {
    event.preventDefault()
    if (!title.trim()) return
    setBusy(true)
    try {
      const item = await api.createInboxItem(token, { title: title.trim(), description: description.trim(), category })
      if (audioFile) await api.uploadInboxRecording(token, item.id, audioFile)
      setTitle('')
      setDescription('')
      setAudioFile(null)
      await refresh()
      onNotice(audioFile ? 'Thought and original recording saved to your inbox. Transcription is manual and uses no AI credits.' : 'Thought saved in your Creative Inbox.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function toggleImportant(item: InboxItem) {
    try {
      await api.updateInboxItem(token, item.id, { important: !item.important })
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function archiveItem(item: InboxItem) {
    try {
      if (item.archived_at) await api.restoreInboxItem(token, item.id)
      else await api.archiveInboxItem(token, item.id)
      await refresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function deleteItem(item: InboxItem) {
    if (!window.confirm(`Permanently delete “${item.title}” and its original audio?`)) return
    try {
      await api.deleteInboxItem(token, item.id)
      await refresh()
      onNotice('Inbox idea and its associated audio were deleted.')
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function attachAudio(item: InboxItem, file: File) {
    try {
      await api.uploadInboxRecording(token, item.id, file)
      await refresh()
      onNotice('Original recording saved. You can add a transcript without using AI.')
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function saveReferences(event: React.FormEvent) {
    event.preventDefault()
    if (!linking || projectIds.length === 0) return
    setBusy(true)
    try {
      await api.linkInboxToProjects(token, linking.id, projectIds)
      setLinking(null)
      await refresh()
      onNotice('Idea linked to the selected projects.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function submitNewProject(event: React.FormEvent) {
    event.preventDefault()
    if (!creating || !projectName.trim()) return
    setBusy(true)
    try {
      await onCreateProject(creating.id, { name: projectName.trim(), description: projectDescription.trim(), genre: projectGenre.trim() })
      setCreating(null)
      setProjectName('')
      setProjectDescription('')
      setProjectGenre('')
      await refresh()
    } finally { setBusy(false) }
  }

  return <div className="inbox-page">
    <div className="page-heading"><div><div className="eyebrow">A THOUGHT CAN ARRIVE ANYWHERE</div><h1>Creative <em>inbox.</em></h1><p>Capture first. Give it a home when the story starts to emerge. Original notes stay yours.</p></div></div>
    <form className="inbox-capture" onSubmit={(event) => void capture(event)}>
      <div className="capture-heading"><div className="capture-icon"><AudioLines size={17} /></div><div><h2>Catch a new thought</h2><p>No project needed. Nothing is sent to AI.</p></div></div>
      <input className="inbox-title-input" autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="A phrase, a scene, a small spark…" maxLength={200} required />
      <textarea value={description} onChange={(event) => setDescription(event.target.value)} rows={3} maxLength={10000} placeholder="Add a transcript, a detail, or the feeling you want to remember." />
      <div className="inbox-capture-footer"><select value={category} onChange={(event) => setCategory(event.target.value)} aria-label="Idea category"><option value="thought">Thought</option><option value="character">Character</option><option value="scene">Scene</option><option value="theme">Theme</option><option value="dialogue">Dialogue</option><option value="location">Location</option><option value="visual inspiration">Visual inspiration</option></select><label className="button outline small inbox-file-button"><Upload size={13} />{audioFile ? audioFile.name : 'Attach recording'}<input type="file" accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg" onChange={(event) => setAudioFile(event.target.files?.[0] ?? null)} /></label><button className="button primary small" type="submit" disabled={busy || !title.trim()}>{busy ? <LoaderCircle size={13} className="spin" /> : <Plus size={13} />} Save thought</button></div>
    </form>
    <div className="section-title-row"><div><div className="eyebrow">UNSORTED SPARKS</div><h2>{showArchived ? 'Archived thoughts' : 'Your Creative Inbox'}</h2></div><div className="inbox-list-actions"><button className="button subtle small" onClick={() => setShowArchived((value) => !value)}>{showArchived ? 'Active inbox' : 'View archive'}</button><label className="project-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search captured ideas…" aria-label="Search inbox" /></label></div></div>
    <div className="inbox-list">{items.length ? items.map((item) => <article className={`inbox-card ${item.important ? 'important' : ''}`} key={item.id}>
      <div className="inbox-card-heading"><span className={`inspector-category ${categoryColors[item.category.toLowerCase()] ?? 'pearl'}`}>{item.category}</span><small>{new Date(item.created_at).toLocaleString()}</small><button className={`small-icon-button ${item.important ? 'is-important' : ''}`} onClick={() => void toggleImportant(item)} aria-label={item.important ? 'Remove importance' : 'Mark important'} title="Mark important">✦</button></div>
      <h3>{item.title}</h3>{item.description && <p className="inbox-description">{item.description}</p>}
      {item.recordings.map((recording) => <InboxRecordingPlayer key={recording.id} token={token} recording={recording} onSave={async (transcript) => { await api.saveInboxTranscript(token, recording.id, transcript); await refresh() }} onError={onError} />)}
      {item.projects.length > 0 && <div className="inbox-linked-projects"><span>REFERENCED IN</span>{item.projects.map((linked) => <span className="linked-project-chip" key={linked.id}>{linked.name}</span>)}</div>}
      <div className="inbox-card-actions"><label className="text-button inbox-upload-action"><Upload size={12} /> Add audio<input type="file" accept="audio/*,.wav,.mp3,.m4a,.webm,.ogg" onChange={(event) => { const file = event.target.files?.[0]; if (file) void attachAudio(item, file); event.target.value = '' }} /></label><button className="text-button" onClick={() => { setLinking(item); setProjectIds(item.projects.map((project) => project.id)) }}><Link2 size={12} /> Link to projects</button><button className="text-button" onClick={() => { setCreating(item); setProjectName(item.title) }}><Plus size={12} /> Create a project</button><button className="text-button" onClick={() => void archiveItem(item)}>{item.archived_at ? 'Restore' : 'Archive'}</button><button className="text-button danger-text" onClick={() => void deleteItem(item)}>Delete</button></div>
    </article>) : <div className="project-library-empty">{query ? 'No captured ideas match your search.' : showArchived ? 'No archived thoughts.' : 'Your inbox is a quiet place to begin. Capture a thought above.'}</div>}</div>
    {linking && <Modal title="Reference this idea in projects" onClose={() => setLinking(null)}><form className="modal-form" onSubmit={(event) => void saveReferences(event)}><p className="settings-help">The original thought stays in your inbox. Select one or more projects to create linked references.</p>{projects.length ? projects.map((project) => <label className="project-check" key={project.id}><input type="checkbox" checked={projectIds.includes(project.id)} onChange={(event) => setProjectIds((current) => event.target.checked ? [...current, project.id] : current.filter((id) => id !== project.id))} />{project.name}</label>) : <p>No active projects yet.</p>}<div className="form-actions"><button type="button" className="button subtle small" onClick={() => setLinking(null)}>Cancel</button><button className="button primary small" type="submit" disabled={!projectIds.length || busy}>Link idea</button></div></form></Modal>}
    {creating && <Modal title="Let this idea become a project" onClose={() => setCreating(null)}><form className="modal-form" onSubmit={(event) => void submitNewProject(event)}><label>Project name<input autoFocus value={projectName} onChange={(event) => setProjectName(event.target.value)} required /></label><label>Genre<input value={projectGenre} onChange={(event) => setProjectGenre(event.target.value)} placeholder="Optional" /></label><label>Project description<textarea rows={3} value={projectDescription} onChange={(event) => setProjectDescription(event.target.value)} placeholder="Optional context" /></label><div className="form-actions"><button type="button" className="button subtle small" onClick={() => setCreating(null)}>Cancel</button><button className="button primary small" type="submit" disabled={busy}>Create project</button></div></form></Modal>}
  </div>
}

function InboxRecordingPlayer({ token, recording, onSave, onError }: {
  token: string
  recording: InboxItem['recordings'][number]
  onSave: (transcript: string) => Promise<void>
  onError: (error: string) => void
}) {
  const [url, setUrl] = useState('')
  const [transcript, setTranscript] = useState(recording.transcript)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    let active = true
    let objectUrl = ''
    api.inboxRecordingAudio(token, recording.id).then((value) => {
      objectUrl = value
      if (active) setUrl(value)
      else URL.revokeObjectURL(value)
    }).catch((problem) => active && onError(messageFrom(problem)))
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [recording.id, token])
  return <div className="inbox-recording"><div><Headphones size={14} /> <strong>{recording.filename}</strong></div>{url && <audio controls src={url} />}{recording.transcript ? <p>{recording.transcript}</p> : editing ? <div className="manual-transcript"><textarea value={transcript} onChange={(event) => setTranscript(event.target.value)} rows={3} placeholder="Type a transcript. It will remain separate from the original audio." /><div className="form-actions"><button className="button subtle small" onClick={() => setEditing(false)}>Cancel</button><button className="button primary small" disabled={busy || !transcript.trim()} onClick={() => { setBusy(true); void onSave(transcript.trim()).then(() => setEditing(false)).catch((problem) => onError(messageFrom(problem))).finally(() => setBusy(false)) }}>{busy ? <LoaderCircle size={12} className="spin" /> : <Check size={12} />} Save transcript</button></div></div> : <button className="text-button" onClick={() => setEditing(true)}>Add transcript manually</button>}</div>
}

function GlobalMemoryPage({ token }: { token: string }) {
  const [memory, setMemory] = useState<GlobalMemory | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { api.globalMemory(token).then(setMemory).catch((problem) => setError(messageFrom(problem))) }, [token])
  const ideas = memory?.ideas.filter((idea) => `${idea.title} ${idea.description} ${idea.category} ${idea.project_name}`.toLowerCase().includes(query.toLowerCase())) ?? []
  const referenceGroups = useMemo(() => {
    const groups = new globalThis.Map<string, { id: string; title: string; projects: Set<string> }>()
    memory?.references.forEach((reference) => {
      const group = groups.get(reference.id) ?? { id: reference.id, title: reference.title, projects: new Set<string>() }
      group.projects.add(reference.project_name)
      groups.set(reference.id, group)
    })
    return Array.from(groups.values())
  }, [memory?.references])
  return <div className="global-memory-page">
    <div className="page-heading"><div><div className="eyebrow">PATTERNS ACROSS YOUR STORIES</div><h1>Creative <em>memory.</em></h1><p>A private, cross-project index of what you have actually captured. No AI analysis runs here.</p></div></div>
    {error && <div className="global-alert" role="alert">{error}</div>}
    {!memory ? <div className="empty-loading"><LoaderCircle className="spin" /> Gathering your creative memory…</div> : <>
      <div className="global-memory-stats">{memory.categories.map((item) => <div className="memory-stat-card" key={item.category}><span>{item.category}</span><strong>{item.idea_count}</strong><small>across {item.project_count} {item.project_count === 1 ? 'project' : 'projects'}</small></div>)}</div>
      <section className="recurring-patterns"><div className="eyebrow">RECURRING CREATIVE THREADS</div><h2>Ideas that echo</h2>{memory.recurring_patterns.length ? memory.recurring_patterns.map((pattern) => <div className="recurring-row" key={pattern.category}><span className={`context-bullet ${categoryColors[pattern.category] ?? 'pearl'}`} /><strong>{pattern.category}</strong><span>{pattern.idea_count} ideas across {pattern.project_count} projects</span><small>{pattern.projects}</small></div>) : <p>As projects grow, shared categories and references will surface here. Nothing is merged automatically.</p>}</section>
      {referenceGroups.length > 0 && <section className="recurring-patterns"><div className="eyebrow">SHARED ORIGINAL THOUGHTS</div><h2>Referenced across stories</h2>{referenceGroups.map((reference) => <div className="recurring-row" key={reference.id}><Lightbulb size={14} /><strong>{reference.title}</strong><small>{Array.from(reference.projects).join(' · ')}</small></div>)}</section>}
      <div className="section-title-row"><div><div className="eyebrow">ORIGINAL CONTRIBUTIONS</div><h2>Across your projects</h2></div><label className="project-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search your creative memory…" /></label></div>
      <div className="global-idea-list">{ideas.map((idea) => <article key={`${idea.project_id}-${idea.id}`}><span className={`context-bullet ${categoryColors[idea.category.toLowerCase()] ?? 'pearl'}`} /><div><strong>{idea.title}</strong><p>{idea.description || 'No description'}</p><small>{idea.category} · {idea.project_name} · {idea.origin === 'ai' ? 'AI suggestion' : 'Original / transcript'}</small></div></article>)}{!ideas.length && <div className="project-library-empty">No ideas found.</div>}</div>
    </>}
  </div>
}

function TimelinePage({ token, project }: { token: string; project: Project }) {
  const [events, setEvents] = useState<TimelineEvent[]>([])
  const [error, setError] = useState('')
  const [milestoneOpen, setMilestoneOpen] = useState(false)
  const [milestoneTitle, setMilestoneTitle] = useState('')
  const [milestoneDetail, setMilestoneDetail] = useState('')
  useEffect(() => {
    setEvents([])
    api.timeline(token, project.id).then(setEvents).catch((problem) => setError(messageFrom(problem)))
  }, [project.id, token])
  async function addMilestone(event: React.FormEvent) {
    event.preventDefault()
    if (!milestoneTitle.trim()) return
    try {
      const created = await api.addTimelineMilestone(token, project.id, milestoneTitle.trim(), milestoneDetail.trim())
      setEvents((current) => [created, ...current])
      setMilestoneOpen(false)
      setMilestoneTitle('')
      setMilestoneDetail('')
    } catch (problem) { setError(messageFrom(problem)) }
  }
  return <div className="timeline-page"><div className="page-heading"><div><div className="eyebrow">THE STORY OF HOW THE STORY GREW</div><h1>Creative <em>timeline.</em></h1><p>Original recordings, ideas, decisions and screenplay revisions for {project.name}.</p></div><button className="button outline" onClick={() => setMilestoneOpen(true)}><Plus size={14} /> Add milestone</button></div>
    {error && <div className="global-alert" role="alert">{error}</div>}
    <div className="timeline-list">{events.length ? events.map((event) => <article className="timeline-event" key={event.id}><span className="timeline-dot" /><div className="timeline-event-meta"><span>{event.event_type}</span><time>{new Date(event.created_at).toLocaleString()}</time></div><h3>{event.title}</h3>{event.detail && <p>{event.detail}</p>}<small>{event.origin === 'ai' ? 'AI-generated material' : event.origin === 'transcript' ? 'From original recording' : 'Your creative record'}</small></article>) : <div className="project-library-empty">Your project timeline will appear as you record thoughts, develop ideas, and revise documents.</div>}</div>
    {milestoneOpen && <Modal title="Mark a story milestone" onClose={() => setMilestoneOpen(false)}><form className="modal-form" onSubmit={(event) => void addMilestone(event)}><label>Milestone<input autoFocus value={milestoneTitle} onChange={(event) => setMilestoneTitle(event.target.value)} placeholder="A decision, breakthrough, or turning point" required /></label><label>Notes<textarea rows={3} value={milestoneDetail} onChange={(event) => setMilestoneDetail(event.target.value)} /></label><div className="form-actions"><button type="button" className="button subtle small" onClick={() => setMilestoneOpen(false)}>Cancel</button><button className="button primary small" type="submit">Save milestone</button></div></form></Modal>}
  </div>
}

function RecentRecordings({ recordings, projectId, token, onRefresh, onError, onNotice }: {
  recordings: Recording[]
  projectId: string
  token: string
  onRefresh: () => Promise<void>
  onError: (error: string) => void
  onNotice: (notice: string) => void
}) {
  const [activeId, setActiveId] = useState('')
  const [transcript, setTranscript] = useState('')
  const [busy, setBusy] = useState(false)

  async function save(recordingId: string) {
    if (!transcript.trim()) return
    setBusy(true)
    try {
      await api.saveTranscript(token, projectId, recordingId, transcript.trim())
      setActiveId('')
      setTranscript('')
      await onRefresh()
      onNotice('Transcript saved separately from the original recording.')
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  return <section className="recordings-section"><div className="section-title-row compact"><div><div className="eyebrow">ORIGINAL AUDIO, KEPT SAFE</div><h2>Voice notes</h2></div><span className="recording-count">{recordings.length.toString().padStart(2, '0')} recordings</span></div><div className="recording-list">{recordings.slice(0, 3).map((recording) => <div className="recording-row" key={recording.id}><div className="recording-row-icon"><Headphones size={15} /></div><div className="recording-row-copy"><strong>{recording.filename}</strong><small>{new Date(recording.created_at).toLocaleString()} · {recording.transcription_status.replace(/_/g, ' ')}</small>{recording.transcript && <p>{recording.transcript}</p>}{activeId === recording.id && <div className="manual-transcript"><textarea autoFocus value={transcript} onChange={(event) => setTranscript(event.target.value)} rows={3} placeholder="Type the words from this recording. The audio remains unchanged." /><div className="form-actions"><button type="button" className="button subtle small" onClick={() => setActiveId('')}>Cancel</button><button type="button" className="button primary small" disabled={busy || !transcript.trim()} onClick={() => void save(recording.id)}>{busy ? <LoaderCircle size={13} className="spin" /> : <Check size={13} />} Save transcript</button></div></div>}</div>{!recording.transcript && activeId !== recording.id && <button className="text-button transcript-action" onClick={() => { setActiveId(recording.id); setTranscript('') }}>Add transcript <Plus size={13} /></button>}</div>)}</div></section>
}

function IdeaMap({ memory, token, onRefresh, onError }: { memory: Memory; token: string; onRefresh: () => Promise<void>; onError: (error: string) => void }) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('all')
  const [perspective, setPerspective] = usePlace<MapPerspective>('perspective'+memory.project.id,'universe')
  const [focusMode, setFocusMode] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)
  const [nodes, setNodes] = useState<IdeaNode[]>([])
  const [edges, setEdges] = useState<Edge[]>([])
  const [selected, setSelected] = useState<Idea | null>(()=>memory.ideas.find(i=>i.id===localStorage.getItem('pearl:node'+memory.project.id))||null)
  useEffect(()=>{localStorage.setItem('pearl:node'+memory.project.id,selected?.id||'')},[selected,memory.project.id])
  const cameraKey='pearl:camera'+memory.project.id+perspective
  const camera=useMemo(()=>{try{return JSON.parse(localStorage.getItem(cameraKey)||'null')}catch{return null}},[cameraKey])
  const [depth,step]=useState(1)
  const [relation,limit]=useState('')
  const [showLinks,show]=usePlace<string>('hints'+memory.project.id,'yes')
  const smart=showLinks==='yes'
  const toggle=(on:boolean)=>show(on?'yes':'no')
  const [dimension,dimensionSet]=useState('')
  const [beats,setBeats]=useState<import('./api').SceneCard[]>([])
  useEffect(()=>{api.scenes(token,memory.project.id).then(setBeats).catch(e=>onError(String(e)))},[token,memory.project.id,onError])
  const matches=useMemo(()=>{
    if(!dimension)return null
    const [field,needle]=dimension.split(/:(.*)/)
    const matching=beats.filter(b=>(field==='tone'?b.emotional_tone:b.dramatic_purpose)===needle)
    const seeds=new Set(matching.map(b=>b.id))
    const result=new Set(seeds)
    for(const c of memory.connections){
      if(seeds.has(c.source_id))result.add(c.target_id)
      if(seeds.has(c.target_id))result.add(c.source_id)
    }
    return result
  },[dimension,beats,memory.connections])
  const guesses=useMemo(()=>smart?suggest(memory):[],[memory,smart])
  const links=useMemo(()=>[...memory.connections,...guesses].filter(c=>!relation||c.label.toLowerCase().includes(relation.toLowerCase())),[memory.connections,guesses,relation])
  const [selectedConnectionId, setSelectedConnectionId] = useState('')
  const [connectionLabel, setConnectionLabel] = useState('')
  const [history, setHistory] = useState<{ before: PositionSnapshot; after: PositionSnapshot }[]>([])
  const [historyCursor, setHistoryCursor] = useState(0)
  const [recordingUrl, setRecordingUrl] = useState('')
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editCategory, setEditCategory] = useState('thought')
  const [editStatus, setEditStatus] = useState('active')
  const [filters, showFilters] = useState(false)
  const [list, setList] = useState(false)
  const [saving,setSaving]=useState(false)
  const [suggestions,viewSuggestions]=useState(false)
  const [addAt,place]=useState<{x:number;y:number}>()
  const flow = useRef<ReactFlowInstance<IdeaNode,Edge>>()
  const [locate,go]=useState('')
  const [exportOpen,openExport]=useState(false)
  const linker=useLinker(memory.ideas,memory,async id=>{
    await onRefresh()
    setSelectedConnectionId('')
    setSelected(memory.ideas.find(i=>i.id===id)||null)
    setEditing(false)
    viewSuggestions(false)
  })
  const [showAddIdea, setShowAddIdea] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newCategory, setNewCategory] = useState('thought')
  const mapRef = useRef<HTMLDivElement>(null)
  const dragStartRef = useRef<PositionSnapshot | null>(null)
  const nodeOpen = useCallback((idea:Idea)=>{
    if(linker.pick(idea.id))return
    setSelectedConnectionId('')
    setSelected(idea)
    setEditing(false)
  },[linker.pick])
  const counts=useMemo(()=>{
    const counts=new window.Map<string,number>()
    memory.connections.forEach(c=>[c.source_id,c.target_id].forEach(id=>counts.set(id,(counts.get(id)||0)+1)))
    return counts
  },[memory.connections])
  function clear(){
    setPerspective('universe');setQuery('');setFilter('all');setFocusMode(false);dimensionSet('');limit('');step(1)
  }
  function fit(){
    void flow.current?.fitView({padding:.15,maxZoom:1.12,duration:travel()})
  }
  function visit(idea:Idea){
    if(linker.pick(idea.id))return
    if(!filtered.some(i=>i.id===idea.id))clear()
    nodeOpen(idea);setList(false);go(idea.id)
  }
  function startLink(){
    setSelectedConnectionId('');setEditing(false);showFilters(false)
    if(list||filtered.length<2)linker.open(selected?.id)
    else linker.start(selected?.id)
  }
  function openLink(id:string,label:string){
    linker.cancel();setSelectedConnectionId(id);setConnectionLabel(label)
  }
  function startAdd(pos?:{x:number;y:number}){
    linker.cancel();place(pos)
    if(!newTitle&&!newDescription)setNewCategory(filter!=='all'?filter:perspective==='characters'?'character':perspective==='themes'?'theme':perspective==='locations'?'location':'thought')
    setShowAddIdea(true)
  }
  const perspectiveIdeas = useMemo(() => memory.ideas.filter((idea) => {
    const category = idea.category.toLowerCase()
    if (perspective === 'characters') return category === 'character'
    if (perspective === 'narrative') return ['scene', 'thought', 'dialogue'].includes(category)
    if (perspective === 'themes') return category.includes('theme') || category.includes('symbol')
    if (perspective === 'locations') return category.includes('location') || category.includes('world')
    if (perspective === 'visual') return category.includes('visual') || category.includes('inspiration')
    if (perspective === 'unfinished') return ['unfinished', 'unexplored'].includes((idea.status ?? '').toLowerCase())
    return true
  }), [memory.ideas, perspective])
  const focusIds = useMemo(() => {
    if (!focusMode || !selected) return relation?new Set(links.flatMap(c=>[c.source_id,c.target_id])):null
    const ids = new Set([selected.id])
    for(let i=0;i<depth;i++){
      const before=new Set(ids)
      links.forEach(c=>{if(before.has(c.source_id))ids.add(c.target_id);if(before.has(c.target_id))ids.add(c.source_id)})
    }
    return ids
  }, [focusMode, links, selected,depth,relation])
  const filtered = useMemo(() => memory.ideas.filter((idea) => {
    if (!perspectiveIdeas.some((item) => item.id === idea.id)) return false
    const matchesCategory = filter === 'all' || idea.category.toLowerCase() === filter
    const matchesQuery = !query || `${idea.title} ${idea.description} ${idea.category}`.toLowerCase().includes(query.toLowerCase())
    const matchesFocus = !focusIds || focusIds.has(idea.id)
    return matchesCategory && matchesQuery && matchesFocus && (!matches||matches.has(idea.id))
  }).sort((a, b) => perspective === 'timeline' ? a.created_at.localeCompare(b.created_at) : 0),
  [memory.ideas, filter, query, perspective, perspectiveIdeas, focusIds,matches])
  const categories = useMemo(() => Array.from(new Set(perspectiveIdeas.map((idea) => idea.category.toLowerCase()))).sort(), [perspectiveIdeas])
  const selectedConnection = memory.connections.find((edge) => edge.id === selectedConnectionId)

  useEffect(() => {
    const validIds = new Set(filtered.map((idea) => idea.id))
    const savedNodes = filtered.map((idea, index) => ({
      id: idea.id,
      type: 'idea',
      position: perspective === 'timeline'
        ? { x: 80 + index * 235, y: 180 }
        : { x: Number.isFinite(idea.x) ? idea.x : 80 + (index % 4) * 245, y: Number.isFinite(idea.y) ? idea.y : 70 + Math.floor(index / 4) * 170 },
      data: { idea, count:counts.get(idea.id)||0, onOpen: nodeOpen },
    })) as IdeaNode[]
    // Reading or filtering a project must never write new positions.
    const near=new Set(links.filter(c=>selected&&[c.source_id,c.target_id].includes(selected.id)).flatMap(c=>[c.source_id,c.target_id]))
    const anchor=linker.picking??selected?.id
    const inspecting=selected&&validIds.has(selected.id)&&linker.picking===null
    setNodes(savedNodes.map(n=>({...n,className:n.id===anchor?'u-selected':inspecting&&near.size&&!near.has(n.id)?'u-muted':''})))
    setEdges(links.filter(c=>validIds.has(c.source_id)&&validIds.has(c.target_id)).map(c=>{
      const guess=c.id.startsWith('guess:')
      const hot=selectedConnectionId===c.id||inspecting&&[c.source_id,c.target_id].includes(selected.id)
      return {id:c.id,source:c.source_id,target:c.target_id,label:c.label,
        interactionWidth:26,style:{strokeDasharray:guess?'6 5':undefined,stroke:guess?'var(--u-guess)':'var(--accent)',strokeWidth:hot?3:2,opacity:inspecting&&!hot?.26:.95},
        labelStyle:{fontSize:12,fill:'var(--ink)'},labelBgStyle:{fill:'var(--panel-strong)'},labelBgBorderRadius:6}
    }))
  },[filtered,links,counts,nodeOpen,perspective,selected?.id,selectedConnectionId,linker.picking])
  const hasFilters=filter!=='all'||!!query||!!dimension||!!relation||focusMode||perspective!=='universe'
  const previousFilter=useRef('')
  useEffect(()=>{
    const key=JSON.stringify([filter,query,dimension,relation,focusMode,depth,perspective,focusMode?selected?.id:''])
    const changed=!!previousFilter.current&&previousFilter.current!==key
    previousFilter.current=key
    if(list)return
    if(!locate&&!changed&&(!hasFilters||!filtered.length))return
    const handle=window.setTimeout(()=>{
      if(locate){
        const node=flow.current?.getNode(locate)
        if(node)void flow.current?.setCenter(node.position.x+92,node.position.y+57,{zoom:1.05,duration:travel()})
        go('')
      }else fit()
    },110)
    return()=>clearTimeout(handle)
  },[filter,query,dimension,relation,focusMode,depth,perspective,focusMode?selected?.id:'',list,locate,filtered.length])
  useEffect(()=>{
    if(!selected||filtered.some(i=>i.id===selected.id)||locate||editing)return
    setSelected(null);setFocusMode(false)
  },[filtered,selected,locate,editing])

  useEffect(() => {
    const onFullscreenChange = () => setFullScreen(document.fullscreenElement === mapRef.current)
    document.addEventListener('fullscreenchange', onFullscreenChange)
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange)
  }, [])

  useEffect(() => {
    setRecordingUrl('')
    let active = true
    let objectUrl = ''
    if (!selected?.source_recording_id) return () => { active = false }
    api.recordingAudio(token, selected.source_recording_id).then((url) => {
      objectUrl = url
      if (active) setRecordingUrl(url)
      else URL.revokeObjectURL(url)
    }).catch((problem) => onError(messageFrom(problem)))
    return () => {
      active = false
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selected?.source_recording_id, token])

  async function saveIdea() {
    if (!selected) return
    try {
      await api.patchIdea(token, memory.project.id, selected.id, {
        title: editTitle,
        description: editDescription,
        category: editCategory,
        status: editStatus,
      })
      setEditing(false)
      await onRefresh()
      setSelected({ ...selected, title: editTitle, description: editDescription, category: editCategory, status: editStatus })
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function addIdea(event: React.FormEvent) {
    event.preventDefault()
    if (!newTitle.trim()) return
    const titleKey = newTitle.trim().toLocaleLowerCase()
    if (memory.ideas.some((idea) => idea.title.trim().toLocaleLowerCase() === titleKey)) {
      onError('An idea with this title already exists in the project.')
      return
    }
    try {
      if(saving)return
      setSaving(true)
      const created = await api.createIdea(token, memory.project.id, {
        ...addAt,
        title: newTitle.trim(),
        description: newDescription.trim(),
        category: newCategory,
        origin: 'user',
        source_recording_id: null,
        status: 'unexplored',
      })
      setShowAddIdea(false);clear();setList(false);place(undefined);setSelectedConnectionId('');setEditing(false)
      setNewTitle('')
      setNewDescription('')
      await onRefresh()
      setSelected(created);go(created.id)
    } catch (problem) { onError(messageFrom(problem)) }finally{setSaving(false)}
  }

  async function dragStop(_: MouseEvent | TouchEvent, node: IdeaNode) {
    if(perspective==='timeline')return
    let position = { ...node.position }
    const occupied = nodes.filter((item) => item.id !== node.id)
    while (occupied.some((item) => Math.abs(item.position.x - position.x) < 190 && Math.abs(item.position.y - position.y) < 120)) {
      position.x += 250
    }
    if (position.x !== node.position.x) {
      setNodes((current) => current.map((item) => item.id === node.id ? { ...item, position } : item))
    }
    const before = dragStartRef.current ?? positionSnapshot(nodes)
    const after = { ...before, [node.id]: position }
    recordHistory(before, after)
    dragStartRef.current = null
    try {
      await api.patchIdea(token, memory.project.id, node.id, position)
      await onRefresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  function positionSnapshot(items: IdeaNode[]): PositionSnapshot {
    return Object.fromEntries(items.map((item) => [item.id, { ...item.position }]))
  }

  function recordHistory(before: PositionSnapshot, after: PositionSnapshot) {
    const next = [...history.slice(0, historyCursor), { before, after }].slice(-30)
    setHistory(next)
    setHistoryCursor(next.length)
  }

  async function restorePositions(snapshot: PositionSnapshot) {
    setNodes((current) => current.map((node) => snapshot[node.id] ? { ...node, position: snapshot[node.id] } : node))
    try {
      await Promise.all(Object.entries(snapshot).map(([id, position]) =>
        api.patchIdea(token, memory.project.id, id, position)))
      await onRefresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  function undoLayout() {
    if (historyCursor < 1) return
    const entry = history[historyCursor - 1]
    setHistoryCursor(historyCursor - 1)
    void restorePositions(entry.before)
  }

  function redoLayout() {
    if (historyCursor >= history.length) return
    const entry = history[historyCursor]
    setHistoryCursor(historyCursor + 1)
    void restorePositions(entry.after)
  }

  async function autoArrange() {
    const before = positionSnapshot(nodes)
    const sorted = perspective === 'timeline'
      ? [...filtered].sort((a, b) => a.created_at.localeCompare(b.created_at))
      : [...filtered].sort((a, b) => a.category.localeCompare(b.category) || a.created_at.localeCompare(b.created_at))
    const categoriesInOrder = Array.from(new Set(sorted.map((idea) => idea.category)))
    const after: PositionSnapshot = {}
    sorted.forEach((idea, index) => {
      const row = perspective === 'timeline' ? 0 : categoriesInOrder.indexOf(idea.category)
      const col = perspective === 'timeline' ? index : sorted.slice(0, index).filter((item) => item.category === idea.category).length
      after[idea.id] = { x: 80 + col * 250, y: 75 + row * 165 }
    })
    setNodes((current) => current.map((node) => after[node.id] ? { ...node, position: after[node.id] } : node))
    recordHistory(before, after)
    window.setTimeout(fit,80)
    try {
      await Promise.all(Object.entries(after).map(([id, position]) => api.patchIdea(token, memory.project.id, id, position)))
      await onRefresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await mapRef.current?.requestFullscreen()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  function downloadGraph(format: 'json' | 'svg') {
    openExport(false)
    const mapNodes = nodes.map((node) => ({
      id: node.id, title: node.data.idea.title, description: node.data.idea.description,
      category: node.data.idea.category, origin: node.data.idea.origin, status: node.data.idea.status,
      position: node.position, created_at: node.data.idea.created_at,
    }))
    let content: string
    let mimeType: string
    let extension: string
    if (format === 'json') {
      content = JSON.stringify({ project: memory.project.name, perspective, nodes: mapNodes, connections: edges.map(({ id, source, target, label }) => ({ id, source, target, label })) }, null, 2)
      mimeType = 'application/json'
      extension = 'json'
    } else {
      const left=Math.min(0,...nodes.map(n=>n.position.x-32)),top=Math.min(0,...nodes.map(n=>n.position.y-32))
      const width = Math.max(1000, ...nodes.map((node) => node.position.x + 230))-left
      const height = Math.max(600, ...nodes.map((node) => node.position.y + 150))-top
      const xml = (value: string) => value.replace(/[<>&'"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char] ?? char)
      const edgeMarkup = edges.map((edge) => {
        const source = nodes.find((node) => node.id === edge.source)
        const target = nodes.find((node) => node.id === edge.target)
        if (!source || !target) return ''
        const x1 = source.position.x + 90
        const y1 = source.position.y + 50
        const x2 = target.position.x + 90
        const y2 = target.position.y + 50
        return `<path d="M ${x1} ${y1} C ${(x1 + x2) / 2} ${y1}, ${(x1 + x2) / 2} ${y2}, ${x2} ${y2}" fill="none" stroke="#b8ad9a" stroke-width="2"/><text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 8}" fill="#81796c" font-size="12" text-anchor="middle">${xml(String(edge.label ?? 'related'))}</text>`
      }).join('')
      const nodeMarkup = nodes.map((node) => {
        const idea = node.data.idea
        const colors: Record<string, string> = { character: '#e9e5f1', scene: '#e5e9dd', theme: '#efe3e4', dialogue: '#f1e9d8', location: '#e2e9ed' }
        const fill = colors[idea.category.toLowerCase()] ?? '#f0ede5'
        return `<g transform="translate(${node.position.x} ${node.position.y})"><rect width="183" height="106" rx="12" fill="${fill}" stroke="#cfc6b7"/><text x="14" y="27" fill="#827b70" font-size="10" letter-spacing="1">${xml(idea.category.toUpperCase())}</text><text x="14" y="52" fill="#393832" font-size="15" font-family="Georgia">${xml(idea.title.slice(0, 27))}</text><text x="14" y="76" fill="#89877f" font-size="10">${xml(idea.origin === 'ai' ? 'AI suggestion' : 'Your idea')}</text></g>`
      }).join('')
      content = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${left} ${top} ${width} ${height}"><rect x="${left}" y="${top}" width="100%" height="100%" fill="#f5f3ed"/>${edgeMarkup}${nodeMarkup}</svg>`
      mimeType = 'image/svg+xml'
      extension = 'svg'
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([content], { type: `${mimeType};charset=utf-8` }))
    link.download = `${memory.project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-map.${extension}`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  async function deleteSelectedIdea() {
    if (!selected || !window.confirm(`Move “${selected.title}” to Recently removed?`)) return
    try {
      await api.deleteIdea(token, memory.project.id, selected.id)
      setHistory([]);setHistoryCursor(0)
      setSelected(null)
      setFocusMode(false)
      await onRefresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function saveConnectionLabel(event: React.FormEvent) {
    event.preventDefault()
    if (!selectedConnection) return
    try {
      await api.updateConnection(token, memory.project.id, selectedConnection.id, connectionLabel.trim())
      setSelectedConnectionId('')
      await onRefresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  async function deleteSelectedConnection() {
    if (!selectedConnection || !confirm('Remove this link? Both ideas will stay on the map.')) return
    try {
      await api.deleteConnection(token, memory.project.id, selectedConnection.id)
      setSelectedConnectionId('')
      await onRefresh()
    } catch (problem) { onError(messageFrom(problem)) }
  }

  const related = selected ? memory.connections.filter((edge) => edge.source_id === selected.id || edge.target_id === selected.id)
    .map((edge) => memory.ideas.find((idea) => idea.id === (edge.source_id === selected.id ? edge.target_id : edge.source_id))).filter((idea): idea is Idea => Boolean(idea)) : []

  function closeDetail(){setSelected(null);setSelectedConnectionId('');setFocusMode(false);setEditing(false)}
  const titleOf=(id:string)=>memory.ideas.find(i=>i.id===id)?.title
  const filterCount=[dimension,relation,filter!=='all',perspective!=='universe'].filter(Boolean).length
  const picking=linker.picking!==null
  const rows=[...filtered].sort((a,b)=>a.title.localeCompare(b.title))
  const showIndex=(items:Idea[])=>items.map(i=><button className="u-entry" key={i.id} onClick={()=>visit(i)}>
   <i className={'u-dot '+(categoryColors[i.category.toLowerCase()]||'pearl')}/>
   <span><b>{i.title}</b><small>{i.category}</small></span><LocateFixed size={15}/>
  </button>)
  return (
   <div className={'map-page u-page '+(fullScreen?'fullscreen':'')} ref={mapRef}>
    <header className="workspace-heading u-header">
     <div><h1>Creative <em>universe.</em></h1>
     <p>Select a card to explore its links. Drag cards to arrange your map.</p></div>
     <div className="u-actions"><MapHelp/><button className="button primary" onClick={()=>startAdd()}><Plus size={16}/>Add an idea</button></div>
    </header>
    <div className="u-tools">
     <div className="u-modes">
      <button aria-pressed={!list} onClick={()=>setList(false)}><Network size={15}/> Map</button>
      <button aria-pressed={list} onClick={()=>{setList(true);linker.cancel();closeDetail()}}><List size={15}/> List</button>
     </div>
     <label className="u-search"><Search size={16}/><input aria-label="Search map" placeholder="Find an idea…" value={query} onChange={e=>setQuery(e.target.value)}/>{query&&<button aria-label="Clear search" onClick={()=>setQuery('')}><X size={15}/></button>}</label>
     <button aria-expanded={filters} onClick={()=>showFilters(!filters)}><SlidersHorizontal size={15}/> Filters{filterCount?' · '+filterCount:''}</button>
     {memory.ideas.length>1&&<button className="u-link" aria-pressed={picking} onClick={picking?linker.cancel:startLink}><Link2 size={16}/>Connect</button>}
     <div className="u-end">
     {!list&&<>
      <button disabled={!filtered.length||perspective==='timeline'} onClick={()=>void autoArrange()} title="Arrange by category"><LayoutGrid size={15}/>Arrange</button>
      <button onClick={fit} disabled={!filtered.length} title="Fit all visible cards"><Scan size={16}/>Fit</button>
      <button aria-label="Undo layout change" title="Undo move" disabled={!historyCursor} onClick={undoLayout}><Undo2 size={16}/></button>
      <button aria-label="Redo layout change" title="Redo move" disabled={historyCursor>=history.length} onClick={redoLayout}><Redo2 size={16}/></button></>}
      <button aria-label="Export map" title="Export map" disabled={!filtered.length} onClick={()=>openExport(true)}><ArrowDownToLine size={16}/></button>
      <button aria-label={fullScreen?'Exit full screen':'Full screen'} title="Full screen" onClick={()=>void toggleFullscreen()}>{fullScreen?<Minimize2 size={16}/>:<Maximize2 size={16}/>}</button>
     </div>
    </div>
    {filters&&<div className="u-filters">
      <label>View<select value={perspective} onChange={e=>{setPerspective(e.target.value as MapPerspective);setFilter('all');setFocusMode(false)}}>{mapPerspectives.map(item=><option key={item.id} value={item.id}>{item.id==='universe'?'All ideas':item.label}</option>)}</select></label>
      <label>Category<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">All categories</option>{categories.map(c=><option key={c} value={c}>{c}</option>)}</select></label>
      <label>Scene filters<select value={dimension} onChange={e=>dimensionSet(e.target.value)}><option value="">All tones and purposes</option>{['tone','purpose'].map(field=><optgroup key={field} label={field==='tone'?'Emotion':'Dramatic purpose'}>{Array.from(new Set(beats.map(b=>field==='tone'?b.emotional_tone:b.dramatic_purpose).filter(Boolean))).map(v=><option key={v} value={field+':'+v}>{v.slice(0,55)}</option>)}</optgroup>)}</select></label>
      <label>Connection label<input aria-label="Filter connections" placeholder="Any relationship" value={relation} onChange={e=>limit(e.target.value)}/></label>
      <button onClick={clear}>Clear filters</button>
    </div>}
    {linker.banner}
    {!picking&&<div className="u-key">
     <span>{filtered.length} of {memory.ideas.length} ideas</span>
     {hasFilters&&<button onClick={clear}><X size={13}/>Clear filters</button>}
     {focusMode&&selected&&<label>Links from {selected.title} <select value={depth} onChange={e=>step(Number(e.target.value))}>{Array.from({length:10},(_,i)=><option key={i} value={i+1}>{i+1} {i?'steps':'step'}</option>)}</select></label>}
     {perspective==='timeline'&&<small>Showing creation order</small>}
     <button className="u-suggestions" aria-label="Suggested links" aria-pressed={smart} onClick={()=>toggle(!smart)}><span className="dash"/> Suggested links {smart?'on':'off'}</button>
     {smart&&guesses.length>0&&<button onClick={()=>viewSuggestions(true)}>Review {guesses.length}<ArrowRight size={13}/></button>}
    </div>}
    <div className={'u-grid '+((selected||selectedConnection)&&!picking?'has-detail':'')}>
     <div className={'u-sky '+(picking?'is-picking':'')}>
      {!filtered.length?<GuideBlank filtered={!!memory.ideas.length} reset={clear} create={()=>startAdd()}/>:list?
        <div className="u-list">{rows.map(i=><div key={i.id}>
         <button onClick={()=>nodeOpen(i)} aria-pressed={selected?.id===i.id}><i className={'u-dot '+(categoryColors[i.category.toLowerCase()]||'pearl')}/><span><b>{i.title}</b><small>{i.category} · {counts.get(i.id)||0} links</small></span></button>
         <button onClick={()=>visit(i)} title="Find on map" aria-label={'Locate '+i.title}><LocateFixed size={16}/></button>
         {memory.ideas.length>1&&<button aria-label={'Connect '+i.title} onClick={()=>linker.open(i.id)}><Link2 size={16}/></button>}
        </div>)}</div>:
       <ReactFlow<IdeaNode,Edge> key={cameraKey} defaultViewport={camera||undefined}
         onInit={instance=>{flow.current=instance}}
         onMoveEnd={(_,v)=>{if(!query&&!dimension&&!relation&&!focusMode&&filter==='all')localStorage.setItem(cameraKey,JSON.stringify(v))}}
         nodes={nodes} edges={edges} nodeTypes={nodeTypes}
         onNodesChange={changes=>setNodes(current=>applyNodeChanges(changes,current) as IdeaNode[])}
         onEdgesChange={changes=>setEdges(current=>applyEdgeChanges(changes,current))}
         onConnect={e=>linker.open(e.source,e.target)}
         onPaneClick={()=>{if(!picking&&!editing)closeDetail()}}
         onDoubleClick={e=>{if((e.target as Element).classList.contains('react-flow__pane')&&!picking)startAdd(perspective==='timeline'?undefined:flow.current?.screenToFlowPosition({x:e.clientX,y:e.clientY}))}}
         onEdgeClick={(_,edge)=>edge.id.startsWith('guess:')?linker.open(edge.source,edge.target,'mentions'):openLink(edge.id,String(edge.label||'Related'))}
         onNodeDragStart={()=>{dragStartRef.current=positionSnapshot(nodes)}} onNodeDragStop={(event,n)=>void dragStop(event,n)}
         nodesDraggable={perspective!=='timeline'&&!picking} zoomOnDoubleClick={false} deleteKeyCode={null}
         fitView={!camera||hasFilters} fitViewOptions={{padding:.13,maxZoom:1.07}} minZoom={.12} maxZoom={2.2}
         proOptions={{hideAttribution:true}}>
         <Background variant={BackgroundVariant.Dots} gap={21} size={1.2} color="var(--u-grid)"/>
         {filtered.length>7&&<MiniMap pannable zoomable nodeColor="var(--accent)"/>}
         <Controls showInteractive={false}/>
       </ReactFlow>}
     </div>
     {picking?<aside className="u-pane u-directory"><div className="u-caption">Choose {linker.picking?'another idea':'an idea'}</div>{showIndex(rows.filter(i=>i.id!==linker.picking))}</aside>:
     <aside className={`u-pane ${selected || selectedConnection ? 'open' : ''}`}>
          {selectedConnection ? <><div className="inspector-top"><span className="inspector-category pearl">RELATIONSHIP</span><button className="icon-button" onClick={() => setSelectedConnectionId('')} aria-label="Close relationship details"><X size={17} /></button></div><h2>Edit connection</h2><p>{titleOf(selectedConnection.source_id)} → {titleOf(selectedConnection.target_id)}</p><form className="connection-edit-form" onSubmit={(event) => void saveConnectionLabel(event)}><label>Relationship label<input value={connectionLabel} onChange={(event) => setConnectionLabel(event.target.value)} maxLength={80} required /></label><div className="form-actions"><button className="button primary small" type="submit">Save label <Check size={13} /></button><button className="button subtle small" type="button" onClick={() => void deleteSelectedConnection()}><Unlink size={14}/>Remove connection</button></div></form></> : selected ? <><div className="inspector-top"><span className={`inspector-category ${categoryColors[selected.category.toLowerCase()] ?? 'pearl'}`}>{selected.category}</span><button className="icon-button" onClick={closeDetail} aria-label="Close idea details"><X size={17} /></button></div>{editing ? <><input className="inspector-title-input" aria-label="Idea title" value={editTitle} maxLength={200} onChange={(event) => setEditTitle(event.target.value)} /><select className="inspector-description-input" aria-label="Category" value={editCategory} onChange={(event) => setEditCategory(event.target.value)}><option value="thought">Thought</option><option value="character">Character</option><option value="scene">Scene</option><option value="dialogue">Dialogue</option><option value="theme">Theme</option><option value="location">Location</option><option value="visual inspiration">Visual inspiration</option></select><select className="inspector-description-input" aria-label="Idea status" value={editStatus} onChange={(event) => setEditStatus(event.target.value)}><option value="active">In progress</option><option value="unexplored">Unexplored</option><option value="unfinished">Unfinished</option><option value="complete">Resolved</option></select><textarea className="inspector-description-input" aria-label="Description" value={editDescription} maxLength={10000} onChange={(event) => setEditDescription(event.target.value)} rows={7} /><button className="button subtle small" onClick={()=>setEditing(false)}>Cancel</button><button disabled={!editTitle.trim()} className="button primary small" onClick={() => void saveIdea()}>Save edits <Check size={14} /></button></> : <><h2>{selected.title}</h2><div className="u-inline"><button className="u-main" onClick={()=>memory.ideas.length<2?startAdd():startLink()}><Link2 size={14}/>{memory.ideas.length<2?'Add another idea':'Connect to…'}</button>
<button aria-pressed={focusMode} onClick={()=>{setList(false);setFocusMode(v=>!v)}}><Focus size={14}/>{focusMode?'Exit focus':'Focus idea'}</button></div><p className="inspector-description">{selected.description || 'Add a description with Edit this idea.'}</p><div className="idea-edit-actions"><button className="text-button edit-idea" onClick={() => { setEditTitle(selected.title); setEditDescription(selected.description); setEditCategory(selected.category); setEditStatus(selected.status ?? 'active'); setEditing(true) }}><Pencil size={14}/> Edit this idea</button><button className="text-button danger-text" onClick={() => void deleteSelectedIdea()}>Delete idea</button></div></>}<div className="inspector-divider" /><div className="eyebrow">ORIGIN</div><div className="origin-row"><span className="origin-mark">{selected.origin === 'ai' ? <Sparkles size={14} /> : selected.origin === 'transcript' ? <Mic size={14} /> : <Lightbulb size={14} />}</span><span><strong>{selected.origin === 'ai' ? 'AI suggestion' : selected.origin === 'transcript' ? 'Your spoken idea' : 'Your idea'}</strong><small>Added {new Date(selected.created_at).toLocaleDateString()}</small></span></div>{selected.source_recording_id && <div className="source-card"><div className="source-card-heading"><Headphones size={14} /> ORIGINAL RECORDING</div>{recordingUrl && <audio controls src={recordingUrl} />}{memory.recordings.find((item) => item.id === selected.source_recording_id)?.transcript && <p className="source-transcript">{memory.recordings.find((item) => item.id === selected.source_recording_id)?.transcript}</p>}</div>}<div className="related-section"><div className="eyebrow">CONNECTED THOUGHTS <span>{related.length.toString().padStart(2, '0')}</span></div>{related.length ? memory.connections.filter(c=>[c.source_id,c.target_id].includes(selected.id)).map(c=>{
 const id=c.source_id===selected.id?c.target_id:c.source_id
 const idea=memory.ideas.find(i=>i.id===id)
 return idea&&<div className="u-bond" key={c.id}><button onClick={()=>visit(idea)}>{idea.title}<ArrowRight size={14}/></button><button title="Edit this link" onClick={()=>openLink(c.id,c.label)}>{c.label} <Pencil size={12}/></button></div>
}) : <p className="related-empty">Choose Connect to… and select another idea.</p>}</div></>
      : <><div className="u-caption"><span>{list?'Explore':'Find on map'}</span><small>{filtered.length}</small></div>
         {filtered.length>0?<><p>Choose an idea to see its details and connections.</p>{showIndex(rows)}</>:<p>{memory.ideas.length?'Clear the filters to see your full map.':'Your saved ideas and their links will appear here.'}</p>}</>}
       </aside>}
    </div>
    {suggestions&&<Sheet title="Suggested links" close={()=>viewSuggestions(false)}><p>PEARL found these names in your project. Choose a pair to review the label before saving.</p>
     <div className="u-review">{guesses.map(c=><button key={c.id} onClick={()=>{viewSuggestions(false);linker.open(c.source_id,c.target_id,'mentions')}}><span>{titleOf(c.source_id)}</span><ArrowRight size={15}/><span>{titleOf(c.target_id)}</span></button>)}</div></Sheet>}
    {exportOpen&&<Sheet title="Export visible ideas" close={()=>openExport(false)}><div className="u-inline"><button onClick={()=>downloadGraph('svg')}>Export image · SVG</button><button onClick={()=>downloadGraph('json')}>Export data · JSON</button></div></Sheet>}
    {linker.dialog}
      {showAddIdea && <Modal title="Add an idea" onClose={() => setShowAddIdea(false)}><form className="modal-form" onSubmit={(event) => void addIdea(event)}><label>Idea title<input autoFocus maxLength={200} value={newTitle} onChange={(event) => setNewTitle(event.target.value)} placeholder="What did you notice?" required /></label><label>Category<select value={newCategory} onChange={(event) => setNewCategory(event.target.value)}><option value="thought">Thought</option><option value="character">Character</option><option value="scene">Scene</option><option value="dialogue">Dialogue</option><option value="theme">Theme</option><option value="location">Location</option><option value="visual inspiration">Visual inspiration</option>{!["thought","character","scene","dialogue","theme","location","visual inspiration"].includes(newCategory)&&<option value={newCategory}>{newCategory}</option>}</select></label><label>Description<textarea maxLength={10000} value={newDescription} onChange={(event) => setNewDescription(event.target.value)} rows={4} placeholder="Add the details you want this idea to remember." /></label><div className="form-actions"><button type="button" className="button subtle small" onClick={() => setShowAddIdea(false)}>Cancel</button><button className="button primary small" disabled={saving} type="submit">Save idea <Check size={14} /></button></div></form></Modal>}
    </div>
  )
}

function CreativePartner({ memory, token, onRefresh, onError }: { memory: Memory; token: string; onRefresh: () => Promise<void>; onError: (error: string) => void }) {
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const prompts = ['What feels most alive in this story?', 'Where might the central tension come from?', 'What do we know about the characters so far?']

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [memory.messages.length])

  async function send(message = input) {
    if (!message.trim() || busy) return
    setInput('')
    setBusy(true)
    try {
      await api.chat(token, memory.project.id, message.trim()).catch(error => {setInput(current => current || message); throw error})
      await onRefresh()
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  return <div className="partner-page"><div className="page-heading"><div><div className="eyebrow">A SECOND PAIR OF CREATIVE EYES</div><h1>Think out <em>loud.</em></h1><p>PEARL remembers the shape of your project and helps you explore its possibilities.</p></div><div className="partner-badge"><div className="partner-star"><Sparkles size={19} /></div><span>GROUNDED IN<br /><strong>{memory.ideas.length} PROJECT IDEAS</strong></span></div></div>
    <div className="partner-layout"><section className="chat-panel"><div className="chat-header"><div className="chat-avatar"><Sparkles size={17} /></div><div><strong>PEARL</strong><small>Your creative partner · {memory.project.name}</small></div><span className="online-indicator"><i /> ready to explore</span></div><div className="chat-messages">{memory.messages.length === 0 ? <div className="chat-welcome"><div className="chat-welcome-mark"><Sparkles size={22} /></div><div className="eyebrow">A LITTLE SPACE TO THINK</div><h2>Let's see what<br /><em>your story knows.</em></h2><p>I’ll keep your project’s ideas in view, and help you follow the threads that matter to you.</p><div className="prompt-suggestions">{prompts.map((prompt) => <button key={prompt} onClick={() => void send(prompt)}>{prompt}<span>↗</span></button>)}</div></div> : memory.messages.map((message) => <div key={message.id} className={`chat-message ${message.role}`}><div className="message-avatar">{message.role === 'assistant' ? <Sparkles size={13} /> : 'P'}</div><div className="message-body"><span className="message-author">{message.role === 'assistant' ? 'PEARL' : 'YOU'}</span><p>{message.content}</p></div></div>)}{busy && <div className="chat-message assistant"><div className="message-avatar"><Sparkles size={13} /></div><div className="message-body"><span className="message-author">PEARL</span><p className="typing"><i /><i /><i /></p></div></div>}<div ref={bottomRef} /></div><form className="chat-composer" onSubmit={(event) => { event.preventDefault(); void send() }}><textarea value={input} onChange={(event) => setInput(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void send() } }} placeholder="Follow a thought wherever it leads…" rows={1} /><div className="composer-footer"><span>Grounded in this project’s creative memory</span><button className="send-button" type="submit" disabled={busy || !input.trim()} aria-label="Send message">{busy ? <LoaderCircle size={16} className="spin" /> : <Send size={16} />}</button></div></form></section>
    <aside className="partner-memory"><div className="eyebrow">IN THE ROOM WITH US</div><h3>Project memory</h3><p>Ideas are brought into each conversation, so the story stays connected across sessions.</p><div className="memory-context-list">{memory.ideas.slice(0, 5).map((idea) => <div className="memory-context-item" key={idea.id}><span className={`context-bullet ${categoryColors[idea.category.toLowerCase()] ?? 'pearl'}`} /><div><strong>{idea.title}</strong><small>{idea.category} · {idea.origin === 'ai' ? 'AI suggestion' : idea.origin === 'transcript' ? 'recording' : 'your idea'}</small></div></div>)}</div>{memory.ideas.length === 0 && <div className="context-empty">Capture an idea to give PEARL a place to begin.</div>}<div className="memory-context-footer"><Activity size={14} /> {memory.ideas.length} ideas · {memory.documents.length} documents remembered</div></aside></div>
  </div>
}

const writingTypes = [
  { value: 'logline', label: 'Logline' },
  { value: 'synopsis', label: 'Synopsis' },
  { value: 'treatment', label: 'Film treatment' },
  { value: 'character biography', label: 'Character biography' },
  { value: 'character arc', label: 'Character arc' },
  { value: 'three-act outline', label: 'Three-act outline' },
  { value: 'scene breakdown', label: 'Scene breakdown' },
  { value: 'alternative ending', label: 'Alternative ending' },
  { value: 'storyline variant', label: 'Alternative storyline' },
  { value: 'screenplay scene', label: 'Screenplay scene' },
  { value: 'short film screenplay', label: 'Short film screenplay' },
  { value: 'feature screenplay', label: 'Feature screenplay scene (outline first)' },
]

function Screenwriting({ memory, token, onRefresh, onError }: { memory: Memory; token: string; onRefresh: () => Promise<void>; onError: (error: string) => void }) {
  const [selectedId, setSelectedId] = useState(()=>memory.documents.find(d=>d.id===localStorage.getItem('pearl:doc'+memory.project.id))?.id??memory.documents[0]?.id??'')
  const [docType, setDocType] = useState('logline')
  const [prompt, setPrompt] = useState('')
  const [title, setTitle] = useState('')
  const [content, setContent] = useState('')
  const [busy, setBusy] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [readThrough,read]=useState(false)
  const [showCreate, setShowCreate] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)
  useEffect(()=>{
    function leave(e:KeyboardEvent){if(e.key==='Escape')setFullScreen(false)}
    window.addEventListener('keydown',leave)
    return()=>window.removeEventListener('keydown',leave)
  },[])
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const [versions, setVersions] = useState<DocumentVersion[]>([])
  const [versionsOpen, setVersionsOpen] = useState(false)
  const editorRef = useRef<HTMLTextAreaElement>(null)
  useEffect(()=>{
    if(!dirty)return
    function warn(e:BeforeUnloadEvent){e.preventDefault();e.returnValue=''}
    function protect(e:MouseEvent){
      if(!(e.target instanceof Element)||!e.target.closest('.sidebar button,.global-search-results button,.open-tabs button'))return
      if(!window.confirm('This draft has unsaved changes. Leave without saving?')){e.preventDefault();e.stopPropagation()}
    }
    window.addEventListener('beforeunload',warn);document.addEventListener('click',protect,true)
    return()=>{window.removeEventListener('beforeunload',warn);document.removeEventListener('click',protect,true)}
  },[dirty])
  function insert(text:string){
    const ed=editorRef.current
    if(!ed)return
    edits.current++;setContent(content.slice(0,ed.selectionStart)+text+content.slice(ed.selectionEnd))
    nextCaret.current=ed.selectionStart+text.length;setDirty(true);setSaveState('saved');ed.focus()
  }
  const nextCaret=useRef<number|null>(null)
  useLayoutEffect(()=>{
    const at=nextCaret.current
    if(at!==null){editorRef.current?.setSelectionRange(at,at);nextCaret.current=null}
  },[content])
  const lastLoaded=useRef('')
  const edits=useRef(0)
  const caretKey='pearl:caret'+selectedId
  useEffect(()=>{
    if(!selectedId||showCreate||readThrough)return
    localStorage.setItem('pearl:doc'+memory.project.id,selectedId)
    const frame=requestAnimationFrame(()=>{
      const area=editorRef.current
      if(!area||document.activeElement===area)return
      const pos=Number(localStorage.getItem(caretKey))||0
      area.setSelectionRange(pos,pos)
      area.scrollTop=Number(localStorage.getItem(caretKey+'scroll'))||0
    })
    return()=>cancelAnimationFrame(frame)
  },[selectedId,showCreate,memory.project.id,caretKey,readThrough])

  useEffect(() => {
    if (!selectedId && !showCreate && memory.documents[0]) setSelectedId(memory.documents[0].id)
  }, [memory.documents, selectedId,showCreate])

  useLayoutEffect(() => {
    const doc = memory.documents.find((item) => item.id === selectedId)
    if (doc) {
      if(lastLoaded.current===doc.id && dirty)return
      lastLoaded.current=doc.id
      setTitle(doc.title)
      setContent(doc.content)
      setDocType(doc.doc_type)
      setDirty(false)
    } else if (!selectedId) {
      setTitle('')
      setContent('')
      setVersions([])
    }
  }, [selectedId, memory.documents])

  useEffect(() => {
    if (!selectedId || showCreate) {
      setVersions([])
      return
    }
    let active=true
    setVersions([])
    api.documentVersions(token, memory.project.id, selectedId)
      .then(result=>{if(active)setVersions(result)})
      .catch((problem) => {if(active)onError(messageFrom(problem))})
    return()=>{active=false}
  }, [memory.project.id, onError, selectedId, showCreate, token])

  useEffect(() => {
    if (!dirty || !selectedId || showCreate || busy || saveState==='error') return
    const timer = window.setTimeout(() => void save(), 1200)
    return () => window.clearTimeout(timer)
  }, [busy, content, dirty, docType, selectedId, showCreate, title,saveState])

  async function generate(event: React.FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      const generated = await api.createDocument(token, memory.project.id, {
        doc_type: docType,
        title: title.trim() || writingTypes.find((type) => type.value === docType)?.label || 'Untitled draft',
        prompt: prompt.trim() || `Develop a ${docType} using the strongest established ideas. Avoid introducing unsupported facts.`,
      })
      await onRefresh()
      setSelectedId(generated.id)
      setPrompt('')
      setShowCreate(false)
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function createBlank() {
    setBusy(true)
    try {
      const created = await api.createDocument(token, memory.project.id, {
        doc_type: docType,
        title: title.trim() || writingTypes.find((type) => type.value === docType)?.label || 'Untitled draft',
        prompt: 'Created as a blank user-owned draft.',
        content: '',
      })
      await onRefresh()
      setSelectedId(created.id)
      setShowCreate(false)
      setTitle(created.title)
      setContent('')
      setDirty(false)
    } catch (problem) { onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function save() {
    const existing = memory.documents.find((doc) => doc.id === selectedId)
    if (!existing || busy) return
    setBusy(true)
    setSaveState('saving')
    try {
      const revision=edits.current
      const updated = await api.updateDocument(token, memory.project.id, { ...existing, title, content, doc_type: docType })
      await onRefresh()
      if(updated.id!==existing.id)lastLoaded.current=updated.id
      setSelectedId(updated.id)
      if(revision===edits.current)setDirty(false)
      setSaveState('saved')
      if (updated.id === existing.id) setVersions(await api.documentVersions(token, memory.project.id, updated.id))
    } catch (problem) { setSaveState('error'); onError(messageFrom(problem)) }
    finally { setBusy(false) }
  }

  async function restoreVersion(version: DocumentVersion) {
    if (!window.confirm(`Restore “${version.title}” as a new screenplay version?`)) return
    try {
      const restored = await api.restoreDocumentVersion(token, memory.project.id, version.document_id, version.id)
      await onRefresh()
      setSelectedId(restored.id)
      setShowCreate(false)
    } catch (problem) { onError(messageFrom(problem)) }
  }

  function exportText(extension: 'fountain' | 'txt') {
    if (!content.trim()) return
    const screenplayText = extension === 'fountain' ? `Title: ${title}\n\n${content}` : content
    const url = URL.createObjectURL(new Blob([screenplayText], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `${(title || 'pearl-screenplay').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.${extension}`
    link.click()
    URL.revokeObjectURL(url)
  }

  const words = content.trim() ? content.trim().split(/\s+/).length : 0
  const scenes = Array.from(content.matchAll(/^[ \t]*(?:INT\.|EXT\.|INT\/EXT\.|I\/E\.).*$/gim))
  const selectedDoc = memory.documents.find((doc) => doc.id === selectedId)
  const isCreateMode = showCreate || (!selectedId && memory.documents.length === 0)
  return <div className={`writing-page ${fullScreen ? 'distraction-free' : ''}`}>
    {!fullScreen && <div className="page-heading writing-heading"><div><div className="eyebrow">FROM FIRST THOUGHT TO FIRST DRAFT</div><h1>Writing <em>room.</em></h1><p>Shape what you’re discovering into the language of a screenplay.</p></div><button className="button primary" disabled={busy||dirty} onClick={() => { setSelectedId(''); setTitle(''); setContent(''); setShowCreate(true) }}><Plus size={15} /> New piece</button></div>}
    <div className="writing-layout"><aside className="writing-sidebar"><div className="writing-sidebar-head"><span className="eyebrow">YOUR PAGES</span><span className="doc-count">{memory.documents.length.toString().padStart(2, '0')}</span></div>{memory.documents.length ? memory.documents.map((doc) => <button key={doc.id} className={`writing-doc-item ${selectedId === doc.id ? 'selected' : ''}`} disabled={busy||dirty} onClick={() => { setSelectedId(doc.id); setShowCreate(false) }}><FileText size={15} /><span><strong>{doc.title}</strong><small>{doc.doc_type} · {doc.origin === 'ai' ? 'AI draft' : 'your revision'}</small></span></button>) : <div className="writing-empty-list">Your drafts will gather here.</div>}
      {!isCreateMode && selectedDoc && <><button className="writing-subsection-toggle" onClick={() => setVersionsOpen((open) => !open)}>VERSION HISTORY <span>{versions.length}</span></button>{versionsOpen && (versions.length ? versions.map((version) => <button className="version-item" disabled={busy||dirty} key={version.id} onClick={() => void restoreVersion(version)}><span>{version.title}</span><small>{new Date(version.created_at).toLocaleString()} · Restore as new version</small></button>) : <p className="writing-empty-list">Earlier saved versions will appear here.</p>)}
      <div className="writing-subsection-toggle">SCENE NAVIGATION <span>{scenes.length}</span></div>{scenes.length ? scenes.map((scene, index) => <button className="scene-nav-item" key={`${index}-${scene}`} onClick={() => { const start = scene.index??0; const editor = editorRef.current; if (!editor) {read(false); localStorage.setItem(caretKey,String(start));localStorage.setItem(caretKey+'scroll',String(content.slice(0,start).split('\n').length*28));return} editor.focus(); editor.setSelectionRange(start, start + scene[0].length); editor.scrollTop = content.slice(0, start).split('\n').length * 28 }}>{scene[0]}</button>) : <p className="writing-empty-list">Add INT. or EXT. scene headings to navigate by scene.</p>}</>}
      <div className="fountain-note"><div><Clapperboard size={16} /> Fountain</div><p>Screenplay drafts can be downloaded in Fountain, a plain-text screenplay format.</p></div></aside>
      <section className="editor-panel">{isCreateMode ? <form className="generation-form" onSubmit={(event) => void generate(event)}><div className="editor-topline"><span className="editor-document-type"><WandSparkles size={14} /> CREATE WITH PEARL</span><span className="editor-private"><LockKeyhole size={13} /> PRIVATE DRAFT</span></div><h2>Start with a <em>form.</em></h2><p className="generate-intro">AI writing is only requested when you choose Generate. Blank drafts are local project work and use no API credits.</p><label>What would you like to write?<select value={docType} onChange={(event) => setDocType(event.target.value)}>{writingTypes.map((type) => <option value={type.value} key={type.value}>{type.label}</option>)}</select></label>{docType === 'feature screenplay' && <p className="outline-requirement">A feature begins with an outline. Save a user-approved outline first; generation then stays limited to the requested scene.</p>}<label>Working title<input value={title} onChange={(event) => setTitle(event.target.value)} placeholder="A name for this piece" /></label><label>What should PEARL focus on? <span className="optional">(optional)</span><textarea rows={4} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Only used if you explicitly generate with PEARL." /></label><div className="generation-footer"><button className="button outline" type="button" onClick={() => void createBlank()} disabled={busy}><FileText size={14} /> Start blank</button><span><Sparkles size={14} /> Original ideas remain unchanged.</span><button className="button primary" type="submit" disabled={busy}>{busy ? <LoaderCircle size={15} className="spin" /> : <WandSparkles size={15} />}{busy ? 'Writing…' : 'Generate with PEARL'}</button></div></form> : <><div className="editor-topline"><span className="editor-document-type"><FileText size={14} /> {docType.toUpperCase()}</span><div className="editor-tools"><span className={`origin-chip ${selectedDoc?.origin ?? 'user'}`}>{selectedDoc?.origin === 'ai' ? <Sparkles size={12} /> : <Check size={12} />}{selectedDoc?.origin === 'ai' ? 'AI original · edits create your revision' : saveState === 'saving' ? 'Saving…' : saveState === 'error' ? 'Save failed' : dirty ? 'Saving automatically…' : 'Saved automatically'}</span><button className="button outline small" onClick={() => exportText('fountain')} disabled={!content.trim()}><ArrowDownToLine size={13} /> .fountain</button><button className="button outline small" onClick={() => exportText('txt')} disabled={!content.trim()}>.txt</button><button className="button subtle small" onClick={() => setFullScreen((value) => !value)}>{fullScreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}{fullScreen ? 'Exit focus' : 'Focus'}</button></div></div><input className="document-title" maxLength={200} value={title} onChange={(event) => { edits.current++; setSaveState("saved"); setTitle(event.target.value); setDirty(true) }} aria-label="Document title" /><div className="editor-meta"><button className="text-button" onClick={()=>read(!readThrough)}>{readThrough?'Back to editor':'Formatted preview'}</button><span>{words} words · about {Math.ceil(words / 55)} min screen time</span></div><Writer key={selectedId} memory={memory} id={selectedId} editor={editorRef} insert={insert} versions={versions} content={content}/>
 {readThrough?<article className="paper-script">{content.split('\n').map((line,i,lines)=>{
 const heading=/^(INT\.|EXT\.|INT\/EXT\.|I\/E\.)/i.test(line.trim())
 const speaker=!heading&&line.trim()&&line===line.toUpperCase()&&/\p{Lu}/u.test(line)&&!lines[i-1]?.trim()&&lines[i+1]?.trim()
 return <div key={i} className={heading?'slug':speaker?'cue':line.trim().startsWith('(')?'direction':''}>{line||'\u00a0'}</div>
 })}</article>:<textarea ref={editorRef} className="fountain-editor" value={content}
 onDragOver={e=>{if(e.dataTransfer.types.includes('text/scene'))e.preventDefault()}}
 onDrop={e=>{
  const id=e.dataTransfer.getData('text/scene')
  if(!id)return
  e.preventDefault()
  const area=e.currentTarget
  void api.scenes(token,memory.project.id).then(rows=>{
   const s=rows.find(r=>r.id===id)
   if(s&&area.isConnected&&area.value===content)insert(sceneText(s))
  }).catch(e=>onError(String(e)))
 }}
 onScroll={e=>localStorage.setItem(caretKey+'scroll',String(e.currentTarget.scrollTop))}
 onSelect={e=>localStorage.setItem(caretKey,String(e.currentTarget.selectionStart))}
 onKeyDown={e=>{
 if(e.key!=='Enter'||e.shiftKey||e.nativeEvent.isComposing||!docType.toLowerCase().includes('screenplay'))return
 const el=e.currentTarget,at=el.selectionStart,line=content.slice(0,at).split('\n').pop()||''
 if(el.selectionEnd===at&&/^(INT\.|EXT\.|INT\.\/EXT\.|I\/E\.)\s/i.test(line)){
 e.preventDefault();edits.current++;setContent(content.slice(0,at-line.length)+line.toUpperCase()+'\n\n'+content.slice(at));setDirty(true)
 nextCaret.current=at+2
 }
 }} onChange={(event) => { edits.current++; setContent(event.target.value); setDirty(true); setSaveState('saved') }} spellCheck placeholder="FADE IN:\n\nBegin writing your story…" aria-label="Screenplay text" />}<div className="editor-footer"><div className="editor-hint"><span className={`save-dot ${saveState === 'error' ? 'save-error' : ''}`} />{saveState === 'saving' ? 'Saving changes…' : dirty ? 'Changes will save automatically' : 'Saved in this project'} <span>·</span> {content.length} characters</div><div className="editor-footer-actions"><button className="button subtle small" disabled={busy||dirty} onClick={() => { setSelectedId(''); setTitle(''); setContent(''); setShowCreate(true) }}><WandSparkles size={14} /> New version or ending</button><button className="button primary small" onClick={() => void save()} disabled={!dirty || busy}>{busy ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} Save now</button></div></div></>}</section>
    </div>
    {isCreateMode && !showCreate && <button className="button primary first-draft" onClick={() => setShowCreate(true)}><Plus size={15} /> Start your first draft</button>}
  </div>
}

export default App
