"""Cross-platform FFmpeg/FFprobe discovery, media inspection, waveform, thumbnails & silence detection."""
from __future__ import annotations

import json
import os
import re
import shutil
import struct
import subprocess
import sys
from pathlib import Path


def _extra_bin_dirs() -> list[str]:
    home = Path.home()
    env_bin = os.environ.get("ALIANG_BIN_DIR", "").strip()
    dirs = [
        *( [env_bin] if env_bin else [] ),
        str(home / ".local" / "bin"),
        str(home / ".local" / "share" / "aliang-asr" / "bin"),
    ]
    if sys.platform == "win32":
        local_app = os.environ.get("LOCALAPPDATA", str(home / "AppData" / "Local"))
        dirs += [
            r"C:\ffmpeg\bin",
            str(home / "scoop" / "shims"),
            str(home / ".local" / "share" / "aliang-asr" / "Scripts"),
            os.path.join(local_app, "Microsoft", "WinGet", "Links"),
        ]
    else:
        dirs += ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"]
    return dirs


def build_env_path() -> str:
    cur = os.environ.get("PATH", "")
    parts = [d for d in _extra_bin_dirs() + cur.split(os.pathsep) if d]
    seen: list[str] = []
    for p in parts:
        if p not in seen:
            seen.append(p)
    return os.pathsep.join(seen)


def find_bin(cmd: str) -> str:
    env_path = build_env_path()
    found = shutil.which(cmd, path=env_path)
    if found:
        return found
    if sys.platform == "win32" and not cmd.lower().endswith(".exe"):
        found = shutil.which(cmd + ".exe", path=env_path)
        if found:
            return found
    return ""


def find_whisper_python() -> str:
    env_py = os.environ.get("ALIANG_WHISPER_PYTHON", "").strip()
    if env_py and os.path.exists(env_py):
        return env_py
    home = Path.home()
    candidates = [
        home / ".local" / "share" / "aliang-asr" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python"),
    ]
    for c in candidates:
        if c.exists():
            return str(c)
    return sys.executable


def probe_media(media_path: str) -> dict:
    ffprobe = find_bin("ffprobe")
    if not ffprobe or not os.path.exists(media_path):
        return {"durationMs": 0, "width": 1920, "height": 1080, "fps": 30, "hasAudio": False}
    proc = subprocess.run(
        [ffprobe, "-v", "error", "-print_format", "json", "-show_format", "-show_streams", media_path],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="ignore",
    )
    if proc.returncode != 0:
        return {"durationMs": 0, "width": 1920, "height": 1080, "fps": 30, "hasAudio": False}
    data = json.loads(proc.stdout or "{}")
    streams = data.get("streams", [])
    v = next((s for s in streams if s.get("codec_type") == "video"), {})
    a = next((s for s in streams if s.get("codec_type") == "audio"), None)
    dur_s = float(data.get("format", {}).get("duration") or v.get("duration") or (a or {}).get("duration") or 0)
    fps = 30.0
    r_fps = v.get("r_frame_rate") or v.get("avg_frame_rate") or "30/1"
    if "/" in str(r_fps):
        num, den = str(r_fps).split("/", 1)
        try:
            fps = round(float(num) / max(1.0, float(den)), 2)
        except Exception:
            fps = 30.0
    return {
        "durationMs": int(round(dur_s * 1000)),
        "width": int(v.get("width") or 1920),
        "height": int(v.get("height") or 1080),
        "fps": fps,
        "hasAudio": a is not None,
    }


def extract_waveform(audio_path: str, bars: int = 160) -> list[float]:
    ffmpeg = find_bin("ffmpeg")
    if not ffmpeg or not audio_path or not os.path.exists(audio_path):
        return []
    proc = subprocess.run(
        [ffmpeg, "-v", "error", "-i", audio_path, "-vn", "-ac", "1", "-ar", "4000", "-f", "s16le", "-"],
        capture_output=True,
    )
    raw = proc.stdout
    if not raw or len(raw) < 4:
        return []
    count = len(raw) // 2
    samples = struct.unpack(f"<{count}h", raw[: count * 2])
    chunk = max(1, count // bars)
    peaks: list[float] = []
    max_peak = 1.0
    for i in range(0, count, chunk):
        seg = samples[i : i + chunk]
        if not seg:
            continue
        p = max(abs(x) for x in seg) / 32768.0
        peaks.append(p)
        if p > max_peak:
            max_peak = p
        if len(peaks) >= bars:
            break
    norm = max(0.08, max_peak)
    return [round(min(1.0, p / norm), 3) for p in peaks]


def extract_thumbnails(video_path: str, out_dir: str, count: int = 10) -> list[str]:
    ffmpeg = find_bin("ffmpeg")
    if not ffmpeg or not video_path or not os.path.exists(video_path):
        return []
    info = probe_media(video_path)
    dur_s = max(0.5, info["durationMs"] / 1000.0)
    out = Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    fps_expr = max(0.1, count / dur_s)
    pattern = str(out / "thumb_%03d.jpg")
    subprocess.run(
        [
            ffmpeg, "-v", "error", "-y", "-i", video_path,
            "-vf", f"fps={fps_expr:.4f},scale=160:-2",
            "-frames:v", str(count), "-q:v", "6", pattern,
        ],
        capture_output=True,
    )
    return sorted(p.name for p in out.glob("thumb_*.jpg"))


def detect_speech_ranges(audio_path: str, duration_ms: int, threshold_db: float = -34.0, min_silence_sec: float = 1.4) -> list[list[int]]:
    """Use FFmpeg silencedetect to find active speech intervals [startMs, endMs]."""
    ffmpeg = find_bin("ffmpeg")
    if not ffmpeg or not audio_path or not os.path.exists(audio_path) or duration_ms <= 0:
        return [[0, duration_ms]] if duration_ms > 0 else []

    proc = subprocess.run(
        [
            ffmpeg, "-i", audio_path, "-vn",
            "-af", f"silencedetect=noise={threshold_db}dB:d={min_silence_sec}",
            "-f", "null", "-",
        ],
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="ignore",
    )
    silences: list[list[int]] = []
    cur_start: int | None = None
    for line in proc.stderr.splitlines():
        m_start = re.search(r"silence_start:\s*([0-9.]+)", line)
        if m_start:
            cur_start = int(float(m_start.group(1)) * 1000)
            continue
        m_end = re.search(r"silence_end:\s*([0-9.]+)", line)
        if m_end:
            end_ms = int(float(m_end.group(1)) * 1000)
            s_ms = cur_start if cur_start is not None else 0
            silences.append([max(0, s_ms), min(duration_ms, end_ms)])
            cur_start = None
    if cur_start is not None:
        silences.append([max(0, cur_start), duration_ms])

    if not silences:
        return [[0, duration_ms]]

    speech: list[list[int]] = []
    cursor = 0
    for s_ms, e_ms in silences:
        if s_ms - cursor > 120:
            speech.append([cursor, s_ms])
        cursor = max(cursor, e_ms)
    if duration_ms - cursor > 120:
        speech.append([cursor, duration_ms])
    return speech
