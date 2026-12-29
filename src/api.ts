export type Project = {
  id: string
  name: string
  description: string
  genre?: string
  status?: string
  archived_at?: string | null
  cover_image?: string | null
  last_opened_at?: string | null
  created_at?: string
  updated_at?: string
  idea_count?: number
  character_count?: number
  scene_count?: number
  recording_count?: number
  document_count?: number
  screenplay_count?: number
}

export type Idea = {
  id: string
  project_id: string
  title: string
  description: string
  category: string
  status?: string
  origin: 'user' | 'ai' | 'transcript'
  source_recording_id: string | null
  x: number
  y: number
  created_at: string
  updated_at?: string
}

export type Recording = {
  id: string
  project_id: string
  filename: string
  transcript: string
  transcription_status: string
  created_at: string
  notice?: string
  analysis_notice?: string
  suggestions_added?: number
}

export type DocumentRecord = {
  id: string
  project_id: string
  doc_type: string
  title: string
  content: string
  origin: 'user' | 'ai'
  created_at: string
  updated_at: string
}

export type DocumentVersion = {
  id: string
  document_id: string
  doc_type: string
  title: string
  content: string
  origin: 'user' | 'ai'
  created_at: string
}

export type Message = {
  id: string
  project_id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

export type Connection = {
  id: string
  source_id: string
  target_id: string
  label: string
}

export type Settings = {
  display_name: string
  greeting: string
  subtitle: string
}

export type InboxRecording = {
  id: string
  inbox_item_id: string
  filename: string
  transcript: string
  transcription_status: string
  created_at: string
}

export type InboxItem = {
  id: string
  title: string
  description: string
  category: string
  origin: string
  important: boolean
  archived_at: string | null
  created_at: string
  updated_at: string
  recordings: InboxRecording[]
  projects: { id: string; name: string; idea_id: string | null }[]
}

export type GlobalMemory = {
  categories: { category: string; idea_count: number; project_count: number }[]
  recurring_patterns: { category: string; idea_count: number; project_count: number; projects: string }[]
  ideas: { id: string; project_id: string; project_name: string; title: string; description: string; category: string; origin: string; created_at: string }[]
  references: { id: string; title: string; project_id: string; project_name: string; idea_id: string | null }[]
}

export type TimelineEvent = {
  id: string
  event_type: string
  title: string
  detail: string
  origin: string
  source_id: string | null
  created_at: string
}

export type CharacterProfile = Idea & {
  age: string
  narrative_role: string
  appearance: string
  personality: string
  backstory: string
  motivations: string
  desires_fears: string
  internal_conflict: string
  external_conflict: string
  secrets: string
  emotional_development: string
  character_arc: string
  dialogue_notes: string
  costume_notes: string
  casting_notes: string
  development_status: string
  portrait_reference_id: string | null
  relationships: { id: string; title: string; relationship: string; connection_id: string }[]
}

export type SceneCard = Pick<Idea, 'id' | 'project_id' | 'title' | 'description' | 'status' | 'x' | 'y' | 'created_at' | 'updated_at'> & {
  act: string
  sequence: string
  location: string
  emotional_tone: string
  conflict: string
  dramatic_purpose: string
  estimated_minutes: number
  development_status: string
  sort_order: number
  screenplay_document_id: string | null
  characters: { id: string; title: string; relationship: string; connection_id: string }[]
}

export type StorySettings = { project_id: string; structure: string; episode_label: string }

export type VisualCollection = {
  id: string
  project_id: string
  title: string
  description: string
  view_mode: 'gallery' | 'canvas'
  reference_count?: number
  created_at: string
  updated_at: string
}

export type VisualReference = {
  id: string
  project_id: string
  collection_id: string | null
  collection_title: string | null
  title: string
  description: string
  category: string
  source_url: string
  creator: string
  attribution: string
  tags: string
  x: number
  y: number
  has_image: boolean
  created_at: string
  updated_at: string
  linked_ideas: { id: string; title: string; category: string; relation: string }[]
}

export type VoiceArchiveItem = {
  id: string
  source_type: 'project' | 'inbox'
  project_id: string | null
  project_name: string
  filename: string
  transcript: string
  transcription_status: string
  created_at: string
}

export type SearchResults = {
  projects: Pick<Project, 'id' | 'name' | 'description' | 'archived_at'>[]
  ideas: (Pick<Idea, 'id' | 'project_id' | 'title' | 'description' | 'category'> & { project_name: string })[]
  documents: { id: string; project_id: string; project_name: string; title: string; doc_type: string }[]
  inbox: Pick<InboxItem, 'id' | 'title' | 'description' | 'category' | 'important'>[]
}

export type Memory = {
  project: Project
  ideas: Idea[]
  recordings: Recording[]
  documents: DocumentRecord[]
  connections: Connection[]
  messages: Message[]
}

const API_ROOT = '/api'

export class ApiError extends Error {
  status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(options.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  if (options.body && !(options.body instanceof FormData)) headers.set('Content-Type', 'application/json')
  const response = await fetch(`${API_ROOT}${path}`, { ...options, headers })
  if (!response.ok) {
    let message = `Request failed (${response.status})`
    try {
      const payload = await response.json() as { detail?: string }
      if (payload.detail) message = payload.detail
    } catch {
      // Keep the HTTP status message when the server does not return JSON.
    }
    throw new ApiError(message, response.status)
  }
  return response.json() as Promise<T>
}

export const api = {
  login: (password: string) => request<{ token: string }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ password }),
  }),
  projects: (token: string) => request<Project[]>('/projects', {}, token),
  createProject: (token: string, name: string, description: string, genre = '', status = 'in development') =>
    request<Project>('/projects', { method: 'POST', body: JSON.stringify({ name, description, genre, status }) }, token),
  updateProject: (token: string, projectId: string, patch: Partial<Pick<Project, 'name' | 'description' | 'genre' | 'status'>>) =>
    request<Project>(`/projects/${projectId}`, { method: 'PATCH', body: JSON.stringify(patch) }, token),
  duplicateProject: (token: string, projectId: string) =>
    request<Project>(`/projects/${projectId}/duplicate`, { method: 'POST' }, token),
  archiveProject: (token: string, projectId: string) =>
    request<Project>(`/projects/${projectId}/archive`, { method: 'POST' }, token),
  openProject: (token: string, projectId: string) =>
    request<{ status: string }>(`/projects/${projectId}/open`, { method: 'POST' }, token),
  restoreProject: (token: string, projectId: string) =>
    request<Project>(`/projects/${projectId}/restore`, { method: 'POST' }, token),
  deleteProject: (token: string, projectId: string) =>
    request<{ status: string }>(`/projects/${projectId}`, { method: 'DELETE' }, token),
  projectBackup: async (token: string, projectId: string) => {
    const response = await fetch(`${API_ROOT}/projects/${projectId}/backup`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) {
      let message = 'Could not export this project backup.'
      try { message = ((await response.json()) as { detail?: string }).detail ?? message } catch { /* Keep the fallback message. */ }
      throw new ApiError(message, response.status)
    }
    return response.blob()
  },
  restoreProjectBackup: (token: string, file: File) => {
    const form = new FormData()
    form.set('backup', file, file.name)
    return request<Project>('/projects/restore', { method: 'POST', body: form }, token)
  },
  uploadProjectCover: (token: string, projectId: string, file: File) => {
    const form = new FormData()
    form.set('image', file, file.name)
    return request<{ cover_image: string }>(`/projects/${projectId}/cover`, { method: 'POST', body: form }, token)
  },
  projectCover: async (token: string, projectId: string) => {
    const response = await fetch(`${API_ROOT}/projects/${projectId}/cover`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) throw new ApiError('Could not load the project cover image.', response.status)
    return URL.createObjectURL(await response.blob())
  },
  settings: (token: string) => request<Settings>('/settings', {}, token),
  updateSettings: (token: string, settings: Settings) =>
    request<Settings>('/settings', { method: 'PATCH', body: JSON.stringify(settings) }, token),
  inbox: (token: string, query = '', includeArchived = false) =>
    request<InboxItem[]>(`/inbox?query=${encodeURIComponent(query)}&include_archived=${includeArchived}`, {}, token),
  createInboxItem: (token: string, item: Pick<InboxItem, 'title' | 'description' | 'category'>) =>
    request<InboxItem>('/inbox', { method: 'POST', body: JSON.stringify(item) }, token),
  updateInboxItem: (token: string, itemId: string, patch: Partial<Pick<InboxItem, 'title' | 'description' | 'category' | 'important'>>) =>
    request<InboxItem>(`/inbox/${itemId}`, { method: 'PATCH', body: JSON.stringify(patch) }, token),
  archiveInboxItem: (token: string, itemId: string) =>
    request<InboxItem>(`/inbox/${itemId}/archive`, { method: 'POST' }, token),
  restoreInboxItem: (token: string, itemId: string) =>
    request<InboxItem>(`/inbox/${itemId}/restore`, { method: 'POST' }, token),
  deleteInboxItem: (token: string, itemId: string) =>
    request<{ status: string }>(`/inbox/${itemId}`, { method: 'DELETE' }, token),
  uploadInboxRecording: (token: string, itemId: string, file: File) => {
    const form = new FormData()
    form.set('audio', file, file.name)
    return request<InboxRecording>(`/inbox/${itemId}/recordings`, { method: 'POST', body: form }, token)
  },
  saveInboxTranscript: (token: string, recordingId: string, transcript: string) =>
    request<InboxRecording>(`/inbox/recordings/${recordingId}/transcript`, {
      method: 'PUT',
      body: JSON.stringify({ transcript }),
    }, token),
  inboxRecordingAudio: async (token: string, recordingId: string) => {
    const response = await fetch(`${API_ROOT}/inbox/recordings/${recordingId}/audio`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) throw new ApiError('Could not load the inbox recording.', response.status)
    return URL.createObjectURL(await response.blob())
  },
  linkInboxToProjects: (token: string, itemId: string, projectIds: string[]) =>
    request<InboxItem>(`/inbox/${itemId}/references`, {
      method: 'POST',
      body: JSON.stringify({ project_ids: projectIds }),
    }, token),
  createProjectFromInbox: (token: string, itemId: string, body: { name: string; description?: string; genre?: string }) =>
    request<Project>(`/inbox/${itemId}/projects`, { method: 'POST', body: JSON.stringify(body) }, token),
  globalMemory: (token: string) => request<GlobalMemory>('/global-memory', {}, token),
  search: (token: string, query: string) =>
    request<SearchResults>(`/search?query=${encodeURIComponent(query)}`, {}, token),
  timeline: (token: string, projectId: string) =>
    request<TimelineEvent[]>(`/projects/${projectId}/timeline`, {}, token),
  voiceArchive: (token: string) => request<VoiceArchiveItem[]>('/voice-archive', {}, token),
  addTimelineMilestone: (token: string, projectId: string, title: string, detail: string) =>
    request<TimelineEvent>(`/projects/${projectId}/timeline`, {
      method: 'POST',
      body: JSON.stringify({ title, detail }),
    }, token),
  memory: (token: string, projectId: string) =>
    request<Memory>(`/projects/${projectId}/memory`, {}, token),
  createIdea: (token: string, projectId: string, idea: Pick<Idea, 'title' | 'description' | 'category' | 'origin' | 'source_recording_id'> & Partial<Pick<Idea, 'status'>>) =>
    request<Idea>(`/projects/${projectId}/ideas`, { method: 'POST', body: JSON.stringify(idea) }, token),
  patchIdea: (token: string, projectId: string, ideaId: string, patch: Partial<Pick<Idea, 'title' | 'description' | 'category' | 'status' | 'x' | 'y'>>) =>
    request<Idea>(`/projects/${projectId}/ideas/${ideaId}`, { method: 'PATCH', body: JSON.stringify(patch) }, token),
  createConnection: (token: string, projectId: string, sourceId: string, targetId: string, label = 'related') =>
    request<Connection>(`/projects/${projectId}/connections`, {
      method: 'POST',
      body: JSON.stringify({ source_id: sourceId, target_id: targetId, label }),
    }, token),
  updateConnection: (token: string, projectId: string, connectionId: string, label: string) =>
    request<Connection>(`/projects/${projectId}/connections/${connectionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ label }),
    }, token),
  deleteConnection: (token: string, projectId: string, connectionId: string) =>
    request<{ status: string }>(`/projects/${projectId}/connections/${connectionId}`, { method: 'DELETE' }, token),
  deleteIdea: (token: string, projectId: string, ideaId: string) =>
    request<{ status: string }>(`/projects/${projectId}/bin/${ideaId}`, { method: 'POST' }, token),
  characters: (token: string, projectId: string) =>
    request<CharacterProfile[]>(`/projects/${projectId}/characters`, {}, token),
  saveCharacterProfile: (token: string, projectId: string, ideaId: string, profile: Partial<CharacterProfile>) =>
    request<CharacterProfile>(`/projects/${projectId}/characters/${ideaId}`, {
      method: 'PUT',
      body: JSON.stringify(profile),
    }, token),
  storySettings: (token: string, projectId: string) =>
    request<StorySettings>(`/projects/${projectId}/story-settings`, {}, token),
  saveStorySettings: (token: string, projectId: string, settings: Pick<StorySettings, 'structure' | 'episode_label'>) =>
    request<StorySettings>(`/projects/${projectId}/story-settings`, {
      method: 'PUT',
      body: JSON.stringify(settings),
    }, token),
  scenes: (token: string, projectId: string) =>
    request<SceneCard[]>(`/projects/${projectId}/scenes`, {}, token),
  createScene: (token: string, projectId: string, scene: Partial<SceneCard> & Pick<SceneCard, 'title'>) =>
    request<SceneCard>(`/projects/${projectId}/scenes`, {
      method: 'POST',
      body: JSON.stringify(scene),
    }, token),
  updateScene: (token: string, projectId: string, sceneId: string, patch: Partial<SceneCard>) =>
    request<SceneCard>(`/projects/${projectId}/scenes/${sceneId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }, token),
  visualCollections: (token: string, projectId: string) =>
    request<VisualCollection[]>(`/projects/${projectId}/visual-collections`, {}, token),
  createVisualCollection: (token: string, projectId: string, title: string, description = '', view_mode: 'gallery' | 'canvas' = 'gallery') =>
    request<VisualCollection>(`/projects/${projectId}/visual-collections`, {
      method: 'POST',
      body: JSON.stringify({ title, description, view_mode }),
    }, token),
  updateVisualCollection: (token: string, projectId: string, collectionId: string, patch: Partial<Pick<VisualCollection, 'title' | 'description' | 'view_mode'>>) =>
    request<VisualCollection>(`/projects/${projectId}/visual-collections/${collectionId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }, token),
  visualReferences: (token: string, projectId: string) =>
    request<VisualReference[]>(`/projects/${projectId}/visual-references`, {}, token),
  createVisualReference: (token: string, projectId: string, reference: Partial<VisualReference> & Pick<VisualReference, 'title'>) =>
    request<VisualReference>(`/projects/${projectId}/visual-references`, {
      method: 'POST',
      body: JSON.stringify(reference),
    }, token),
  importPinterestReference: (token: string, projectId: string, reference: Partial<VisualReference> & Pick<VisualReference, 'title' | 'source_url'>) =>
    request<VisualReference>(`/projects/${projectId}/pinterest-references`, {
      method: 'POST',
      body: JSON.stringify(reference),
    }, token),
  uploadVisualReference: (token: string, projectId: string, file: File, metadata: Record<string, string>) => {
    const form = new FormData()
    form.set('image', file, file.name)
    Object.entries(metadata).forEach(([key, value]) => form.set(key, value))
    return request<VisualReference>(`/projects/${projectId}/visual-references/upload`, { method: 'POST', body: form }, token)
  },
  updateVisualReference: (token: string, projectId: string, referenceId: string, patch: Partial<VisualReference>) =>
    request<VisualReference>(`/projects/${projectId}/visual-references/${referenceId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }, token),
  linkVisualReference: (token: string, projectId: string, referenceId: string, ideaIds: string[], relation = 'reference', preserveLabels = false) =>
    request<VisualReference>(`/projects/${projectId}/visual-references/${referenceId}/ideas`, {
      method: 'PUT',
      body: JSON.stringify({ idea_ids: ideaIds, relation, preserve_labels: preserveLabels }),
    }, token),
  addVisualReferenceLink: (token: string, projectId: string, referenceId: string, ideaId: string, relation: string) =>
    request<VisualReference>(`/projects/${projectId}/visual-references/${referenceId}/ideas`, {
      method: 'POST',
      body: JSON.stringify({ idea_ids: [ideaId], relation }),
    }, token),
  unlinkVisualReference: (token: string, projectId: string, referenceId: string, ideaId: string) =>
    request<VisualReference>(`/projects/${projectId}/visual-references/${referenceId}/ideas/${ideaId}`, {
      method: 'DELETE',
    }, token),
  deleteVisualReference: (token: string, projectId: string, referenceId: string) =>
    request<{ status: string }>(`/projects/${projectId}/visual-references/${referenceId}`, { method: 'DELETE' }, token),
  visualReferenceImage: async (token: string, projectId: string, referenceId: string) => {
    const response = await fetch(`${API_ROOT}/projects/${projectId}/visual-references/${referenceId}/image`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) throw new ApiError('Could not load this visual reference image.', response.status)
    return URL.createObjectURL(await response.blob())
  },
  uploadRecording: (token: string, projectId: string, file: File | Blob, filename: string) => {
    const form = new FormData()
    form.set('audio', file, filename)
    return request<Recording>(`/projects/${projectId}/recordings`, { method: 'POST', body: form }, token)
  },
  saveTranscript: (token: string, projectId: string, recordingId: string, transcript: string) =>
    request<Recording>(`/projects/${projectId}/recordings/${recordingId}/transcript`, {
      method: 'PUT',
      body: JSON.stringify({ transcript }),
    }, token),
  recordingAudio: async (token: string, recordingId: string) => {
    const response = await fetch(`${API_ROOT}/recordings/${recordingId}/audio`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    if (!response.ok) throw new ApiError('Could not load the original recording.', response.status)
    return URL.createObjectURL(await response.blob())
  },
  chat: (token: string, projectId: string, message: string, image_ids:string[]=[]) =>
    request<{ message: Message }>(`/projects/${projectId}/chat`, {
      method: 'POST',
      body: JSON.stringify({ message,image_ids }),
    }, token),
  createDocument: (token: string, projectId: string, body: {
    doc_type: string
    title: string
    prompt: string
    content?: string
  }) => request<DocumentRecord>(`/projects/${projectId}/documents`, {
    method: 'POST',
    body: JSON.stringify(body),
  }, token),
  updateDocument: (token: string, projectId: string, document: DocumentRecord) =>
    request<DocumentRecord>(`/projects/${projectId}/documents/${document.id}`, {
      method: 'PUT',
      body: JSON.stringify({
        doc_type: document.doc_type,
        title: document.title,
        prompt: 'Save the edited writing.',
        content: document.content,
      }),
    }, token),
  documentVersions: (token: string, projectId: string, documentId: string) =>
    request<DocumentVersion[]>(`/projects/${projectId}/documents/${documentId}/versions`, {}, token),
  restoreDocumentVersion: (token: string, projectId: string, documentId: string, versionId: string) =>
    request<DocumentRecord>(`/projects/${projectId}/documents/${documentId}/versions/${versionId}/restore`, {
      method: 'POST',
    }, token),
}
