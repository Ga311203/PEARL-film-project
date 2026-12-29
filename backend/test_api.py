import os
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend import main


class PearlApiTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp_dir = tempfile.TemporaryDirectory()
        data_dir = Path(self.temp_dir.name)
        main.DATA_DIR = data_dir
        main.DB_PATH = data_dir / "pearl.sqlite3"
        main.UPLOAD_DIR = data_dir / "recordings"
        main.COVER_DIR = data_dir / "covers"
        main.VISUAL_DIR = data_dir / "visual-references"
        main.SESSION_KEY = b"test-session-signing-key"
        self.environment = patch.dict(os.environ, {
            "PEARL_ACCESS_PASSWORD": "test-password",
            "PEARL_DEVICE_TOKEN": "device-only-secret",
            "PEARL": "",
        }, clear=False)
        self.environment.start()
        os.environ.pop("OPENAI_API_KEY", None)
        self.client_context = TestClient(main.app)
        self.client = self.client_context.__enter__()
        login = self.client.post("/api/auth/login", json={"password": "test-password"})
        self.assertEqual(login.status_code, 200)
        self.headers = {"Authorization": f"Bearer {login.json()['token']}"}

    def tearDown(self) -> None:
        self.client_context.__exit__(None, None, None)
        self.environment.stop()
        self.temp_dir.cleanup()

    def test_workspace_version_and_remapping(self):
        headers = self.headers
        root = "/api/projects"
        url = root + "/welcome"
        person = self.client.post(url + "/ideas", headers=headers, json={"title":"Lia","category":"character"}).json()["id"]
        scene = self.client.post(url + "/scenes", headers=headers, json={"title": "Station"}).json()["id"]
        payload = {"version": 0, "pieces": [
            {"id": "one", "kind": "cast", "subject": person, "x": -32, "refs": [person]},
            {"id": "two", "kind": "note", "group": "stage:" + scene, "text": "Key light"},
        ]}
        self.assertEqual(self.client.put(url + "/workspace",json=payload).status_code,401)
        self.assertEqual(self.client.put(url + "/workspace",headers=headers,json=payload).status_code,200)
        self.assertEqual(self.client.put(url + "/workspace",headers=headers,json=payload).status_code,409)
        copy = self.client.post(url+"/duplicate",headers=headers).json()["id"]
        backup = self.client.get(url+"/backup",headers=headers)
        restored = self.client.post(root+"/restore",headers=headers,
            files={"backup":("film.zip",backup.content,"application/zip")}).json()["id"]
        for target in [copy,restored]:
            row, note = self.client.get(f"{root}/{target}/workspace", headers=headers).json()["pieces"]
            copied_scene = self.client.get(f"{root}/{target}/scenes", headers=headers).json()[0]["id"]
            self.assertNotEqual(copied_scene, scene)
            self.assertEqual(note["group"], "stage:" + copied_scene)
            self.assertNotEqual(row["subject"],person)
            self.assertEqual(row["refs"],[row["subject"]])
            self.assertEqual(row["x"],-32)
            self.assertEqual(row["subject"],self.client.get(f"{root}/{target}/characters",headers=headers).json()[0]["id"])

    def test_saving_an_image_preserves_portrait_and_scene_roles(self):
        url = "/api/projects/welcome"
        h = self.headers
        person = self.client.post(url + "/ideas", headers=h, json={"title": "Caro", "category": "character"}).json()["id"]
        scene = self.client.post(url + "/scenes", headers=h, json={"title": "Riverbank"}).json()["id"]
        ref = self.client.post(url + "/visual-references/upload", headers=h, data={"title": "Caro"},
                               files={"image": ("actor.png", b"\x89PNG\r\n\x1a\ntest", "image/png")}).json()["id"]
        links = f"{url}/visual-references/{ref}/ideas"
        self.client.post(links, headers=h, json={"idea_ids": [person], "relation": "portrait"})
        data = {"idea_ids": [person, scene], "relation": "scene still", "preserve_labels": True}
        result = self.client.put(links, headers=h, json=data).json()
        self.assertEqual({i["id"]: i["relation"] for i in result["linked_ideas"]},
                         {person: "portrait", scene: "scene still"})

    def test_restore_bin_and_order(self):
        h = self.headers
        url = "/api/projects/welcome"
        ids = [self.client.post(url+"/scenes",headers=h,json={"title":name}).json()["id"] for name in ("A","B")]
        self.assertEqual(self.client.put(url+"/scene-order",headers=h,json={"ids":ids[:1]}).status_code,409)
        self.assertEqual(self.client.put(url+"/scene-order",headers=h,json={"ids":ids[::-1]}).status_code,200)
        person = self.client.post(url+"/ideas",headers=h,json={"title":"Maria","category":"character"}).json()["id"]
        self.client.post(url+"/connections",headers=h,json={"source_id":person,"target_id":ids[1],"label":"Features"})
        for key in [person,ids[1]]:
            self.assertEqual(self.client.post(url+"/bin/"+key,headers=h).status_code,200)
        self.assertEqual(len(self.client.get(url+"/bin",headers=h).json()),2)
        for key in [person,ids[1]]:
            self.assertEqual(self.client.post(url+"/bin/"+key+"/restore",headers=h).status_code,200)
        scenes = self.client.get(url+"/scenes",headers=h).json()
        self.assertEqual([s["id"] for s in scenes],ids[::-1])
        self.assertEqual(scenes[0]["characters"][0]["id"],person)

    def test_image_selection_checks_before_chat(self):
        result = self.client.post("/api/projects/welcome/chat",headers=self.headers,
            json={"message":"Describe the lighting","image_ids":["unknown"]})
        self.assertEqual(result.status_code,404)

    def test_context_prioritizes_late_passages_and_scopes_scene_details(self):
        def post(path, **data):
            result = self.client.post("/api/projects" + path, headers=self.headers, json=data)
            self.assertEqual(result.status_code, 201, result.text[:200])
            return result.json()["id"]

        film = post("", name="Island")
        other = post("", name="Mountain")
        post(f"/{other}/scenes", title="Separate scene", emotional_tone="unrelated sentiment")
        scene = post(f"/{film}/scenes", title="Crossing", emotional_tone="uncertainty")
        person = post(f"/{film}/ideas", title="Mara", category="character")
        post(f"/{film}/connections", source_id=scene, target_id=person, label="features")
        post(f"/{film}/documents", title="Draft", doc_type="screenplay scene", prompt="manual",
             content="Quiet. " * 6000 + "Underwater lantern")
        with main.database() as conn:
            context = main.project_context(conn, film, "Where is the lantern?")
        self.assertIn("Underwater lantern", context)
        self.assertIn("uncertainty", context)
        self.assertIn("Crossing → features → Mara", context)
        self.assertNotIn("unrelated sentiment", context)
        self.assertLessEqual(len(context), 30000)

    def test_production_assets_follow_project_lifecycle(self):
        headers = self.headers
        root = "/api/projects"
        project = self.client.post(root, headers=headers, json={"name":"Test film"}).json()["id"]
        url = f"{root}/{project}"
        entry = {"id":"frame1", "name":"Dawn", "kind":"storyboards", "createdAt":"2026-12-18",
                 "panels":[{"description":"Wide"}]}
        path = url + "/production"
        self.assertEqual(self.client.put(path, json=entry).status_code, 401)
        self.assertEqual(self.client.put(path, headers=headers, json=entry).status_code, 200)
        entry["name"] = "Dusk"
        self.client.put(path, headers=headers, json=entry)
        copy = self.client.post(url+"/duplicate", headers=headers).json()["id"]
        backup = self.client.get(url+"/backup", headers=headers)
        restored = self.client.post(root+"/restore", headers=headers,
            files={"backup":("film.zip",backup.content,"application/zip")}).json()["id"]
        self.client.delete(path+"/storyboards/frame1", headers=headers)
        self.assertEqual(self.client.get(path+"/storyboards",headers=headers).json(), [])
        for target in [copy,restored]:
            rows = self.client.get(f"{root}/{target}/production/storyboards",headers=headers).json()
            self.assertEqual([item["name"] for item in rows], ["Dusk"])
            self.assertEqual(rows[0]["panels"][0]["description"], "Wide")

    def test_authentication_and_memory_origin_are_preserved(self) -> None:
        self.assertEqual(self.client.get("/api/projects").status_code, 401)
        projects = self.client.get("/api/projects", headers=self.headers).json()
        project_id = projects[0]["id"]

        created = self.client.post(
            f"/api/projects/{project_id}/ideas",
            headers=self.headers,
            json={"title": "The last lighthouse", "description": "A keeper remembers the sea.", "category": "character", "origin": "user"},
        )
        self.assertEqual(created.status_code, 201)
        idea_id = created.json()["id"]
        self.assertEqual(created.json()["origin"], "user")

        memory = self.client.get(f"/api/projects/{project_id}/memory", headers=self.headers).json()
        self.assertEqual(memory["ideas"][0]["id"], idea_id)
        self.assertEqual(memory["ideas"][0]["description"], "A keeper remembers the sea.")

    def test_audio_is_saved_without_key_and_manual_transcript_cannot_overwrite(self) -> None:
        project_id = self.client.get("/api/projects", headers=self.headers).json()[0]["id"]
        response = self.client.post(
            f"/api/projects/{project_id}/recordings",
            headers=self.headers,
            files={"audio": ("voice-note.wav", b"sample audio bytes", "audio/wav")},
        )
        self.assertEqual(response.status_code, 201)
        recording = response.json()
        self.assertEqual(recording["transcription_status"], "needs_api_key")
        self.assertTrue((main.UPLOAD_DIR / f"{recording['id']}.wav").is_file())

        saved = self.client.put(
            f"/api/projects/{project_id}/recordings/{recording['id']}/transcript",
            headers=self.headers,
            json={"transcript": "An idea about a lighthouse."},
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["transcription_status"], "manual")
        self.assertEqual(saved.json()["transcript"], "An idea about a lighthouse.")

        conflict = self.client.put(
            f"/api/projects/{project_id}/recordings/{recording['id']}/transcript",
            headers=self.headers,
            json={"transcript": "Replace the original"},
        )
        self.assertEqual(conflict.status_code, 409)

    def test_idea_connections_reject_cross_project_ids(self) -> None:
        project_id = self.client.get("/api/projects", headers=self.headers).json()[0]["id"]
        project = self.client.post(
            "/api/projects", headers=self.headers, json={"name": "Second story", "description": ""}
        ).json()
        first = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "First", "origin": "user"},
        ).json()
        other = self.client.post(
            f"/api/projects/{project['id']}/ideas", headers=self.headers,
            json={"title": "Other", "origin": "user"},
        ).json()
        response = self.client.post(
            f"/api/projects/{project_id}/connections",
            headers=self.headers,
            json={"source_id": first["id"], "target_id": other["id"]},
        )
        self.assertEqual(response.status_code, 400)

    def test_character_dossiers_scene_cards_and_visual_references_preserve_shared_sources(self) -> None:
        project = self.client.post("/api/projects", headers=self.headers, json={"name": "Connected film"}).json()
        project_id = project["id"]
        character = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "Mara", "description": "A cartographer who fears the sea.", "category": "character", "origin": "user"},
        ).json()
        profile = self.client.put(
            f"/api/projects/{project_id}/characters/{character['id']}", headers=self.headers,
            json={"age": "34", "narrative_role": "Protagonist", "backstory": "She left the island once.",
                  "internal_conflict": "She fears being known.", "character_arc": "Learns to trust."},
        )
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.json()["backstory"], "She left the island once.")
        self.assertEqual(profile.json()["description"], character["description"])

        screenplay = self.client.post(
            f"/api/projects/{project_id}/documents", headers=self.headers,
            json={"doc_type": "screenplay", "title": "First draft", "prompt": "save", "content": "INT. LIGHTHOUSE - NIGHT"},
        ).json()
        scene = self.client.post(
            f"/api/projects/{project_id}/scenes", headers=self.headers,
            json={"title": "The chart room", "description": "Mara finds a tide map.", "act": "Act I",
                  "location": "Lighthouse", "conflict": "The map contradicts her memory.",
                  "estimated_minutes": 3.5, "screenplay_document_id": screenplay["id"]},
        )
        self.assertEqual(scene.status_code, 201)
        scene_id = scene.json()["id"]
        self.assertEqual(scene.json()["screenplay_document_id"], screenplay["id"])
        self.assertEqual(scene.json()["estimated_minutes"], 3.5)
        self.assertEqual(
            self.client.post(
                f"/api/projects/{project_id}/connections", headers=self.headers,
                json={"source_id": character["id"], "target_id": scene_id, "label": "appears in"},
            ).status_code,
            201,
        )
        scenes = self.client.get(f"/api/projects/{project_id}/scenes", headers=self.headers).json()
        self.assertEqual(scenes[0]["characters"][0]["title"], "Mara")
        self.assertEqual(self.client.get(f"/api/projects/{project_id}/story-settings", headers=self.headers).json()["structure"], "three-act")
        self.assertEqual(
            self.client.put(
                f"/api/projects/{project_id}/story-settings", headers=self.headers,
                json={"structure": "nonlinear", "episode_label": ""},
            ).json()["structure"],
            "nonlinear",
        )
        update = self.client.patch(
            f"/api/projects/{project_id}/scenes/{scene_id}", headers=self.headers,
            json={"title": "The altered chart room", "sort_order": 5, "development_status": "draft"},
        )
        self.assertEqual(update.status_code, 200)
        self.assertEqual(update.json()["sort_order"], 5)
        self.assertEqual(
            self.client.get(f"/api/projects/{project_id}/memory", headers=self.headers).json()["documents"][0]["content"],
            "INT. LIGHTHOUSE - NIGHT",
        )

        image_bytes = b"\x89PNG\r\n\x1a\nvalid image fixture"
        visual = self.client.post(
            f"/api/projects/{project_id}/visual-references/upload", headers=self.headers,
            data={"title": "Mara portrait", "category": "casting", "creator": "Studio reference",
                  "attribution": "Used with permission"},
            files={"image": ("portrait.png", image_bytes, "image/png")},
        )
        self.assertEqual(visual.status_code, 201)
        visual_id = visual.json()["id"]
        linked = self.client.put(
            f"/api/projects/{project_id}/visual-references/{visual_id}/ideas", headers=self.headers,
            json={"idea_ids": [character["id"], scene_id], "relation": "reference"},
        )
        self.assertEqual(linked.status_code, 200)
        self.assertEqual({idea["id"] for idea in linked.json()["linked_ideas"]}, {character["id"], scene_id})
        image = self.client.get(
            f"/api/projects/{project_id}/visual-references/{visual_id}/image", headers=self.headers,
        )
        self.assertEqual(image.content, image_bytes)
        self.assertEqual(
            self.client.get(f"/api/projects/{project_id}/visual-references/{visual_id}/image").status_code,
            401,
        )

        imported = self.client.post(
            f"/api/projects/{project_id}/pinterest-references", headers=self.headers,
            json={"title": "Roman interiors", "source_url": "https://www.pinterest.com/example/rome/"},
        )
        self.assertEqual(imported.status_code, 201)
        self.assertEqual(imported.json()["source_url"], "https://www.pinterest.com/example/rome/")
        rejected = self.client.post(
            f"/api/projects/{project_id}/pinterest-references", headers=self.headers,
            json={"title": "Not Pinterest", "source_url": "https://pinterest.com.evil.example/pin/1"},
        )
        self.assertEqual(rejected.status_code, 422)

    def test_new_ideas_get_separated_positions_and_duplicate_titles_are_rejected(self) -> None:
        project = self.client.post("/api/projects", headers=self.headers, json={"name": "Idea map"}).json()
        project_id = project["id"]
        first = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "The silver room", "origin": "user"},
        )
        second = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "A distant bell", "origin": "user"},
        )
        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)
        self.assertGreaterEqual(abs(first.json()["x"] - second.json()["x"]), 190)
        duplicate = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": " the silver room ", "origin": "user"},
        )
        self.assertEqual(duplicate.status_code, 409)
        unfinished = self.client.patch(
            f"/api/projects/{project_id}/ideas/{first.json()['id']}", headers=self.headers,
            json={"status": "unfinished"},
        )
        self.assertEqual(unfinished.status_code, 200)
        self.assertEqual(unfinished.json()["status"], "unfinished")

    def test_device_token_is_limited_to_audio_uploads(self) -> None:
        self.assertEqual(
            self.client.get("/api/projects", headers={"Authorization": "Bearer device-only-secret"}).status_code,
            401,
        )
        project_id = self.client.get("/api/projects", headers=self.headers).json()[0]["id"]
        response = self.client.post(
            "/api/device/audio",
            headers={"Authorization": "Bearer device-only-secret"},
            data={"project_id": project_id},
            files={"audio": ("device.wav", b"sample audio bytes", "audio/wav")},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["transcription_status"], "needs_api_key")

    def test_transcription_keeps_original_and_saves_separate_categorized_suggestions(self) -> None:
        os.environ["OPENAI_API_KEY"] = "test-key"
        mock_client = SimpleNamespace(
            audio=SimpleNamespace(
                transcriptions=SimpleNamespace(
                    create=lambda **_: SimpleNamespace(text="A lighthouse keeper hides a letter.")
                )
            ),
            chat=SimpleNamespace(
                completions=SimpleNamespace(
                    create=lambda **_: SimpleNamespace(
                        choices=[SimpleNamespace(message=SimpleNamespace(content='{"ideas":[{"title":"The keeper","description":"A lighthouse keeper hides a letter.","category":"character"}]}'))]
                    )
                )
            ),
        )
        project_id = self.client.get("/api/projects", headers=self.headers).json()[0]["id"]
        with patch.object(main, "openai_client", return_value=mock_client):
            response = self.client.post(
                f"/api/projects/{project_id}/recordings",
                headers=self.headers,
                files={"audio": ("voice-note.wav", b"sample audio bytes", "audio/wav")},
            )
        self.assertEqual(response.status_code, 201)
        recording = response.json()
        self.assertEqual(recording["transcript"], "A lighthouse keeper hides a letter.")
        ideas = self.client.get(f"/api/projects/{project_id}/memory", headers=self.headers).json()["ideas"]
        originals = [idea for idea in ideas if idea["origin"] == "transcript"]
        suggestions = [idea for idea in ideas if idea["origin"] == "ai"]
        self.assertEqual(len(originals), 1)
        self.assertEqual(originals[0]["description"], recording["transcript"])
        self.assertEqual(suggestions[0]["category"], "character")
        self.assertEqual(suggestions[0]["source_recording_id"], recording["id"])

    def test_feature_screenplay_requires_a_user_saved_outline(self) -> None:
        project_id = self.client.get("/api/projects", headers=self.headers).json()[0]["id"]
        feature_request = {
            "doc_type": "feature screenplay",
            "title": "The Lighthouse",
            "prompt": "Write scene 1 at the lighthouse.",
        }
        blocked = self.client.post(
            f"/api/projects/{project_id}/documents", headers=self.headers, json=feature_request
        )
        self.assertEqual(blocked.status_code, 409)

        outline = self.client.post(
            f"/api/projects/{project_id}/documents",
            headers=self.headers,
            json={
                "doc_type": "three-act outline",
                "title": "Approved outline",
                "prompt": "Save a user-approved outline.",
                "content": "Act I: The keeper finds a letter.",
            },
        )
        self.assertEqual(outline.status_code, 201)
        missing_key = self.client.post(
            f"/api/projects/{project_id}/documents", headers=self.headers, json=feature_request
        )
        self.assertEqual(missing_key.status_code, 503)

    def test_ai_chat_without_key_reports_missing_configuration_without_saving_a_failed_turn(self) -> None:
        project_id = self.client.get("/api/projects", headers=self.headers).json()[0]["id"]
        response = self.client.post(
            f"/api/projects/{project_id}/chat",
            headers=self.headers,
            json={"message": "Help me explore this story."},
        )
        self.assertEqual(response.status_code, 503)
        self.assertIn("OPENAI_API_KEY", response.json()["detail"])
        memory = self.client.get(f"/api/projects/{project_id}/memory", headers=self.headers).json()
        self.assertEqual(memory["messages"], [])

    def test_project_ideas_transcript_and_original_audio_survive_database_restart(self) -> None:
        project = self.client.post(
            "/api/projects",
            headers=self.headers,
            json={"name": "Persistence test", "description": "A story that stays."},
        ).json()
        project_id = project["id"]
        idea = self.client.post(
            f"/api/projects/{project_id}/ideas",
            headers=self.headers,
            json={"title": "The remembered shore", "description": "A memory by the water.", "origin": "user"},
        ).json()
        recording = self.client.post(
            f"/api/projects/{project_id}/recordings",
            headers=self.headers,
            files={"audio": ("shore.wav", b"preserved original audio", "audio/wav")},
        ).json()
        self.client.put(
            f"/api/projects/{project_id}/recordings/{recording['id']}/transcript",
            headers=self.headers,
            json={"transcript": "The tide brought back a name."},
        )

        self.client_context.__exit__(None, None, None)
        main.SESSION_KEY = b"new-session-key-after-restart"
        main.initialize_database()
        self.client_context = TestClient(main.app)
        self.client = self.client_context.__enter__()
        login = self.client.post("/api/auth/login", json={"password": "test-password"})
        restarted_headers = {"Authorization": f"Bearer {login.json()['token']}"}

        memory = self.client.get(f"/api/projects/{project_id}/memory", headers=restarted_headers).json()
        self.assertEqual(memory["project"]["name"], "Persistence test")
        self.assertTrue(any(item["id"] == idea["id"] for item in memory["ideas"]))
        self.assertTrue(any(item["transcript"] == "The tide brought back a name." for item in memory["recordings"]))
        audio = self.client.get(f"/api/recordings/{recording['id']}/audio", headers=restarted_headers)
        self.assertEqual(audio.content, b"preserved original audio")

    def test_project_delete_cascades_only_its_data_and_removes_its_audio(self) -> None:
        first = self.client.post(
            "/api/projects", headers=self.headers,
            json={"name": "First project", "description": "Delete this one"},
        ).json()
        second = self.client.post(
            "/api/projects", headers=self.headers,
            json={"name": "Keep this project", "description": "Preserve this one"},
        ).json()
        first_idea = self.client.post(
            f"/api/projects/{first['id']}/ideas", headers=self.headers,
            json={"title": "First idea", "origin": "user"},
        ).json()
        second_idea = self.client.post(
            f"/api/projects/{second['id']}/ideas", headers=self.headers,
            json={"title": "Second idea", "origin": "user"},
        ).json()
        first_audio = self.client.post(
            f"/api/projects/{first['id']}/recordings", headers=self.headers,
            files={"audio": ("first.wav", b"first audio", "audio/wav")},
        ).json()
        cover_bytes = b"\x89PNG\r\n\x1a\nprivate cover fixture"
        cover = self.client.post(
            f"/api/projects/{first['id']}/cover", headers=self.headers,
            files={"image": ("cover.png", cover_bytes, "image/png")},
        )
        self.assertEqual(cover.status_code, 200)
        first_cover_path = main.COVER_DIR / cover.json()["cover_image"]
        first_visual = self.client.post(
            f"/api/projects/{first['id']}/visual-references/upload", headers=self.headers,
            data={"title": "First project's visual"},
            files={"image": ("first.png", b"\x89PNG\r\n\x1a\nfirst visual", "image/png")},
        ).json()
        second_visual = self.client.post(
            f"/api/projects/{second['id']}/visual-references/upload", headers=self.headers,
            data={"title": "Second project's visual"},
            files={"image": ("second.png", b"\x89PNG\r\n\x1a\nsecond visual", "image/png")},
        ).json()
        first_visual_path = main.VISUAL_DIR / f"{first_visual['id']}.png"
        second_visual_path = main.VISUAL_DIR / f"{second_visual['id']}.png"
        second_audio = self.client.post(
            f"/api/projects/{second['id']}/recordings", headers=self.headers,
            files={"audio": ("second.wav", b"second audio", "audio/wav")},
        ).json()
        with main.database() as conn:
            first_path = Path(conn.execute("SELECT path FROM recordings WHERE id=?", (first_audio["id"],)).fetchone()["path"])
            second_path = Path(conn.execute("SELECT path FROM recordings WHERE id=?", (second_audio["id"],)).fetchone()["path"])
        self.assertTrue(first_path.is_file())
        self.assertTrue(second_path.is_file())
        self.assertTrue(first_cover_path.is_file())
        self.assertTrue(first_visual_path.is_file())
        self.assertTrue(second_visual_path.is_file())

        deleted = self.client.delete(f"/api/projects/{first['id']}", headers=self.headers)
        self.assertEqual(deleted.status_code, 200)
        self.assertFalse(first_path.exists())
        self.assertFalse(first_cover_path.exists())
        self.assertFalse(first_visual_path.exists())
        self.assertTrue(second_path.is_file())
        self.assertTrue(second_visual_path.is_file())
        self.assertEqual(
            [reference["id"] for reference in self.client.get(
                f"/api/projects/{second['id']}/visual-references", headers=self.headers,
            ).json()],
            [second_visual["id"]],
        )
        projects = self.client.get("/api/projects", headers=self.headers).json()
        self.assertNotIn(first["id"], [project["id"] for project in projects])
        retained = self.client.get(f"/api/projects/{second['id']}/memory", headers=self.headers).json()
        self.assertEqual([idea["id"] for idea in retained["ideas"]], [second_idea["id"]])
        self.assertEqual([recording["id"] for recording in retained["recordings"]], [second_audio["id"]])
        with main.database() as conn:
            self.assertEqual(conn.execute("PRAGMA foreign_key_check").fetchall(), [])
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM ideas WHERE id=?", (first_idea["id"],)).fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM ideas WHERE id=?", (second_idea["id"],)).fetchone()[0], 1)

    def test_project_delete_refuses_media_paths_outside_its_private_directory(self) -> None:
        project = self.client.post("/api/projects", headers=self.headers, json={"name": "Path safety"}).json()
        recording = self.client.post(
            f"/api/projects/{project['id']}/recordings", headers=self.headers,
            files={"audio": ("safe.wav", b"safe source", "audio/wav")},
        ).json()
        with tempfile.TemporaryDirectory() as external_directory:
            external_file = Path(external_directory) / "do-not-delete.wav"
            external_file.write_bytes(b"outside project data")
            with main.database() as conn:
                conn.execute("UPDATE recordings SET path=? WHERE id=?", (str(external_file), recording["id"]))
            response = self.client.delete(f"/api/projects/{project['id']}", headers=self.headers)
            self.assertEqual(response.status_code, 409)
            self.assertTrue(external_file.is_file())
            self.assertEqual(
                self.client.get(f"/api/projects/{project['id']}/memory", headers=self.headers).status_code, 200
            )

    def test_project_duplicate_copies_project_memory_and_audio_independently(self) -> None:
        project = self.client.post(
            "/api/projects", headers=self.headers,
            json={"name": "Source film", "description": "A remembered shore.", "genre": "Drama", "status": "writing"},
        ).json()
        recording = self.client.post(
            f"/api/projects/{project['id']}/recordings", headers=self.headers,
            files={"audio": ("shore.wav", b"original audio", "audio/wav")},
        ).json()
        first = self.client.post(
            f"/api/projects/{project['id']}/ideas", headers=self.headers,
            json={"title": "The shore", "description": "A recurring place.", "category": "location",
                  "origin": "user", "source_recording_id": recording["id"], "x": 180, "y": 260},
        ).json()
        second = self.client.post(
            f"/api/projects/{project['id']}/ideas", headers=self.headers,
            json={"title": "The return", "origin": "user"},
        ).json()
        connection = self.client.post(
            f"/api/projects/{project['id']}/connections", headers=self.headers,
            json={"source_id": first["id"], "target_id": second["id"], "label": "echoes"},
        )
        self.assertEqual(connection.status_code, 201)
        document = self.client.post(
            f"/api/projects/{project['id']}/documents", headers=self.headers,
            json={"doc_type": "outline", "title": "Saved outline", "prompt": "save",
                  "content": "The story returns to the shore."},
        )
        self.assertEqual(document.status_code, 201)
        character = self.client.post(
            f"/api/projects/{project['id']}/ideas", headers=self.headers,
            json={"title": "Ivo", "category": "character", "origin": "user"},
        ).json()
        self.client.put(
            f"/api/projects/{project['id']}/characters/{character['id']}", headers=self.headers,
            json={"backstory": "He remembers every crossing."},
        )
        scene = self.client.post(
            f"/api/projects/{project['id']}/scenes", headers=self.headers,
            json={"title": "The crossing", "act": "Act III", "screenplay_document_id": document.json()["id"]},
        ).json()
        visual_bytes = b"\x89PNG\r\n\x1a\nduplicate image fixture"
        visual = self.client.post(
            f"/api/projects/{project['id']}/visual-references/upload", headers=self.headers,
            data={"title": "Shore palette", "category": "colour grading"},
            files={"image": ("shore.png", visual_bytes, "image/png")},
        ).json()
        self.client.put(
            f"/api/projects/{project['id']}/visual-references/{visual['id']}/ideas", headers=self.headers,
            json={"idea_ids": [character["id"], scene["id"]], "relation": "reference"},
        )

        response = self.client.post(f"/api/projects/{project['id']}/duplicate", headers=self.headers)
        self.assertEqual(response.status_code, 201)
        duplicate = response.json()
        self.assertNotEqual(duplicate["id"], project["id"])
        self.assertEqual(duplicate["name"], "Source film copy")
        self.assertEqual(duplicate["genre"], "Drama")
        copied = self.client.get(f"/api/projects/{duplicate['id']}/memory", headers=self.headers).json()
        self.assertEqual(
            {idea["title"] for idea in copied["ideas"]},
            {"The shore", "The return", "Ivo", "The crossing"},
        )
        self.assertEqual(copied["connections"][0]["label"], "echoes")
        self.assertEqual(copied["documents"][0]["content"], "The story returns to the shore.")
        copied_character = self.client.get(
            f"/api/projects/{duplicate['id']}/characters", headers=self.headers,
        ).json()[0]
        self.assertNotEqual(copied_character["id"], character["id"])
        self.assertEqual(copied_character["backstory"], "He remembers every crossing.")
        copied_scene = self.client.get(f"/api/projects/{duplicate['id']}/scenes", headers=self.headers).json()[0]
        self.assertEqual(copied_scene["title"], "The crossing")
        self.assertEqual(copied_scene["screenplay_document_id"], copied["documents"][0]["id"])
        copied_visual = self.client.get(
            f"/api/projects/{duplicate['id']}/visual-references", headers=self.headers,
        ).json()[0]
        self.assertNotEqual(copied_visual["id"], visual["id"])
        self.assertEqual(len(copied_visual["linked_ideas"]), 2)
        self.assertEqual(
            self.client.get(
                f"/api/projects/{duplicate['id']}/visual-references/{copied_visual['id']}/image",
                headers=self.headers,
            ).content,
            visual_bytes,
        )
        copied_recording = copied["recordings"][0]
        self.assertNotEqual(copied_recording["id"], recording["id"])
        with main.database() as conn:
            source_path = Path(conn.execute("SELECT path FROM recordings WHERE id=?", (recording["id"],)).fetchone()["path"])
            duplicate_path = Path(conn.execute("SELECT path FROM recordings WHERE id=?", (copied_recording["id"],)).fetchone()["path"])
        self.assertTrue(source_path.is_file())
        self.assertTrue(duplicate_path.is_file())
        self.assertNotEqual(source_path, duplicate_path)
        self.assertEqual(source_path.read_bytes(), duplicate_path.read_bytes())

    def test_project_archive_restore_and_custom_settings(self) -> None:
        project = self.client.post(
            "/api/projects", headers=self.headers, json={"name": "Archive test"},
        ).json()
        archived = self.client.post(f"/api/projects/{project['id']}/archive", headers=self.headers)
        self.assertEqual(archived.status_code, 200)
        self.assertIsNotNone(archived.json()["archived_at"])
        self.assertEqual(
            self.client.get(f"/api/projects/{project['id']}/memory", headers=self.headers).status_code, 200
        )
        restored = self.client.post(f"/api/projects/{project['id']}/restore", headers=self.headers)
        self.assertEqual(restored.status_code, 200)
        self.assertIsNone(restored.json()["archived_at"])

        defaults = self.client.get("/api/settings", headers=self.headers).json()
        self.assertEqual(defaults["display_name"], "Andrea")
        updated = self.client.patch(
            "/api/settings", headers=self.headers,
            json={"display_name": "Ari", "greeting": "Good to see you", "subtitle": "A new line."},
        )
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["display_name"], "Ari")
        self.assertEqual(self.client.get("/api/settings", headers=self.headers).json()["greeting"], "Good to see you")

    def test_inbox_references_share_original_and_survive_project_deletion(self) -> None:
        idea = self.client.post(
            "/api/inbox", headers=self.headers,
            json={"title": "A winter orchard", "description": "A voice from the trees.", "category": "theme"},
        )
        self.assertEqual(idea.status_code, 201)
        item = idea.json()
        recording = self.client.post(
            f"/api/inbox/{item['id']}/recordings", headers=self.headers,
            files={"audio": ("orchard.wav", b"private inbox audio", "audio/wav")},
        )
        self.assertEqual(recording.status_code, 201)
        transcript = self.client.put(
            f"/api/inbox/recordings/{recording.json()['id']}/transcript",
            headers=self.headers, json={"transcript": "An orchard remembers each winter."},
        )
        self.assertEqual(transcript.status_code, 200)

        first = self.client.post("/api/projects", headers=self.headers, json={"name": "Orchard one"}).json()
        second = self.client.post("/api/projects", headers=self.headers, json={"name": "Orchard two"}).json()
        linked = self.client.post(
            f"/api/inbox/{item['id']}/references", headers=self.headers,
            json={"project_ids": [first["id"], second["id"]]},
        )
        self.assertEqual(linked.status_code, 200)
        self.assertEqual({project["id"] for project in linked.json()["projects"]}, {first["id"], second["id"]})
        self.assertEqual(self.client.get("/api/global-memory", headers=self.headers).status_code, 200)

        deleted = self.client.delete(f"/api/projects/{first['id']}", headers=self.headers)
        self.assertEqual(deleted.status_code, 200)
        remaining = self.client.get("/api/inbox", headers=self.headers).json()
        saved = next(entry for entry in remaining if entry["id"] == item["id"])
        self.assertEqual(saved["description"], "A voice from the trees.")
        self.assertEqual(saved["recordings"][0]["transcript"], "An orchard remembers each winter.")
        self.assertEqual([project["id"] for project in saved["projects"]], [second["id"]])
        self.assertEqual(
            len(self.client.get(f"/api/projects/{second['id']}/memory", headers=self.headers).json()["ideas"]), 1
        )

        archived = self.client.post(f"/api/inbox/{item['id']}/archive", headers=self.headers)
        self.assertIsNotNone(archived.json()["archived_at"])
        self.assertNotIn(item["id"], [entry["id"] for entry in self.client.get("/api/inbox", headers=self.headers).json()])
        self.assertIn(item["id"], [
            entry["id"] for entry in self.client.get("/api/inbox", headers=self.headers, params={"include_archived": True}).json()
        ])
        self.assertEqual(self.client.delete(f"/api/inbox/{item['id']}", headers=self.headers).status_code, 200)

    def test_global_search_returns_matches_from_projects_ideas_documents_and_inbox(self) -> None:
        project = self.client.post(
            "/api/projects", headers=self.headers,
            json={"name": "Silver Orchard", "description": "A winter mystery."},
        ).json()
        self.client.post(
            f"/api/projects/{project['id']}/ideas", headers=self.headers,
            json={"title": "The silver key", "description": "Found beneath an apple tree.", "origin": "user"},
        )
        self.client.post(
            f"/api/projects/{project['id']}/documents", headers=self.headers,
            json={"doc_type": "outline", "title": "The orchard outline", "prompt": "save",
                  "content": "The silver key opens the gate."},
        )
        inbox = self.client.post(
            "/api/inbox", headers=self.headers,
            json={"title": "Silver leaves", "description": "A color note.", "category": "visual inspiration"},
        ).json()

        results = self.client.get("/api/search", headers=self.headers, params={"query": "silver"})
        self.assertEqual(results.status_code, 200)
        payload = results.json()
        self.assertTrue(any(item["name"] == "Silver Orchard" for item in payload["projects"]))
        self.assertTrue(any(item["title"] == "The silver key" for item in payload["ideas"]))
        self.assertTrue(any(item["title"] == "The orchard outline" for item in payload["documents"]))
        self.assertTrue(any(item["id"] == inbox["id"] for item in payload["inbox"]))
        self.assertEqual(
            self.client.get("/api/search", headers=self.headers, params={"query": ""}).json(),
            {"projects": [], "ideas": [], "documents": [], "inbox": []},
        )

    def test_timeline_records_ideas_original_recordings_and_revisions(self) -> None:
        project = self.client.post("/api/projects", headers=self.headers, json={"name": "Timeline story"}).json()
        project_id = project["id"]
        idea = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "A red door", "description": "A threshold.", "origin": "user"},
        ).json()
        self.client.patch(
            f"/api/projects/{project_id}/ideas/{idea['id']}", headers=self.headers,
            json={"description": "A threshold that only opens at dusk."},
        )
        self.client.post(
            f"/api/projects/{project_id}/recordings", headers=self.headers,
            files={"audio": ("door.wav", b"door recording", "audio/wav")},
        )
        document = self.client.post(
            f"/api/projects/{project_id}/documents", headers=self.headers,
            json={"doc_type": "outline", "title": "First outline", "prompt": "save",
                  "content": "The protagonist approaches a red door."},
        ).json()
        self.client.put(
            f"/api/projects/{project_id}/documents/{document['id']}", headers=self.headers,
            json={"doc_type": "outline", "title": "Revised outline", "prompt": "save",
                  "content": "At dusk, the protagonist approaches a red door."},
        )

        timeline = self.client.get(f"/api/projects/{project_id}/timeline", headers=self.headers)
        self.assertEqual(timeline.status_code, 200)
        titles = [event["title"] for event in timeline.json()]
        self.assertTrue(any("Original recording: door.wav" in title for title in titles))
        self.assertTrue(any("A red door" in title and "Updated" in title for title in titles))
        self.assertTrue(any("Created document: First outline" == title for title in titles))
        self.assertTrue(any("Revised document: Revised outline" == title for title in titles))

    def test_screenplay_edits_preserve_versions_and_restore_as_a_new_document(self) -> None:
        project = self.client.post("/api/projects", headers=self.headers, json={"name": "Version story"}).json()
        project_id = project["id"]
        document = self.client.post(
            f"/api/projects/{project_id}/documents", headers=self.headers,
            json={"doc_type": "short film screenplay", "title": "First draft", "prompt": "save",
                  "content": "INT. STATION - NIGHT\nA train arrives."},
        ).json()
        updated = self.client.put(
            f"/api/projects/{project_id}/documents/{document['id']}", headers=self.headers,
            json={"doc_type": document["doc_type"], "title": "Second draft", "prompt": "save",
                  "content": "INT. STATION - NIGHT\nThe train does not stop."},
        )
        self.assertEqual(updated.status_code, 200)

        versions = self.client.get(
            f"/api/projects/{project_id}/documents/{document['id']}/versions", headers=self.headers,
        )
        self.assertEqual(versions.status_code, 200)
        self.assertEqual(len(versions.json()), 1)
        self.assertEqual(versions.json()[0]["content"], "INT. STATION - NIGHT\nA train arrives.")
        restored = self.client.post(
            f"/api/projects/{project_id}/documents/{document['id']}/versions/{versions.json()[0]['id']}/restore",
            headers=self.headers,
        )
        self.assertEqual(restored.status_code, 201)
        self.assertNotEqual(restored.json()["id"], document["id"])
        self.assertEqual(restored.json()["content"], versions.json()[0]["content"])
        self.assertEqual(restored.json()["origin"], "user")

    def test_project_backup_restores_memory_recordings_and_screenplay_versions(self) -> None:
        project = self.client.post(
            "/api/projects", headers=self.headers,
            json={"name": "Backup story", "description": "Complete creative backup.", "genre": "Mystery"},
        ).json()
        project_id = project["id"]
        cover_bytes = b"\x89PNG\r\n\x1a\nbackup cover fixture"
        cover = self.client.post(
            f"/api/projects/{project_id}/cover", headers=self.headers,
            files={"image": ("cover.png", cover_bytes, "image/png")},
        )
        self.assertEqual(cover.status_code, 200)
        recording = self.client.post(
            f"/api/projects/{project_id}/recordings", headers=self.headers,
            files={"audio": ("original.wav", b"backup audio bytes", "audio/wav")},
        ).json()
        idea = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "The hidden room", "description": "A door below the stage.",
                  "category": "location", "origin": "user", "source_recording_id": recording["id"]},
        ).json()
        second_idea = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "The old key", "origin": "user"},
        ).json()
        self.client.post(
            f"/api/projects/{project_id}/connections", headers=self.headers,
            json={"source_id": idea["id"], "target_id": second_idea["id"], "label": "unlocks"},
        )
        document = self.client.post(
            f"/api/projects/{project_id}/documents", headers=self.headers,
            json={"doc_type": "short film screenplay", "title": "Draft", "prompt": "save", "content": "FADE IN."},
        ).json()
        character = self.client.post(
            f"/api/projects/{project_id}/ideas", headers=self.headers,
            json={"title": "Nell", "description": "A careful observer.", "category": "character", "origin": "user"},
        ).json()
        self.client.put(
            f"/api/projects/{project_id}/characters/{character['id']}", headers=self.headers,
            json={"narrative_role": "Lead", "character_arc": "Trusts her instincts."},
        )
        scene = self.client.post(
            f"/api/projects/{project_id}/scenes", headers=self.headers,
            json={"title": "The empty theatre", "description": "Nell finds the note.", "act": "Act II",
                  "screenplay_document_id": document["id"]},
        ).json()
        collection = self.client.post(
            f"/api/projects/{project_id}/visual-collections", headers=self.headers,
            json={"title": "Character and scene references", "view_mode": "canvas"},
        ).json()
        visual_bytes = b"\x89PNG\r\n\x1a\nbackup visual fixture"
        visual = self.client.post(
            f"/api/projects/{project_id}/visual-references/upload", headers=self.headers,
            data={"title": "Theatre palette", "collection_id": collection["id"], "category": "lighting"},
            files={"image": ("palette.png", visual_bytes, "image/png")},
        ).json()
        self.client.put(
            f"/api/projects/{project_id}/visual-references/{visual['id']}/ideas", headers=self.headers,
            json={"idea_ids": [character["id"], scene["id"]], "relation": "reference"},
        )
        self.client.put(
            f"/api/projects/{project_id}/documents/{document['id']}", headers=self.headers,
            json={"doc_type": document["doc_type"], "title": "Draft", "prompt": "save", "content": "FADE IN:\nA room."},
        )
        inbox_item = self.client.post(
            "/api/inbox", headers=self.headers,
            json={"title": "A connected thought", "description": "Keep this link.", "category": "theme"},
        ).json()
        self.client.post(
            f"/api/inbox/{inbox_item['id']}/references", headers=self.headers,
            json={"project_ids": [project_id]},
        )

        exported = self.client.get(f"/api/projects/{project_id}/backup", headers=self.headers)
        self.assertEqual(exported.status_code, 200)
        self.assertEqual(exported.headers["content-type"], "application/zip")
        import io
        import zipfile
        with zipfile.ZipFile(io.BytesIO(exported.content)) as archive:
            self.assertIn("manifest.json", archive.namelist())
            self.assertIn(f"recordings/{recording['id']}.wav", archive.namelist())
            self.assertIn(f"covers/{cover.json()['cover_image']}", archive.namelist())
            self.assertIn(f"visual-references/{visual['id']}.png", archive.namelist())
            self.assertNotIn(".env", archive.namelist())

        self.assertEqual(self.client.delete(f"/api/projects/{project_id}", headers=self.headers).status_code, 200)
        restored = self.client.post(
            "/api/projects/restore",
            headers=self.headers,
            files={"backup": ("backup.zip", exported.content, "application/zip")},
        )
        self.assertEqual(restored.status_code, 201)
        restored_project = restored.json()
        self.assertNotEqual(restored_project["id"], project_id)
        self.assertEqual(restored_project["name"], "Backup story")
        self.assertEqual(restored_project["genre"], "Mystery")
        restored_cover = self.client.get(f"/api/projects/{restored_project['id']}/cover", headers=self.headers)
        self.assertEqual(restored_cover.content, cover_bytes)
        memory = self.client.get(
            f"/api/projects/{restored_project['id']}/memory", headers=self.headers,
        ).json()
        self.assertEqual(
            {item["title"] for item in memory["ideas"]},
            {"The hidden room", "The old key", "A connected thought", "Nell", "The empty theatre"},
        )
        self.assertEqual(memory["connections"][0]["label"], "unlocks")
        self.assertEqual(memory["documents"][0]["content"], "FADE IN:\nA room.")
        restored_recording = memory["recordings"][0]
        audio = self.client.get(f"/api/recordings/{restored_recording['id']}/audio", headers=self.headers)
        self.assertEqual(audio.content, b"backup audio bytes")
        restored_doc = memory["documents"][0]
        versions = self.client.get(
            f"/api/projects/{restored_project['id']}/documents/{restored_doc['id']}/versions",
            headers=self.headers,
        ).json()
        self.assertEqual(versions[0]["content"], "FADE IN.")
        restored_character = self.client.get(
            f"/api/projects/{restored_project['id']}/characters", headers=self.headers,
        ).json()[0]
        self.assertEqual(restored_character["title"], "Nell")
        self.assertEqual(restored_character["character_arc"], "Trusts her instincts.")
        restored_scene = self.client.get(
            f"/api/projects/{restored_project['id']}/scenes", headers=self.headers,
        ).json()[0]
        self.assertEqual(restored_scene["title"], "The empty theatre")
        self.assertEqual(restored_scene["screenplay_document_id"], restored_doc["id"])
        restored_visual = self.client.get(
            f"/api/projects/{restored_project['id']}/visual-references", headers=self.headers,
        ).json()[0]
        self.assertEqual(restored_visual["collection_title"], "Character and scene references")
        self.assertEqual(
            self.client.get(
                f"/api/projects/{restored_project['id']}/visual-references/{restored_visual['id']}/image",
                headers=self.headers,
            ).content,
            visual_bytes,
        )
        self.assertEqual(len(restored_visual["linked_ideas"]), 2)
        linked = self.client.get("/api/inbox", headers=self.headers).json()
        saved = next(item for item in linked if item["id"] == inbox_item["id"])
        self.assertEqual([item["id"] for item in saved["projects"]], [restored_project["id"]])

    def test_additive_project_migration_preserves_existing_rows(self) -> None:
        with main.database() as conn:
            conn.execute("DROP TABLE studio_settings")
            conn.execute("DROP TABLE projects")
            conn.execute(
                """CREATE TABLE projects (
                    id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL, updated_at TEXT NOT NULL
                )"""
            )
            conn.execute(
                "INSERT INTO projects(id,name,description,created_at,updated_at) VALUES(?,?,?,?,?)",
                ("legacy", "Legacy project", "Existing work", "2024-01-01", "2024-01-02"),
            )

        main.initialize_database()

        with main.database() as conn:
            row = conn.execute("SELECT * FROM projects WHERE id='legacy'").fetchone()
            self.assertEqual(row["name"], "Legacy project")
            self.assertEqual(row["description"], "Existing work")
            self.assertEqual(row["genre"], "")
            self.assertEqual(row["status"], "in development")
            self.assertIsNone(row["archived_at"])
            self.assertEqual(conn.execute("SELECT display_name FROM studio_settings WHERE id=1").fetchone()[0], "Andrea")


class EnvironmentLoadingTests(unittest.TestCase):
    def test_nonempty_codespaces_key_is_not_overridden_by_blank_dotenv_value(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".env").write_text("OPENAI_API_KEY=\n")
            with patch.object(main, "ROOT", root), patch.dict(
                os.environ, {"OPENAI_API_KEY": "codespaces-value"}, clear=True
            ):
                main.load_environment()
                self.assertEqual(os.environ.get("OPENAI_API_KEY"), "codespaces-value")

    def test_blank_environment_and_dotenv_key_are_treated_as_unset(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".env").write_text("OPENAI_API_KEY=\n")
            with patch.object(main, "ROOT", root), patch.dict(
                os.environ, {"OPENAI_API_KEY": ""}, clear=True
            ):
                main.load_environment()
                self.assertNotIn("OPENAI_API_KEY", os.environ)

    def test_local_nonempty_key_is_used_when_no_environment_key_exists(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            (root / ".env").write_text("OPENAI_API_KEY=local-test-value\n")
            with patch.object(main, "ROOT", root), patch.dict(os.environ, {}, clear=True):
                main.load_environment()
                self.assertEqual(main.configured_openai_key(), "local-test-value")

    def test_existing_pearl_codespaces_secret_is_supported_as_compatibility_name(self) -> None:
        with patch.dict(os.environ, {"OPENAI_API_KEY": "", "PEARL": "codespaces-test-value"}, clear=True):
            self.assertEqual(main.configured_openai_key(), "codespaces-test-value")


if __name__ == "__main__":
    unittest.main()
