"""Local Python HTTP server powering ALiangBeta-1 studio UI, media range streaming, AI & export."""
from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.parse
import uuid
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any

# Ensure sibling imports work regardless of cwd
ENGINE_DIR = Path(__file__).resolve().parent
if str(ENGINE_DIR) not in sys.path:
    sys.path.insert(0, str(ENGINE_DIR))

from cut_analyzer import analyze_oral_retakes, analyze_pauses_and_idle, apply_cuts_to_clips
from exporter import FramePipeExportSession, headless_fast_export
from koda_bridge import discover_koda, push_to_koda
from media_probe import find_bin, probe_media
from project_store import (
    build_clip_from_files,
    create_demo_project,
    default_projects_root,
    default_settings,
    list_projects,
    load_project,
    save_project,
)
from subtitle_engine import align_script_with_words, cues_to_srt, diagnose_subtitles, transcribe_audio
from zoom_planner import plan_zooms

PROJECTS_ROOT = default_projects_root()
EXPORT_SESSIONS: dict[str, FramePipeExportSession] = {}
EXPORT_JOBS: dict[str, dict[str, Any]] = {}


def project_dir_for(proj_id: str) -> Path:
    safe = re.sub(r"[^A-Za-z0-9_\-\u4e00-\u9fff]", "_", proj_id)
    return PROJECTS_ROOT / f"{safe}.aliangproj"


def resolve_project_media(proj_dir: Path, rel_or_abs: str | None) -> str | None:
    if not rel_or_abs:
        return None
    if os.path.isabs(rel_or_abs) and os.path.exists(rel_or_abs):
        return rel_or_abs
    cand = (proj_dir / rel_or_abs.lstrip("/")).resolve()
    if str(cand).startswith(str(proj_dir.resolve())) and cand.exists():
        return str(cand)
    return None


class StudioHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        return

    def _send_cors_headers(self) -> None:
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type, Range")

    def _send_json(self, code: int, obj: Any) -> None:
        raw = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self._send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict:
        n = int(self.headers.get("Content-Length", "0") or "0")
        if n <= 0:
            return {}
        return json.loads(self.rfile.read(n).decode("utf-8"))

    def do_OPTIONS(self) -> None:
        self.send_response(HTTPStatus.NO_CONTENT)
        self._send_cors_headers()
        self.end_headers()

    def do_GET(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            if path == "/api/health":
                return self._send_json(200, {
                    "ok": True,
                    "ffmpeg": bool(find_bin("ffmpeg")),
                    "projectsRoot": str(PROJECTS_ROOT),
                })

            if path == "/api/projects":
                return self._send_json(200, {"ok": True, "projects": list_projects(PROJECTS_ROOT)})

            if path.startswith("/api/projects/"):
                pid = urllib.parse.unquote(path[len("/api/projects/"):]).strip("/")
                pdir = project_dir_for(pid)
                return self._send_json(200, {"ok": True, "project": load_project(pdir)})

            if path.startswith("/api/media/"):
                rest = urllib.parse.unquote(path[len("/api/media/"):])
                parts = rest.split("/", 1)
                if len(parts) < 2:
                    return self._send_json(404, {"ok": False, "error": "Invalid media path"})
                pid, rel = parts[0], parts[1]
                pdir = project_dir_for(pid)
                fpath = resolve_project_media(pdir, rel)
                if not fpath or not os.path.isfile(fpath):
                    return self._send_json(404, {"ok": False, "error": "Media not found"})
                return self._serve_file_range(fpath)

            if path == "/api/koda/discover":
                qs = urllib.parse.parse_qs(parsed.query)
                wb = qs.get("workbenchUrl", ["http://localhost:5198"])[0]
                root_hint = qs.get("worksRoot", [None])[0]
                return self._send_json(200, discover_koda(root_hint, wb))

            if path.startswith("/api/export/status/"):
                jid = path[len("/api/export/status/"):]
                return self._send_json(200, EXPORT_JOBS.get(jid, {"ok": False, "error": "未知导出任务"}))

            self._send_json(404, {"ok": False, "error": f"Unknown route: {path}"})
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})

    def do_POST(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path
        try:
            if path == "/api/export/frame":
                qs = urllib.parse.parse_qs(parsed.query)
                sid = qs.get("sessionId", [""])[0]
                sess = EXPORT_SESSIONS.get(sid)
                if not sess:
                    return self._send_json(404, {"ok": False, "error": "导出会话不存在"})
                n = int(self.headers.get("Content-Length", "0") or "0")
                raw = self.rfile.read(n)
                sess.write_frame(raw)
                return self._send_json(200, {"ok": True})

            body = self._read_json()

            if path == "/api/projects/demo":
                proj = create_demo_project(PROJECTS_ROOT)
                return self._send_json(200, {"ok": True, "project": proj})

            if path == "/api/projects/create-from-capture":
                pid = body.get("projectId") or f"rec_{time.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:6]}"
                pdir = project_dir_for(pid)
                existing = load_project(pdir) if (pdir / "project.json").exists() else None
                clip_id = f"clip_{uuid.uuid4().hex[:8]}"
                existing_clips = existing.get("clips", []) if existing else []
                out_start = 0
                for c in existing_clips:
                    spd = max(0.25, float(c.get("speed", 1.0)))
                    out_start = max(out_start, int(c.get("outputStartMs", 0)) + int((c["sourceEndMs"] - c["sourceStartMs"]) / spd))

                clip = build_clip_from_files(
                    pdir, clip_id, f"录制 {len(existing_clips) + 1}",
                    body.get("screenPath"),
                    body.get("cameraPath"),
                    body.get("micPath"),
                    body.get("sysAudioPath"),
                    body.get("eventsPath"),
                    body.get("faceTrackPath"),
                    output_start_ms=out_start,
                )

                if existing:
                    existing["clips"].append(clip)
                    new_zooms = plan_zooms(clip.get("events", []), clip["sourceEndMs"], existing["cursor"]["defaultZoomLevel"])
                    for z in new_zooms:
                        z["startMs"] += out_start
                        z["endMs"] += out_start
                    existing["zooms"].extend(new_zooms)
                    proj = save_project(pdir, existing)
                else:
                    defaults = default_settings()
                    if body.get("teleprompterText"):
                        defaults["teleprompter"]["text"] = body["teleprompterText"]
                    zooms = plan_zooms(clip.get("events", []), clip["sourceEndMs"], defaults["cursor"]["defaultZoomLevel"])
                    proj = save_project(pdir, {
                        "schemaVersion": 1,
                        "id": pid,
                        "name": body.get("name") or f"录制 {time.strftime('%Y-%m-%d %H.%M.%S')}",
                        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                        "saved": True,
                        "clips": [clip],
                        "zooms": zooms,
                        "layouts": [],
                        "overlays": [],
                        "redactions": [],
                        "subtitles": [],
                        "chapters": [],
                        **defaults,
                    })
                if clip.get("cameraUrl") and sys.platform == "darwin":
                    camera_file = pdir / clip["cameraUrl"]
                    face_file = camera_file.parent / "face_track.json"
                    helper = ENGINE_DIR.parent / "native" / "macos" / "bin" / "aliang-mac-capture"
                    def analyze_faces():
                        temp_file = face_file.with_suffix(".tmp")
                        try:
                            subprocess.run([str(helper), "face-track", "--video", str(camera_file), "--out", str(temp_file), "--fps", "6"],
                                           check=True, capture_output=True, timeout=3600)
                            temp_file.replace(face_file)
                        except (OSError, subprocess.SubprocessError):
                            temp_file.unlink(missing_ok=True)
                    threading.Thread(target=analyze_faces, daemon=True, name=f"face-track-{clip_id}").start()
                    clip["faceTrackStatus"] = "pending"
                return self._send_json(200, {"ok": True, "project": proj})

            if path == "/api/projects/import-video":
                src_path = body.get("videoPath", "")
                if not src_path or not os.path.exists(src_path):
                    return self._send_json(400, {"ok": False, "error": "视频文件不存在"})
                pid = f"imp_{time.strftime('%Y%m%d_%H%M%S')}_{uuid.uuid4().hex[:4]}"
                pdir = project_dir_for(pid)
                clip = build_clip_from_files(pdir, f"clip_{uuid.uuid4().hex[:8]}", Path(src_path).stem, src_path, None, None, None, None, None, 0)
                defaults = default_settings()
                defaults["screen"]["backdropMode"] = "none"
                defaults["screen"]["canvasPadding"] = 0
                defaults["screen"]["screenRadius"] = 0
                defaults["camera"]["enabled"] = False
                defaults["camera"]["defaultLayout"] = "screen"
                defaults["cursor"]["hidden"] = True
                proj = save_project(pdir, {
                    "schemaVersion": 1,
                    "id": pid,
                    "name": Path(src_path).stem,
                    "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    "saved": True,
                    "clips": [clip],
                    "zooms": [],
                    "layouts": [],
                    "overlays": [],
                    "redactions": [],
                    "subtitles": [],
                    "chapters": [],
                    **defaults,
                })
                return self._send_json(200, {"ok": True, "project": proj})

            if path == "/api/projects/save":
                proj = body.get("project")
                if not proj or not proj.get("id"):
                    return self._send_json(400, {"ok": False, "error": "缺少 project.id"})
                pdir = project_dir_for(proj["id"])
                saved = save_project(pdir, proj)
                return self._send_json(200, {"ok": True, "project": saved})

            if path == "/api/analyze/pauses":
                proj = body["project"]
                pdir = project_dir_for(proj["id"])
                clips = proj.get("clips", [])
                if not clips:
                    return self._send_json(200, {"ok": True, "cuts": [], "totalSavedMs": 0})
                c0 = clips[0]
                aud = resolve_project_media(pdir, c0.get("micAudioUrl") or c0.get("sysAudioUrl") or c0.get("screenUrl"))
                dur = sum(int((c["sourceEndMs"] - c["sourceStartMs"]) / max(0.25, c.get("speed", 1.0))) for c in clips)
                events = [ev for c in clips for ev in (c.get("events") or [])]
                res = analyze_pauses_and_idle(
                    dur, aud, events,
                    threshold_ms=int(body.get("thresholdMs", 1400)),
                    keep_pad_ms=int(body.get("keepPadMs", 360)),
                )
                return self._send_json(200, {"ok": True, **res})

            if path == "/api/analyze/apply-cuts":
                proj = body["project"]
                cuts = body.get("cuts", [])
                proj["clips"] = apply_cuts_to_clips(proj.get("clips", []), cuts)
                pdir = project_dir_for(proj["id"])
                saved = save_project(pdir, proj)
                return self._send_json(200, {"ok": True, "project": saved})

            if path == "/api/analyze/replan-zooms":
                proj = body["project"]
                clips = proj.get("clips", [])
                new_zooms = []
                for c in clips:
                    dur = c["sourceEndMs"] - c["sourceStartMs"]
                    zs = plan_zooms(c.get("events", []), dur, proj["cursor"]["defaultZoomLevel"])
                    for z in zs:
                        z["startMs"] += c.get("outputStartMs", 0)
                        z["endMs"] += c.get("outputStartMs", 0)
                    new_zooms.extend(zs)
                proj["zooms"] = new_zooms
                saved = save_project(project_dir_for(proj["id"]), proj)
                return self._send_json(200, {"ok": True, "project": saved})

            if path == "/api/subtitles/generate":
                proj = body["project"]
                pdir = project_dir_for(proj["id"])
                clips = proj.get("clips", [])
                if not clips:
                    return self._send_json(400, {"ok": False, "error": "工程无片段"})
                c0 = clips[0]
                aud = resolve_project_media(pdir, c0.get("micAudioUrl") or c0.get("sysAudioUrl") or c0.get("screenUrl"))
                if not aud:
                    return self._send_json(400, {"ok": False, "error": "找不到音频轨"})
                dur = c0["sourceEndMs"] - c0["sourceStartMs"]
                locale = proj.get("subtitleSettings", {}).get("locale", "zh-CN")
                asr = transcribe_audio(aud, locale=locale)
                if not asr.get("ok"):
                    return self._send_json(500, {"ok": False, "error": asr.get("error", "识别失败")})

                use_script = bool(body.get("alignTeleprompter", True))
                script_txt = proj.get("teleprompter", {}).get("text", "").strip()
                if use_script and script_txt:
                    cues = align_script_with_words(script_txt, asr.get("words", []), dur)
                else:
                    cues = [
                        {"id": f"cue_{i+1}", "startMs": s["startMs"], "endMs": s["endMs"], "text": s["text"]}
                        for i, s in enumerate(asr.get("segments", [])) if s.get("text")
                    ]
                retake_cuts = analyze_oral_retakes(asr.get("segments", []), c0.get("events", []))
                diags = diagnose_subtitles(cues)
                return self._send_json(200, {
                    "ok": True,
                    "cues": cues,
                    "diagnostics": diags,
                    "retakeProposals": retake_cuts,
                })

            if path == "/api/subtitles/export-srt":
                proj = body["project"]
                out_path = body.get("outPath")
                pdir = project_dir_for(proj["id"])
                if not out_path:
                    out_path = str(pdir / f"{proj['name']}.srt")
                lang = proj.get("subtitleSettings", {}).get("burnLanguage", "zh")
                Path(out_path).write_text(cues_to_srt(proj.get("subtitles", []), lang), encoding="utf-8")
                return self._send_json(200, {"ok": True, "path": out_path})

            if path == "/api/export/begin":
                proj = body["project"]
                pdir = project_dir_for(proj["id"])
                ext = proj.get("exportSettings", {}).get("format", "mp4")
                out_path = body.get("outPath") or str(pdir / "exports" / f"{proj['name']}_{time.strftime('%H%M%S')}.{ext}")
                sid = uuid.uuid4().hex
                sess = FramePipeExportSession(proj, out_path, lambda r: resolve_project_media(pdir, r))
                EXPORT_SESSIONS[sid] = sess
                return self._send_json(200, {
                    "ok": True,
                    "sessionId": sid,
                    "width": sess.width,
                    "height": sess.height,
                    "fps": sess.fps,
                    "totalMs": sess.total_ms,
                    "outPath": out_path,
                })

            if path == "/api/export/finish":
                sid = body.get("sessionId", "")
                sess = EXPORT_SESSIONS.pop(sid, None)
                if not sess:
                    return self._send_json(404, {"ok": False, "error": "导出会话不存在"})
                res = sess.finish()
                return self._send_json(200, res)

            if path == "/api/export/headless":
                proj = body["project"]
                pdir = project_dir_for(proj["id"])
                out_path = body.get("outPath") or str(pdir / "exports" / f"{proj['name']}_{time.strftime('%H%M%S')}.mp4")
                res = headless_fast_export(proj, out_path, lambda r: resolve_project_media(pdir, r))
                return self._send_json(200, res)

            if path == "/api/koda/push":
                proj = body["project"]
                pdir = project_dir_for(proj["id"])
                res = push_to_koda(
                    body.get("workbenchUrl", "http://localhost:5198"),
                    body.get("worksRoot"),
                    body.get("episodeDir"),
                    proj,
                    body.get("exportedVideoPath"),
                    body.get("srtPath"),
                )
                return self._send_json(200, res)

            self._send_json(404, {"ok": False, "error": f"Unknown route: {path}"})
        except Exception as exc:
            self._send_json(500, {"ok": False, "error": str(exc)})

    def do_DELETE(self) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/projects/"):
            pid = urllib.parse.unquote(parsed.path[len("/api/projects/"):]).strip("/")
            pdir = project_dir_for(pid)
            if pdir.exists():
                shutil.rmtree(pdir, ignore_errors=True)
            return self._send_json(200, {"ok": True})
        self._send_json(404, {"ok": False, "error": "Unknown delete route"})

    def _serve_file_range(self, fpath: str) -> None:
        size = os.path.getsize(fpath)
        mime, _ = mimetypes.guess_type(fpath)
        if not mime:
            mime = "application/octet-stream"
        range_hdr = self.headers.get("Range")
        if range_hdr:
            m = re.match(r"bytes=(\d+)-(\d*)", range_hdr)
            start = int(m.group(1)) if m else 0
            end = int(m.group(2)) if (m and m.group(2)) else size - 1
            end = min(end, size - 1)
            length = max(0, end - start + 1)
            self.send_response(HTTPStatus.PARTIAL_CONTENT)
            self._send_cors_headers()
            self.send_header("Content-Type", mime)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.send_header("Content-Length", str(length))
            self.end_headers()
            with open(fpath, "rb") as fh:
                fh.seek(start)
                remaining = length
                while remaining > 0:
                    chunk = fh.read(min(262144, remaining))
                    if not chunk:
                        break
                    try:
                        self.wfile.write(chunk)
                    except BrokenPipeError:
                        break
                    remaining -= len(chunk)
        else:
            self.send_response(HTTPStatus.OK)
            self._send_cors_headers()
            self.send_header("Content-Type", mime)
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(size))
            self.end_headers()
            with open(fpath, "rb") as fh:
                while True:
                    chunk = fh.read(262144)
                    if not chunk:
                        break
                    try:
                        self.wfile.write(chunk)
                    except BrokenPipeError:
                        break


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=os.environ.get("ALIANG_ENGINE_PORT", "5211"))
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error("--port / ALIANG_ENGINE_PORT must be between 1 and 65535")
    srv = ThreadingHTTPServer(("127.0.0.1", args.port), StudioHandler)
    print(json.dumps({"ok": True, "port": srv.server_address[1]}), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
