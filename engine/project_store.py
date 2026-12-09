"""Open .aliangproj project store + realistic FFmpeg synthetic demo generator."""
from __future__ import annotations

import json
import math
import os
import shutil
import subprocess
import sys
import time
import uuid
from pathlib import Path

from media_probe import detect_speech_ranges, extract_thumbnails, extract_waveform, find_bin, probe_media
from zoom_planner import plan_zooms


def default_projects_root() -> Path:
    home = Path.home()
    folder = "Videos" if sys.platform == "win32" else "Movies"
    root = home / folder / "ALiangBeta1"
    root.mkdir(parents=True, exist_ok=True)
    return root


def default_settings() -> dict:
    return {
        "screen": {
            "presetId": "default",
            "canvasAspect": "16:9",
            "screenFraming": "fit",
            "screenFramingFollow": True,
            "screenFramingOffset": 0,
            "backdropMode": "gradient",
            "backdropColor": "#0f172a",
            "wallpaperId": "aurora-night",
            "backdropGradient": {
                "start": {"x": 0, "y": 0},
                "end": {"x": 1, "y": 1},
                "stops": [
                    {"at": 0, "color": "#0b1120"},
                    {"at": 0.55, "color": "#1e1b4b"},
                    {"at": 1, "color": "#0f172a"},
                ],
            },
            "backdropBlur": 12,
            "canvasPadding": 0.06,
            "screenRadius": 16,
            "shadowOpacity": 0.45,
            "shadowAngleDeg": 135,
            "shadowOffset": 18,
            "shadowSoftness": 36,
            "blurStrength": 0.25,
            "panBlurStrength": 0.2,
            "zoomBlurStrength": 0.35,
            "crop": {"x": 0, "y": 0, "width": 1, "height": 1},
            "transitionStyle": "dissolve",
            "transitionMs": 250,
            "watermarkEnabled": False,
            "watermarkText": "阿良Beta-1",
            "watermarkStyle": "translucent",
            "watermarkPosition": "bottom-right",
            "watermarkOpacity": 0.65,
            "watermarkScale": 1.0,
        },
        "cursor": {
            "hidden": False,
            "scale": 1.15,
            "angleDeg": 0,
            "velocityRotation": True,
            "springEnabled": True,
            "forceArrow": False,
            "normalizeTypes": True,
            "clickVisible": True,
            "idleHideMs": 3500,
            "blurStrength": 0.2,
            "defaultZoomLevel": 1.32,
        },
        "camera": {
            "enabled": True,
            "mirrored": True,
            "anchor": "bottom-center",
            "center": {"x": 0.5, "y": 0.85},
            "aspect": "square",
            "sizePercent": 25,
            "roundnessPercent": 50,
            "zoomScalePercent": 70,
            "defaultLayout": "side-by-side",
            "hideOnClickOverlap": True,
            "hideDuringPauses": True,
            "pauseThresholdMs": 1500,
            "centerFace": True,
            "beautyEnabled": True,
            "beautySmoothing": 35,
            "beautyBrighten": 12,
            "beautyWarmth": 6,
            "beautySlimming": 10,
            "beautyClarity": 15,
            "avatarEnabled": False,
            "avatarId": None,
            "avatarSize": 1.4,
        },
        "audio": {
            "masterGain": 1.0,
            "micMuted": False,
            "systemMuted": False,
            "voiceEnhance": True,
            "voiceStrength": 55,
            "normalizeLoudness": True,
            "musicEnabled": False,
            "musicSource": "builtin",
            "musicId": "focus-pulse",
            "musicVolume": 0.22,
            "musicDucking": True,
            "musicDuckLevel": 0.35,
            "musicFadeInMs": 800,
            "musicFadeOutMs": 1500,
        },
        "subtitleSettings": {
            "enabled": True,
            "locale": "zh-CN",
            "styleId": "card",
            "position": "bottom",
            "burnLanguage": "zh",
            "fontScale": 1.0,
            "boxOpacity": 0.55,
            "chapterProgressEnabled": True,
            "chapterProgressPosition": "bottom",
        },
        "exportSettings": {
            "format": "mp4",
            "quality": "high",
            "videoCodec": "h264",
            "resolution": 1080,
            "fps": 30,
            "burnSubtitles": True,
            "exportSrt": True,
            "gifWidth": 640,
            "gifFps": 15,
        },
        "teleprompter": {
            "text": "大家好，今天带大家体验开源免费的阿良Beta-1。\n它支持桌面与窗口无光标录制，内置隐身提词器。\n录完还能自由切换摄像头位置和比例，并直接推入 Koda 剪辑工作台出片。",
            "fontSize": 30,
            "opacity": 0.88,
            "scrollSpeed": 38,
            "mirrorHorizontal": False,
            "voiceFollow": False,
            "playing": False,
        },
    }


def list_projects(root: Path) -> list[dict]:
    items: list[dict] = []
    for p in sorted(root.glob("*.aliangproj"), key=lambda x: x.stat().st_mtime, reverse=True):
        meta = p / "project.json"
        if not meta.exists():
            continue
        try:
            d = json.loads(meta.read_text(encoding="utf-8"))
            items.append({
                "id": d["id"],
                "name": d["name"],
                "path": str(p),
                "updatedAt": d.get("updatedAt", ""),
                "clipCount": len(d.get("clips", [])),
            })
        except Exception:
            continue
    return items


def load_project(proj_dir: Path) -> dict:
    meta = proj_dir / "project.json"
    if not meta.exists():
        raise FileNotFoundError(f"工程不存在：{proj_dir}")
    project = json.loads(meta.read_text(encoding="utf-8"))
    # Vision writes a sidecar after capture import. Read it without racing editor saves.
    for clip in project.get("clips", []):
        face_file = proj_dir / "media" / clip["id"] / "face_track.json"
        if face_file.exists():
            try:
                clip["faceTrack"] = json.loads(face_file.read_text(encoding="utf-8"))
                clip["faceTrackStatus"] = "ready"
            except (OSError, ValueError):
                pass
    return project


def save_project(proj_dir: Path, project: dict) -> dict:
    proj_dir.mkdir(parents=True, exist_ok=True)
    project["updatedAt"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    project["saved"] = True
    (proj_dir / "project.json").write_text(
        json.dumps(project, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return project


def build_clip_from_files(
    proj_dir: Path,
    clip_id: str,
    label: str,
    screen_file: str | None,
    camera_file: str | None,
    mic_file: str | None,
    sys_file: str | None,
    events_file: str | None,
    face_file: str | None,
    output_start_ms: int = 0,
) -> dict:
    media_dir = proj_dir / "media" / clip_id
    media_dir.mkdir(parents=True, exist_ok=True)

    def _copy(src: str | None, dst_name: str) -> str | None:
        if not src or not os.path.exists(src):
            return None
        dst = media_dir / dst_name
        if os.path.abspath(src) != str(dst):
            shutil.copy2(src, dst)
        return f"media/{clip_id}/{dst_name}"

    scr_rel = _copy(screen_file, "screen.mp4")
    cam_rel = _copy(camera_file, "camera.mp4")
    mic_rel = _copy(mic_file, "mic.m4a" if str(mic_file).endswith(".m4a") else "mic.wav")
    sys_rel = _copy(sys_file, "sys.m4a")

    probe_target = str(proj_dir / scr_rel) if scr_rel else (str(proj_dir / cam_rel) if cam_rel else "")
    duration_target = probe_target or (str(proj_dir / mic_rel) if mic_rel else (str(proj_dir / sys_rel) if sys_rel else ""))
    info = probe_media(duration_target) if duration_target else {"durationMs": 0, "width": 1920, "height": 1080}
    cam_info = probe_media(str(proj_dir / cam_rel)) if cam_rel else {"width": 1280, "height": 720, "durationMs": info["durationMs"]}
    dur_ms = max(info["durationMs"], cam_info.get("durationMs", 0), 1000)

    aud_source = (
        str(proj_dir / mic_rel)
        if mic_rel
        else (str(proj_dir / sys_rel) if sys_rel else (probe_target if info.get("hasAudio") else ""))
    )
    waveform = extract_waveform(aud_source, bars=160) if aud_source else []
    speech_ranges = detect_speech_ranges(aud_source, dur_ms) if aud_source else [[0, dur_ms]]

    thumbs_dir = media_dir / "thumbs"
    thumbs = extract_thumbnails(probe_target, str(thumbs_dir), count=10) if probe_target else []
    thumb_urls = [f"media/{clip_id}/thumbs/{t}" for t in thumbs]

    events = []
    if events_file and os.path.exists(events_file):
        try:
            events = json.loads(Path(events_file).read_text(encoding="utf-8"))
        except Exception:
            events = []

    face_track = []
    if face_file and os.path.exists(face_file):
        try:
            face_track = json.loads(Path(face_file).read_text(encoding="utf-8"))
        except Exception:
            face_track = []

    return {
        "id": clip_id,
        "label": label,
        "screenUrl": scr_rel or "",
        "cameraUrl": cam_rel or "",
        "micAudioUrl": mic_rel or "",
        "sysAudioUrl": sys_rel or "",
        "sourceStartMs": 0,
        "sourceEndMs": dur_ms,
        "outputStartMs": output_start_ms,
        "speed": 1.0,
        "width": info["width"],
        "height": info["height"],
        "cameraWidth": cam_info["width"],
        "cameraHeight": cam_info["height"],
        "waveform": waveform,
        "thumbnails": thumb_urls,
        "events": events,
        "faceTrack": face_track,
        "speechRangesMs": speech_ranges,
    }


def create_demo_project(root: Path) -> dict:
    """Create a rich synthetic project with real video/camera/audio/events/subtitles for instant testing."""
    ffmpeg = find_bin("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("找不到 ffmpeg，无法生成示例素材")

    proj_id = "demo_aliang_beta1"
    proj_dir = root / f"{proj_id}.aliangproj"
    if (proj_dir / "project.json").exists():
        return load_project(proj_dir)

    raw_dir = proj_dir / "_raw"
    raw_dir.mkdir(parents=True, exist_ok=True)
    scr_mp4 = str(raw_dir / "screen.mp4")
    cam_mp4 = str(raw_dir / "camera.mp4")
    mic_wav = str(raw_dir / "mic.wav")

    # 12s crisp synthetic desktop app recording (with grid + animated cards)
    subprocess.run([
        ffmpeg, "-y",
        "-f", "lavfi", "-i", "color=c=#0f172a:s=1280x800:r=30:d=12",
        "-vf",
        "drawbox=x=40:y=40:w=240:h=720:color=#1e293b@0.95:t=fill,"
        "drawbox=x=310:y=40:w=930:h=90:color=#1e293b@0.95:t=fill,"
        "drawbox=x=310:y=160:w=450:h=280:color=#334155@0.9:t=fill,"
        "drawbox=x=790:y=160:w=450:h=280:color=#1d4ed8@0.35:t=fill,"
        "drawbox=x=310:y=470:w=930:h=290:color=#1e293b@0.9:t=fill",
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        scr_mp4,
    ], check=True, capture_output=True)

    # 12s synthetic speaker camera feed (moving warm portrait oval simulation)
    subprocess.run([
        ffmpeg, "-y",
        "-f", "lavfi", "-i", "color=c=#1e293b:s=720x720:r=30:d=12",
        "-vf",
        "drawbox=x=180:y=120:w=360:h=460:color=#38bdf8@0.25:t=fill,"
        "drawbox=x=240:y=160:w=240:h=240:color=#fbbf24@0.45:t=fill,"
        "drawbox=x=160:y=430:w=400:h=260:color=#0ea5e9@0.45:t=fill",
        "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p",
        cam_mp4,
    ], check=True, capture_output=True)

    # 12s audio with clear speech bursts & a 2.2s pause in the middle (5.0s - 7.2s) for testing 不说话时隐藏 & 去除停顿!
    subprocess.run([
        ffmpeg, "-y",
        "-f", "lavfi", "-i",
        "aevalsrc='if(between(t,0.3,4.8)+between(t,7.2,11.5), 0.25*sin(2*PI*220*t)*sin(2*PI*3*t), 0)':s=48000:d=12",
        "-c:a", "pcm_s16le", mic_wav,
    ], check=True, capture_output=True)

    # Smooth pointer trajectory + 3 realistic clicks (one at bottom-right to test 避开点击位置!)
    events: list[dict] = []
    for ms in range(0, 12000, 33):
        t = ms / 1000.0
        u = 0.5 + 0.28 * math.sin(t * 0.9)
        v = 0.45 + 0.25 * math.cos(t * 0.7)
        if 2200 <= ms <= 3800:
            u, v = 0.76, 0.36
        elif 7400 <= ms <= 9500:
            u, v = 0.50, 0.84
        events.append({"tMs": ms, "type": "move", "u": round(u, 4), "v": round(v, 4)})
    events.append({"tMs": 2600, "type": "click", "u": 0.76, "v": 0.36, "button": "left"})
    events.append({"tMs": 8200, "type": "click", "u": 0.50, "v": 0.84, "button": "left"})
    events.sort(key=lambda x: x["tMs"])
    ev_json = str(raw_dir / "events.json")
    Path(ev_json).write_text(json.dumps(events), encoding="utf-8")

    # Smooth face-track samples showing slight head sway for 人脸居中
    face_samples = [
        {"tMs": ms, "cx": round(0.5 + 0.08 * math.sin(ms / 1500.0), 4), "cy": 0.42, "width": 0.34, "height": 0.34, "confidence": 0.98}
        for ms in range(0, 12000, 200)
    ]
    face_json = str(raw_dir / "face_track.json")
    Path(face_json).write_text(json.dumps(face_samples), encoding="utf-8")

    clip = build_clip_from_files(
        proj_dir, "clip_demo_1", "录制 1 · 示例演示",
        scr_mp4, cam_mp4, mic_wav, None, ev_json, face_json, 0,
    )
    shutil.rmtree(raw_dir, ignore_errors=True)

    defaults = default_settings()
    project = {
        "schemaVersion": 1,
        "id": proj_id,
        "name": "示例工程 · 阿良Beta-1 演示",
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
        "saved": True,
        "clips": [clip],
        "zooms": plan_zooms(events, 12000, defaults["cursor"]["defaultZoomLevel"]),
        "layouts": [
            {"id": "lay_1", "startMs": 4800, "endMs": 7200, "type": "screen", "transitionSec": 0.5, "reason": "停顿期间展示纯画面"},
        ],
        "overlays": [
            {
                "id": "ov_1",
                "kind": "text",
                "layer": "float",
                "startMs": 400,
                "endMs": 3200,
                "text": "阿良Beta-1 · 开源跨平台录屏台",
                "template": "title",
                "frame": {"x": 0.5, "y": 0.12, "fontSize": 0.048},
                "opacity": 1,
                "enterStyle": "pop",
                "exitStyle": "fade",
            }
        ],
        "redactions": [],
        "subtitles": [
            {"id": "cue_1", "startMs": 300, "endMs": 2600, "text": "欢迎使用阿良Beta-1 开源录屏工作台", "textEn": "Welcome to ALiangBeta-1 open-source studio"},
            {"id": "cue_2", "startMs": 2600, "endMs": 4900, "text": "支持摄像头九宫格定位与并排分屏", "textEn": "Supports 3x3 camera positioning and side-by-side layout"},
            {"id": "cue_3", "startMs": 7200, "endMs": 11500, "text": "可无水印导出并与 Koda 剪辑台联动", "textEn": "Export watermark-free or sync directly with Koda"},
        ],
        "chapters": [
            {"id": "ch_1", "startMs": 0, "title": "1. 开场概览"},
            {"id": "ch_2", "startMs": 4800, "title": "2. 画面与缩放"},
            {"id": "ch_3", "startMs": 7200, "title": "3. 联动导出"},
        ],
        **defaults,
    }
    return save_project(proj_dir, project)
