import { Plus, Search, Grid3x3, Trash2, Edit2, MapPin, Camera, Upload, Eye } from 'lucide-react'
import { useState } from 'react'

export interface Location {
  id: string
  name: string
  description: string
  images: string[]
  notes: string
  createdAt: string
}

export interface CinematographyShot {
  id: string
  name: string
  description: string
  shotType: string
  mood: string
  colorPalette: string[]
  images: string[]
  notes: string
  createdAt: string
}

export interface Storyboard {
  id: string
  title: string
  description: string
  panels: StoryboardPanel[]
  createdAt: string
}

export interface StoryboardPanel {
  id: string
  sequenceNumber: number
  image: string
  description: string
  dialogue: string
  cameraDirection: string
  notes: string
}

export function LocationsPage() {
  const [locations, setLocations] = useState<Location[]>([
    { id: '1', name: 'Downtown Coffee Shop', description: 'Warm, intimate setting with vintage decor', images: [], notes: 'Morning light through tall windows', createdAt: '2026-12-15' },
    { id: '2', name: 'Rooftop Garden', description: 'Urban oasis overlooking the city', images: [], notes: 'Golden hour perfect for filming', createdAt: '2026-12-16' },
  ])
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedLocation, setSelectedLocation] = useState<Location | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState({ name: '', description: '', notes: '' })

  const filtered = locations.filter(l =>
    l.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    l.description.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const handleAddLocation = () => {
    if (formData.name.trim()) {
      setLocations([...locations, {
        id: Date.now().toString(),
        name: formData.name,
        description: formData.description,
        notes: formData.notes,
        images: [],
        createdAt: new Date().toISOString().split('T')[0],
      }])
      setFormData({ name: '', description: '', notes: '' })
      setShowForm(false)
    }
  }

  const handleDelete = (id: string) => {
    setLocations(locations.filter(l => l.id !== id))
    setSelectedLocation(null)
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Filming Locations</h1>
          <p>Scout and document all the places in your story</p>
        </div>
        <button className="button primary" onClick={() => setShowForm(!showForm)}>
          <Plus size={18} /> Add Location
        </button>
      </div>

      {showForm && (
        <div className="form-panel">
          <h3>New Location</h3>
          <div className="form-group">
            <label>Location Name</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g., Downtown Coffee Shop"
            />
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe the location, mood, and atmosphere"
              rows={3}
            />
          </div>
          <div className="form-group">
            <label>Production Notes</label>
            <textarea
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Lighting conditions, logistics, permissions, etc."
              rows={2}
            />
          </div>
          <div className="form-actions">
            <button className="button secondary" onClick={() => { setShowForm(false); setFormData({ name: '', description: '', notes: '' }) }}>Cancel</button>
            <button className="button primary" onClick={handleAddLocation}>Create Location</button>
          </div>
        </div>
      )}

      <div className="page-content-layout">
        <div className="content-main">
          <div className="search-bar">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search locations..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="locations-grid">
            {filtered.map(location => (
              <div
                key={location.id}
                className={`location-card ${selectedLocation?.id === location.id ? 'active' : ''}`}
                onClick={() => setSelectedLocation(location)}
              >
                <div className="location-thumbnail">
                  <MapPin size={48} />
                </div>
                <div className="location-info">
                  <h3>{location.name}</h3>
                  <p>{location.description}</p>
                  <small>{location.createdAt}</small>
                </div>
              </div>
            ))}
          </div>
        </div>

        {selectedLocation && (
          <div className="detail-panel">
            <div className="detail-header">
              <h2>{selectedLocation.name}</h2>
              <div className="detail-actions">
                <button className="icon-button"><Edit2 size={18} /></button>
                <button className="icon-button danger" onClick={() => handleDelete(selectedLocation.id)}><Trash2 size={18} /></button>
              </div>
            </div>

            <div className="detail-section">
              <h4>Description</h4>
              <p>{selectedLocation.description}</p>
            </div>

            <div className="detail-section">
              <h4>Production Notes</h4>
              <p>{selectedLocation.notes}</p>
            </div>

            <div className="detail-section">
              <h4>Reference Images</h4>
              <div className="image-upload">
                <button className="button secondary">
                  <Upload size={16} /> Add Photos
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function CinematographyPage() {
  const [shots, setShots] = useState<CinematographyShot[]>([
    { id: '1', name: 'Opening Wide Shot', description: 'Establishing shot of the city', shotType: 'Wide', mood: 'Contemplative', colorPalette: ['#2C3E50', '#34495E', '#95A5A6'], images: [], notes: 'Early morning, soft light', createdAt: '2026-12-15' },
    { id: '2', name: 'Close-up Portrait', description: 'Character moment', shotType: 'Close-up', mood: 'Intimate', colorPalette: ['#E8D5C4', '#D4A574', '#8B6F47'], images: [], notes: 'Natural window light', createdAt: '2026-12-16' },
  ])
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedShot, setSelectedShot] = useState<CinematographyShot | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [formData, setFormData] = useState({ name: '', description: '', shotType: '', mood: '', notes: '' })

  const filtered = shots.filter(s =>
    s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    s.shotType.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const handleAddShot = () => {
    if (formData.name.trim()) {
      setShots([...shots, {
        id: Date.now().toString(),
        name: formData.name,
        description: formData.description,
        shotType: formData.shotType,
        mood: formData.mood,
        colorPalette: ['#2C3E50', '#34495E', '#95A5A6'],
        notes: formData.notes,
        images: [],
        createdAt: new Date().toISOString().split('T')[0],
      }])
      setFormData({ name: '', description: '', shotType: '', mood: '', notes: '' })
      setShowForm(false)
    }
  }

  const handleDelete = (id: string) => {
    setShots(shots.filter(s => s.id !== id))
    setSelectedShot(null)
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Cinematography</h1>
          <p>Plan shots, lighting, and visual style</p>
        </div>
        <button className="button primary" onClick={() => setShowForm(!showForm)}>
          <Plus size={18} /> New Shot
        </button>
      </div>

      {showForm && (
        <div className="form-panel">
          <h3>New Cinematography Shot</h3>
          <div className="form-row">
            <div className="form-group">
              <label>Shot Name</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="e.g., Opening Wide Shot"
              />
            </div>
            <div className="form-group">
              <label>Shot Type</label>
              <select
                value={formData.shotType}
                onChange={(e) => setFormData({ ...formData, shotType: e.target.value })}
              >
                <option value="">Select type</option>
                <option value="Wide">Wide Shot</option>
                <option value="Medium">Medium Shot</option>
                <option value="Close-up">Close-up</option>
                <option value="Extreme Close-up">Extreme Close-up</option>
                <option value="Overhead">Overhead</option>
              </select>
            </div>
            <div className="form-group">
              <label>Mood</label>
              <input
                type="text"
                value={formData.mood}
                onChange={(e) => setFormData({ ...formData, mood: e.target.value })}
                placeholder="e.g., Contemplative, Energetic"
              />
            </div>
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe what happens in this shot"
              rows={3}
            />
          </div>
          <div className="form-group">
            <label>Technical Notes</label>
            <textarea
              value={formData.notes}
              onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
              placeholder="Lighting, camera settings, lens, movement, etc."
              rows={2}
            />
          </div>
          <div className="form-actions">
            <button className="button secondary" onClick={() => { setShowForm(false); setFormData({ name: '', description: '', shotType: '', mood: '', notes: '' }) }}>Cancel</button>
            <button className="button primary" onClick={handleAddShot}>Create Shot</button>
          </div>
        </div>
      )}

      <div className="page-content-layout">
        <div className="content-main">
          <div className="search-bar">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search shots..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="shots-grid">
            {filtered.map(shot => (
              <div
                key={shot.id}
                className={`shot-card ${selectedShot?.id === shot.id ? 'active' : ''}`}
                onClick={() => setSelectedShot(shot)}
              >
                <div className="shot-thumbnail">
                  <div className="color-palette">
                    {shot.colorPalette.map((color, i) => (
                      <div key={i} className="color-swatch" style={{ backgroundColor: color }} />
                    ))}
                  </div>
                  <Camera size={40} />
                </div>
                <div className="shot-info">
                  <h3>{shot.name}</h3>
                  <div className="shot-meta">
                    <span className="badge">{shot.shotType}</span>
                    <span className="mood-badge">{shot.mood}</span>
                  </div>
                  <small>{shot.description}</small>
                </div>
              </div>
            ))}
          </div>
        </div>

        {selectedShot && (
          <div className="detail-panel">
            <div className="detail-header">
              <h2>{selectedShot.name}</h2>
              <div className="detail-actions">
                <button className="icon-button"><Edit2 size={18} /></button>
                <button className="icon-button danger" onClick={() => handleDelete(selectedShot.id)}><Trash2 size={18} /></button>
              </div>
            </div>

            <div className="detail-section">
              <div className="meta-info">
                <div><strong>Shot Type:</strong> {selectedShot.shotType}</div>
                <div><strong>Mood:</strong> {selectedShot.mood}</div>
              </div>
            </div>

            <div className="detail-section">
              <h4>Color Palette</h4>
              <div className="palette-display">
                {selectedShot.colorPalette.map((color, i) => (
                  <div key={i} className="palette-color" style={{ backgroundColor: color }} title={color} />
                ))}
              </div>
            </div>

            <div className="detail-section">
              <h4>Description</h4>
              <p>{selectedShot.description}</p>
            </div>

            <div className="detail-section">
              <h4>Technical Notes</h4>
              <p>{selectedShot.notes}</p>
            </div>

            <div className="detail-section">
              <h4>Reference Images</h4>
              <div className="image-upload">
                <button className="button secondary">
                  <Upload size={16} /> Add Inspiration
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

export function StoryboardsPage() {
  const [storyboards, setStoryboards] = useState<Storyboard[]>([
    {
      id: '1',
      title: 'Opening Sequence',
      description: 'First 2 minutes of the film',
      createdAt: '2026-12-15',
      panels: [
        { id: '1', sequenceNumber: 1, image: '', description: 'Wide establishing shot', dialogue: '', cameraDirection: 'Pan right', notes: 'Morning light' },
        { id: '2', sequenceNumber: 2, image: '', description: 'Character enters frame', dialogue: 'Hello', cameraDirection: 'Tracking shot', notes: 'Follow movement' },
      ]
    }
  ])
  const [selectedStoryboard, setSelectedStoryboard] = useState<Storyboard | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [formData, setFormData] = useState({ title: '', description: '' })

  const filtered = storyboards.filter(s =>
    s.title.toLowerCase().includes(searchTerm.toLowerCase())
  )

  const handleAddStoryboard = () => {
    if (formData.title.trim()) {
      setStoryboards([...storyboards, {
        id: Date.now().toString(),
        title: formData.title,
        description: formData.description,
        createdAt: new Date().toISOString().split('T')[0],
        panels: [
          { id: '1', sequenceNumber: 1, image: '', description: '', dialogue: '', cameraDirection: '', notes: '' },
        ]
      }])
      setFormData({ title: '', description: '' })
      setShowForm(false)
    }
  }

  const handleDelete = (id: string) => {
    setStoryboards(storyboards.filter(s => s.id !== id))
    if (selectedStoryboard?.id === id) setSelectedStoryboard(null)
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1>Storyboards</h1>
          <p>Visualize your scenes shot by shot</p>
        </div>
        <button className="button primary" onClick={() => setShowForm(!showForm)}>
          <Plus size={18} /> New Storyboard
        </button>
      </div>

      {showForm && (
        <div className="form-panel">
          <h3>New Storyboard</h3>
          <div className="form-group">
            <label>Title</label>
            <input
              type="text"
              value={formData.title}
              onChange={(e) => setFormData({ ...formData, title: e.target.value })}
              placeholder="e.g., Opening Sequence"
            />
          </div>
          <div className="form-group">
            <label>Description</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              placeholder="Describe the sequence"
              rows={3}
            />
          </div>
          <div className="form-actions">
            <button className="button secondary" onClick={() => { setShowForm(false); setFormData({ title: '', description: '' }) }}>Cancel</button>
            <button className="button primary" onClick={handleAddStoryboard}>Create Storyboard</button>
          </div>
        </div>
      )}

      <div className="page-content-layout">
        <div className="content-main">
          <div className="search-bar">
            <Search size={18} />
            <input
              type="text"
              placeholder="Search storyboards..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>

          <div className="storyboards-grid">
            {filtered.map(storyboard => (
              <div
                key={storyboard.id}
                className={`storyboard-card ${selectedStoryboard?.id === storyboard.id ? 'active' : ''}`}
                onClick={() => setSelectedStoryboard(storyboard)}
              >
                <div className="storyboard-preview">
                  <Grid3x3 size={48} />
                  <span className="panel-count">{storyboard.panels.length} panels</span>
                </div>
                <div className="storyboard-info">
                  <h3>{storyboard.title}</h3>
                  <p>{storyboard.description}</p>
                  <small>{storyboard.createdAt}</small>
                </div>
              </div>
            ))}
          </div>
        </div>

        {selectedStoryboard && (
          <div className="detail-panel">
            <div className="detail-header">
              <h2>{selectedStoryboard.title}</h2>
              <div className="detail-actions">
                <button className="icon-button"><Edit2 size={18} /></button>
                <button className="icon-button danger" onClick={() => handleDelete(selectedStoryboard.id)}><Trash2 size={18} /></button>
              </div>
            </div>

            <div className="detail-section">
              <h4>Description</h4>
              <p>{selectedStoryboard.description}</p>
            </div>

            <div className="detail-section">
              <h4>Panels ({selectedStoryboard.panels.length})</h4>
              <div className="panels-list">
                {selectedStoryboard.panels.map(panel => (
                  <div key={panel.id} className="panel-item">
                    <div className="panel-number">{panel.sequenceNumber}</div>
                    <div className="panel-thumbnail">
                      <Eye size={32} />
                    </div>
                    <div className="panel-details">
                      <p>{panel.description}</p>
                      {panel.dialogue && <small>"{panel.dialogue}"</small>}
                      {panel.cameraDirection && <small>📹 {panel.cameraDirection}</small>}
                    </div>
                  </div>
                ))}
              </div>
              <button className="button secondary full-width" style={{ marginTop: '12px' }}>
                <Plus size={16} /> Add Panel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
