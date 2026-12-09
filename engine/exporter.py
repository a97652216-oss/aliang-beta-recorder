"""Cross-platform watermark-free MP4/GIF/SRT exporter (FFmpeg hardware-accelerated + Canvas frame-pipe)."""
from __future__ import annotations

import os
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Callable

from audio_fx import build_mixed_audio
from media_probe import find_bin
from subtitle_engine import cues_to_srt


def resolve_dimensions(aspect: str, short_edge: int) -> tuple[int, int]:
    ratios = {
        "16:9": (16, 9),
        "9:16": (9, 16),
        "1:1": (1, 1),
        "4:3": (4, 3),
        "4:5": (4, 5),
    }
    rx, ry = ratios.get(aspect, (16, 9))
    if rx >= ry:
        h = short_edge
        w = int(round(short_edge * rx / ry))
    else:
        w = short_edge
        h = int(round(short_edge * ry / rx))
    w += w % 2
    h += h % 2
    return w, h


def pick_video_encoder(codec: str, quality: str) -> list[str]:
    crf_map = {"minimal": "30", "compact": "24", "standard": "19", "high": "14"}
    crf = crf_map.get(quality, "19")
    if codec == "av1":
        return ["-c:v", "libsvtav1", "-crf", crf, "-preset", "6", "-pix_fmt", "yuv420p"]
    if sys.platform == "darwin":
        if codec == "hevc":
            q_vt = {"minimal": "45", "compact": "58", "standard": "72", "high": "85"}.get(quality, "72")
            return ["-c:v", "hevc_videotoolbox", "-q:v", q_vt, "-tag:v", "hvc1", "-pix_fmt", "yuv420p"]
        q_vt = {"minimal": "45", "compact": "60", "standard": "74", "high": "88"}.get(quality, "74")
        return ["-c:v", "h264_videotoolbox", "-q:v", q_vt, "-pix_fmt", "yuv420p"]
    if codec == "hevc":
        return ["-c:v", "libx265", "-crf", crf, "-preset", "medium", "-tag:v", "hvc1", "-pix_fmt", "yuv420p"]
    return ["-c:v", "libx264", "-crf", crf, "-preset", "medium", "-pix_fmt", "yuv420p"]


class FramePipeExportSession:
    """Receives WYSIWYG RGBA frames from Chromium compositor and encodes with FFmpeg + mixed audio."""

    def __init__(self, project: dict, out_path: str, resolve_path_fn: Callable[[str | None], str | None]):
        self.ffmpeg = find_bin("ffmpeg")
        if not self.ffmpeg:
            raise RuntimeError("找不到 ffmpeg，无法导出视频")
        self.project = project
        self.out_path = out_path
        self.resolve_path_fn = resolve_path_fn
        exp = project.get("exportSettings", {})
        scr = project.get("screen", {})

        self.fmt = exp.get("format", "mp4")
        self.fps = int(exp.get("gifFps", 15) if self.fmt == "gif" else exp.get("fps", 30))
        if self.fmt == "gif":
            gif_w = int(exp.get("gifWidth", 640))
            rx, ry = {
                "16:9": (16, 9), "9:16": (9, 16), "1:1": (1, 1), "4:3": (4, 3), "4:5": (4, 5)
            }.get(scr.get("canvasAspect", "16:9"), (16, 9))
            self.width = gif_w + (gif_w % 2)
            self.height = int(round(self.width * ry / rx))
            self.height += self.height % 2
        else:
            self.width, self.height = resolve_dimensions(
                scr.get("canvasAspect", "16:9"),
                int(exp.get("resolution", 1080)),
            )

        self.total_ms = self._calc_duration_ms()
        self.tmpdir = tempfile.TemporaryDirectory(prefix="aliang_exp_")
        self.audio_wav = os.path.join(self.tmpdir.name, "mix.wav")
        self.has_audio = False
        if self.fmt != "gif":
            self.has_audio = build_mixed_audio(
                project.get("clips", []),
                project.get("audio", {}),
                self.total_ms,
                self.audio_wav,
                resolve_path_fn,
            )

        Path(self.out_path).parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            self.ffmpeg, "-y",
            "-f", "image2pipe", "-vcodec", "mjpeg",
            "-r", str(self.fps),
            "-i", "-",
        ]
        if self.has_audio:
            cmd += ["-i", self.audio_wav]
        if self.fmt == "gif":
            cmd += [
                "-vf", "split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse",
                "-loop", "0",
                self.out_path,
            ]
        else:
            enc = pick_video_encoder(exp.get("videoCodec", "h264"), exp.get("quality", "standard"))
            cmd += enc
            if self.has_audio:
                cmd += ["-c:a", "aac", "-b:a", "192k", "-shortest"]
            cmd += ["-movflags", "+faststart", self.out_path]

        self.proc = subprocess.Popen(
            cmd,
            stdin=subprocess.PIPE,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
        )

    def _calc_duration_ms(self) -> int:
        end = 0
        for c in self.project.get("clips", []):
            spd = max(0.25, float(c.get("speed", 1.0)))
            end = max(end, int(c.get("outputStartMs", 0)) + int((c["sourceEndMs"] - c["sourceStartMs"]) / spd))
        return max(1000, end)

    def write_frame(self, rgba_bytes: bytes) -> None:
        if self.proc.stdin:
            self.proc.stdin.write(rgba_bytes)

    def finish(self) -> dict:
        if self.proc.stdin:
            self.proc.stdin.close()
        stderr = self.proc.stderr.read().decode("utf-8", errors="ignore") if self.proc.stderr else ""
        code = self.proc.wait()
        self.tmpdir.cleanup()
        if code != 0:
            raise RuntimeError(f"FFmpeg 编码失败 (code {code}): {stderr[-400:]}")

        srt_path = None
        exp = self.project.get("exportSettings", {})
        if exp.get("exportSrt", True) and self.project.get("subtitles"):
            srt_path = str(Path(self.out_path).with_suffix(".srt"))
            lang = self.project.get("subtitleSettings", {}).get("burnLanguage", "zh")
            Path(srt_path).write_text(cues_to_srt(self.project["subtitles"], lang), encoding="utf-8")

        return {
            "ok": True,
            "path": self.out_path,
            "srtPath": srt_path,
            "width": self.width,
            "height": self.height,
            "fps": self.fps,
            "durationMs": self.total_ms,
        }


def headless_fast_export(project: dict, out_path: str, resolve_path_fn: Callable[[str | None], str | None]) -> dict:
    """Pure FFmpeg fallback exporter for CLI/headless mode without Chromium compositor."""
    ffmpeg = find_bin("ffmpeg")
    if not ffmpeg:
        raise RuntimeError("找不到 ffmpeg")
    clips = project.get("clips", [])
    if not clips:
        raise RuntimeError("工程里没有可导出的片段")

    exp = project.get("exportSettings", {})
    scr = project.get("screen", {})
    w, h = resolve_dimensions(scr.get("canvasAspect", "16:9"), int(exp.get("resolution", 1080)))
    fps = int(exp.get("fps", 30))
    total_ms = max(1000, max(int(c.get("outputStartMs", 0)) + int((c["sourceEndMs"] - c["sourceStartMs"]) / max(0.25, c.get("speed", 1.0))) for c in clips))

    with tempfile.TemporaryDirectory(prefix="aliang_hl_") as tmp:
        seg_files: list[str] = []
        for idx, c in enumerate(clips):
            src = resolve_path_fn(c.get("screenUrl"))
            if not src or not os.path.exists(src):
                continue
            s0 = c["sourceStartMs"] / 1000.0
            s1 = c["sourceEndMs"] / 1000.0
            spd = max(0.25, float(c.get("speed", 1.0)))
            seg_out = os.path.join(tmp, f"seg_{idx:03d}.mp4")
            vf = f"trim=start={s0:.3f}:end={s1:.3f},setpts=(PTS-STARTPTS)/{spd:.3f},scale={w}:{h}:force_original_aspect_ratio=decrease,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=#0B0C0F,fps={fps}"
            subprocess.run(
                [ffmpeg, "-y", "-i", src, "-vf", vf, "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "19", seg_out],
                check=True,
                capture_output=True,
            )
            seg_files.append(seg_out)
        if not seg_files:
            raise RuntimeError("找不到有效的源视频文件")
        concat_vid = os.path.join(tmp, "video.mp4")
        lst = os.path.join(tmp, "list.txt")
        Path(lst).write_text("\n".join(f"file '{p}'" for p in seg_files), encoding="utf-8")
        subprocess.run([ffmpeg, "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", concat_vid], check=True, capture_output=True)

        wav = os.path.join(tmp, "mix.wav")
        has_aud = build_mixed_audio(clips, project.get("audio", {}), total_ms, wav, resolve_path_fn)
        Path(out_path).parent.mkdir(parents=True, exist_ok=True)
        cmd = [ffmpeg, "-y", "-i", concat_vid]
        if has_aud:
            cmd += ["-i", wav, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest"]
        else:
            cmd += ["-c:v", "copy"]
        cmd += ["-movflags", "+faststart", out_path]
        subprocess.run(cmd, check=True, capture_output=True)

    return {"ok": True, "path": out_path, "width": w, "height": h, "fps": fps, "durationMs": total_ms}
