# PEARL Studio

PEARL Studio is a private creative workspace for filmmakers and storytellers. It includes project management, persistent creative memory, an interactive idea map, audio capture/upload, optional OpenAI transcription and creative assistance, and screenplay documents.

[Explore the interactive studio](docs/Interactive-studio.md) for a guide to arranging scenes, tracking character relationships, collecting visual references and planning shots.

![PEARL home with a fictional film in progress](docs/home.jpg)

## What works

- **Personal dashboard:** personalize your name and greeting, resume the latest creative session, revisit recently opened projects, and see counts for your creative materials.
- **Projects:** create, search, sort, edit, duplicate, archive, restore, export, and permanently delete projects. Deletion is confirmed and scoped to the selected project's database records and its verified private media paths.
- **Creative Inbox and memory:** capture thoughts or audio before choosing a project, add manual transcripts, mark/archive/delete ideas, and reference an inbox thought from multiple projects. Search and global memory surface material across projects without merging or rewriting it.
- **Audio:** record in the browser or upload an existing audio file. Audio is retained on the server. Transcription requires an OpenAI API key; without one, the recording is still saved and the UI explains what is missing. Transcripts stay verbatim, while AI-extracted categories and suggestions are stored separately. You can add ideas or manually transcribe recordings without an API key.
- **Idea map:** explore creative perspectives, search/filter and focus ideas, arrange and position nodes, create/edit/delete ideas and labeled connections, inspect details, and navigate large maps with a minimap. Positions persist; maps can be exported as SVG or structured JSON.
- **Timeline:** review a project's ideas, recordings, screenplay revisions, and milestones in chronological order.
- **Screenwriting:** create and edit screenplay documents with debounced autosave, scene navigation, word count and estimated duration, revision history, alternative storylines, and Fountain/plain-text exports. Optional AI generation is explicitly user-triggered.
- **Backups:** export and restore a project ZIP containing its project data and associated recordings. Restore validates archive paths and media before importing; credentials are not included.
- **Optional AI partner:** when configured and explicitly requested, existing AI features can use selected project context. AI-originated content is distinguished from user contributions; no AI request is required for the manual creative workflows above.
- **Private access:** the API requires a password-configured login. Signed, expiring sessions protect project data and audio; a separate device token is available for future hardware.

This is not yet a production deployment. It does not include team accounts, cloud backups, multi-user permissions, or a full production-planning suite. Keep the service behind a private network or authenticated gateway until you have reviewed and hardened your deployment.

## Requirements

- Node.js 20+ and npm
- Python 3.11+
- An OpenAI API key for transcription and AI-assisted features (optional for manual project work)

## Local setup

1. Copy `.env.example` to `.env`.
2. Set `PEARL_ACCESS_PASSWORD` to a long, unique password. Keep `.env` local; Git ignores it. Set `OPENAI_API_KEY` to enable transcription and AI features. Optionally set a strong `PEARL_DEVICE_TOKEN` for a future device.
3. Install frontend packages and Python dependencies:

   ```sh
   npm install
   python -m venv .venv
   . .venv/bin/activate
   pip install -r backend/requirements.txt
   ```

4. Start both development servers:

   ```sh
   npm run dev
   ```

   The frontend is at <http://localhost:5173>; the API is at <http://localhost:8000>. The API docs are at <http://localhost:8000/docs>.

The backend reads `.env` from the repository root. SQLite and uploaded recordings are created in `data/` by default; change `PEARL_DATA_DIR` to use another dedicated, private, persistent location. The app restricts its data directory and recording directory to the current user, and the database, recordings, and `.env` use private file permissions. Do not commit `.env`, `data/`, or uploaded audio.

## GitHub Codespaces

To configure an OpenAI key without putting it in the repository or chat, open the repository on GitHub and go to **Settings → Secrets and variables → Codespaces → New repository secret**. Set the name to `OPENAI_API_KEY`, paste the key into the secret-value field on GitHub, and save it. Repository Codespaces secrets are injected into the Codespace environment; restart the Codespace after adding a secret so the backend can read it. Never add the key to frontend files or commit `.env`.

Open the repository in a Codespace, then run `npm install`, install `backend/requirements.txt`, and run `npm run dev`. `.devcontainer/devcontainer.json` marks ports 5173 and 8000 as **private**. Confirm the forwarded-port visibility remains private before sharing a Codespace. The app should not be made public without TLS, rate limiting, backups, and a production-grade identity provider.

## Configuration

| Variable | Required | Purpose |
| --- | --- | --- |
| `PEARL_ACCESS_PASSWORD` | Yes | Password for the private studio login. No insecure default is provided. |
| `PEARL_DEVICE_TOKEN` | For device uploads | Separate bearer credential for a future trusted recording device. Treat it as a secret. |
| `PEARL_SESSION_TTL_HOURS` | No | Session lifetime (default: 12 hours). |
| `PEARL_DATA_DIR` | No | SQLite database and audio storage directory (default: `./data`). |
| `OPENAI_API_KEY` | For AI features | Used only by the backend, never sent to or embedded in the frontend. |
| `PEARL` | Compatibility fallback | Also accepted as the OpenAI key when an existing Codespaces secret uses the name `PEARL`; prefer `OPENAI_API_KEY` for new secrets. |
| `OPENAI_MODEL` | No | Chat/completion model (default: `gpt-4o-mini`). |
| `OPENAI_TRANSCRIPTION_MODEL` | No | Transcription model (default: `whisper-1`). |
| `PEARL_CORS_ORIGINS` | No | Comma-separated frontend origins (default: localhost Vite origin). |

## Architecture

- `src/`: React + TypeScript + Vite user interface. React Flow (`@xyflow/react`) renders the idea map; Lucide provides icons.
- `backend/main.py`: FastAPI endpoints, HMAC-signed sessions, SQLite persistence, audio upload, and server-side OpenAI calls.
- `backend/requirements.txt`: Python runtime dependencies.
- `data/`: runtime-only SQLite database and original uploaded audio; ignored by Git.

The AI assistant receives selected project context only for explicitly requested AI actions. Responses and generated screenplay text are stored as AI-originated content. User ideas are not overwritten. Long-form writing must begin with a saved user-owned outline; the API then constrains feature screenplay generation to the requested scene. Cross-project AI suggestions, contradiction analysis, treatments from accumulated thoughts, and complete film/television development are not included. Expandable idea clusters, complete graph-wide undo, and automatic scene reordering are also not yet included. Backups cover project-associated recordings; inbox-only audio is not bundled into a project backup.

## API and hardware integration

All `/api/*` project endpoints require `Authorization: Bearer <session-token>`. Obtain a session token by sending `POST /api/auth/login` with JSON `{"password":"..."}`. The browser handles this automatically after login.

For future ESP32-S3 integration, send recorded audio as multipart form data to:

```text
POST /api/device/audio
Authorization: Bearer <PEARL_DEVICE_TOKEN>
Content-Type: multipart/form-data
```

Include `project_id` and an `audio` file field. The device token is checked separately from browser sessions. A device is not expected to call OpenAI directly; transcription is performed by the backend when an API key is configured. Use HTTPS and rotate the device token before real-world deployment. The audio route accepts files up to 50 MB. A project ID must already exist.

## Development checks

```sh
npm run build
python -m unittest discover -s backend -p 'test_*.py'
```

The tests use a temporary SQLite directory and do not require an OpenAI key.
