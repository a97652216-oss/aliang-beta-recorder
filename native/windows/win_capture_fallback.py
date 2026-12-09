"""Windows cross-platform capture helper (zero-compilation Win32 ctypes + FFmpeg).

Supports:
  - permissions
  - sources (monitors + visible windows with DPI-aware rects)
  - devices (DirectShow video/audio devices via ffmpeg)
  - record (cursor-free gdigrab screen/window + optional dshow camera/mic + global mouse/click/key events.json)
"""
from __future__ import annotations

import argparse
import ctypes
import ctypes.wintypes as wt
import json
import os
import re
import signal
import subprocess
import sys
import threading
import time
from pathlib import Path


def print_json(obj: dict) -> None:
    print(json.dumps(obj, ensure_ascii=False), flush=True)


def find_ffmpeg() -> str:
    for cand in [
        "ffmpeg",
        r"C:\ffmpeg\bin\ffmpeg.exe",
        os.path.join(os.path.expanduser("~"), "scoop", "shims", "ffmpeg.exe"),
    ]:
        if cand == "ffmpeg":
            from shutil import which
            p = which("ffmpeg")
            if p:
                return p
        elif os.path.exists(cand):
            return cand
    return "ffmpeg"


def cmd_permissions() -> None:
    print_json({
        "ok": True,
        "screenRecording": True,
        "accessibility": True,
        "camera": "authorized",
        "microphone": "authorized",
    })


def cmd_devices() -> None:
    ffmpeg = find_ffmpeg()
    cameras: list[dict[str, str]] = []
    mics: list[dict[str, str]] = []
    try:
        proc = subprocess.run(
            [ffmpeg, "-list_devices", "true", "-f", "dshow", "-i", "dummy"],
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="ignore",
            timeout=6,
        )
        lines = proc.stderr.splitlines()
        for ln in lines:
            m = re.search(r'"([^"]+)"\s+\((video|audio)\)', ln)
            if m:
                name, kind = m.group(1), m.group(2)
                if kind == "video":
                    cameras.append({"id": name, "name": name})
                elif kind == "audio":
                    mics.append({"id": name, "name": name})
    except Exception:
        pass
    print_json({"ok": True, "cameras": cameras, "microphones": mics})


def cmd_sources() -> None:
    if sys.platform != "win32":
        print_json({"ok": False, "error": "仅限 Windows 运行"})
        return
    user32 = ctypes.windll.user32
    try:
        user32.SetProcessDPIAware()
    except Exception:
        pass

    sources: list[dict] = []
    sw = user32.GetSystemMetrics(0)
    sh = user32.GetSystemMetrics(1)
    sources.append({
        "id": "desktop",
        "kind": "display",
        "title": f"主显示器 ({sw}×{sh})",
        "appName": "整个屏幕",
        "x": 0,
        "y": 0,
        "width": sw,
        "height": sh,
    })

    EnumWindowsProc = ctypes.WINFUNCTYPE(ctypes.c_bool, wt.HWND, wt.LPARAM)

    def enum_cb(hwnd, _lparam):
        if not user32.IsWindowVisible(hwnd):
            return True
        length = user32.GetWindowTextLengthW(hwnd)
        if length <= 0:
            return True
        buf = ctypes.create_unicode_buffer(length + 1)
        user32.GetWindowTextW(hwnd, buf, length + 1)
        title = buf.value.strip()
        if not title:
            return True
        rect = wt.RECT()
        user32.GetWindowRect(hwnd, ctypes.byref(rect))
        w = rect.right - rect.left
        h = rect.bottom - rect.top
        if w < 160 or h < 120:
            return True
        sources.append({
            "id": str(hwnd),
            "kind": "window",
            "title": title,
            "appName": title.split(" - ")[-1] if " - " in title else "Windows App",
            "x": rect.left,
            "y": rect.top,
            "width": w,
            "height": h,
        })
        return True

    user32.EnumWindows(EnumWindowsProc(enum_cb), 0)
    print_json({"ok": True, "sources": sources})


def cmd_record(args: argparse.Namespace) -> None:
    if sys.platform != "win32":
        print_json({"ok": False, "error": "仅限 Windows 运行"})
        sys.exit(1)

    out_dir = Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    ffmpeg = find_ffmpeg()

    user32 = ctypes.windll.user32
    try:
        user32.SetProcessDPIAware()
    except Exception:
        pass

    rect = wt.RECT(0, 0, user32.GetSystemMetrics(0), user32.GetSystemMetrics(1))
    if args.source_kind == "window" and args.source_id and args.source_id.isdigit():
        hwnd = int(args.source_id)
        if user32.IsWindow(hwnd):
            user32.GetWindowRect(hwnd, ctypes.byref(rect))
    width = max(2, (rect.right - rect.left) & ~1)
    height = max(2, (rect.bottom - rect.top) & ~1)

    screen_path = out_dir / "screen.mp4"
    camera_path = out_dir / "camera.mp4"
    mic_path = out_dir / "mic.m4a"
    events_path = out_dir / "events.json"

    procs: list[subprocess.Popen] = []

    if not args.voice_only:
        screen_cmd = [
            ffmpeg, "-y",
            "-f", "gdigrab",
            "-framerate", str(args.fps),
            "-draw_mouse", "0",
            "-offset_x", str(rect.left),
            "-offset_y", str(rect.top),
            "-video_size", f"{width}x{height}",
            "-i", "desktop",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "18", "-pix_fmt", "yuv420p",
            str(screen_path),
        ]
        procs.append(subprocess.Popen(screen_cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))

    if args.camera_id:
        cam_cmd = [
            ffmpeg, "-y",
            "-f", "dshow",
            "-i", f"video={args.camera_id}",
            "-c:v", "libx264", "-preset", "ultrafast", "-crf", "19", "-pix_fmt", "yuv420p",
            str(camera_path),
        ]
        procs.append(subprocess.Popen(cam_cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))

    if args.mic_id:
        mic_cmd = [
            ffmpeg, "-y",
            "-f", "dshow",
            "-i", f"audio={args.mic_id}",
            "-c:a", "aac", "-b:a", "128k",
            str(mic_path),
        ]
        procs.append(subprocess.Popen(mic_cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))

    events: list[dict] = []
    stop_flag = threading.Event()
    t0 = time.monotonic()

    def poll_inputs() -> None:
        pt = wt.POINT()
        prev_left = False
        prev_right = False
        last_move_ms = -100
        while not stop_flag.is_set():
            now_ms = int((time.monotonic() - t0) * 1000)
            user32.GetCursorPos(ctypes.byref(pt))
            u = round(min(1.0, max(0.0, (pt.x - rect.left) / max(1, width))), 4)
            v = round(min(1.0, max(0.0, (pt.y - rect.top) / max(1, height))), 4)
            left_down = bool(user32.GetAsyncKeyState(0x01) & 0x8000)
            right_down = bool(user32.GetAsyncKeyState(0x02) & 0x8000)
            if left_down and not prev_left:
                events.append({"tMs": now_ms, "type": "click", "u": u, "v": v, "button": "left"})
            if right_down and not prev_right:
                events.append({"tMs": now_ms, "type": "rightClick", "u": u, "v": v, "button": "right"})
            if now_ms - last_move_ms >= 16:
                events.append({"tMs": now_ms, "type": "move", "u": u, "v": v})
                last_move_ms = now_ms
            prev_left = left_down
            prev_right = right_down
            time.sleep(0.008)

    tracker_thread = None
    if not args.voice_only:
        tracker_thread = threading.Thread(target=poll_inputs, daemon=True)
        tracker_thread.start()

    print_json({"ok": True, "status": "recording", "width": width, "height": height})

    for line in sys.stdin:
        if line.strip().upper() == "STOP":
            break

    stop_flag.set()
    if tracker_thread:
        tracker_thread.join(timeout=1.5)

    for p in procs:
        try:
            if p.stdin:
                p.stdin.write(b"q\n")
                p.stdin.flush()
            p.wait(timeout=8)
        except Exception:
            p.terminate()

    dur_ms = int((time.monotonic() - t0) * 1000)
    if not args.voice_only:
        events_path.write_text(json.dumps(events), encoding="utf-8")

    print_json({
        "ok": True,
        "status": "stopped",
        "durationMs": dur_ms,
        "screenPath": str(screen_path) if (not args.voice_only and screen_path.exists()) else None,
        "cameraPath": str(camera_path) if (args.camera_id and camera_path.exists()) else None,
        "micPath": str(mic_path) if (args.mic_id and mic_path.exists()) else None,
        "eventsPath": str(events_path) if (not args.voice_only and events_path.exists()) else None,
        "width": width,
        "height": height,
        "eventCount": len(events),
    })


def main() -> None:
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("permissions")
    sub.add_parser("devices")
    sub.add_parser("sources")
    rec = sub.add_parser("record")
    rec.add_argument("--source-kind", default="display")
    rec.add_argument("--source-id", default="desktop")
    rec.add_argument("--out-dir", required=True)
    rec.add_argument("--fps", type=int, default=60)
    rec.add_argument("--system-audio", action="store_true")
    rec.add_argument("--mic-id", default=None)
    rec.add_argument("--camera-id", default=None)
    rec.add_argument("--voice-only", action="store_true")
    args = parser.parse_args()

    if args.cmd == "permissions":
        cmd_permissions()
    elif args.cmd == "devices":
        cmd_devices()
    elif args.cmd == "sources":
        cmd_sources()
    elif args.cmd == "record":
        cmd_record(args)


if __name__ == "__main__":
    main()
