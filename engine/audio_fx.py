"""FFmpeg audio processing: voice enhancement, LUFS normalization & BGM ducking."""
from __future__ import annotations

import os
import subprocess
from pathlib import Path

from media_probe import find_bin


def build_mixed_audio(
    clips: list[dict],
    audio_cfg: dict,
    total_duration_ms: int,
    out_wav: str,
    resolve_path_fn,
) -> bool:
    """Render mixed voice + system + ducked BGM audio track into out_wav using FFmpeg."""
    ffmpeg = find_bin("ffmpeg")
    if not ffmpeg or total_duration_ms <= 0:
        return False

    dur_s = max(0.5, total_duration_ms / 1000.0)
    master_gain = float(audio_cfg.get("masterGain", 1.0))
    mic_muted = bool(audio_cfg.get("micMuted", False))
    sys_muted = bool(audio_cfg.get("systemMuted", False))
    voice_enhance = bool(audio_cfg.get("voiceEnhance", True))
    voice_strength = float(audio_cfg.get("voiceStrength", 55)) / 100.0
    normalize = bool(audio_cfg.get("normalizeLoudness", True))

    inputs: list[str] = ["-f", "lavfi", "-t", f"{dur_s:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    filter_parts: list[str] = ["[0:a]volume=0[base]"]
    voice_labels: list[str] = []
    sys_labels: list[str] = []
    idx = 1

    for clip in clips:
        s0 = int(clip.get("sourceStartMs", 0)) / 1000.0
        s1 = int(clip.get("sourceEndMs", 0)) / 1000.0
        if s1 <= s0:
            continue
        speed = max(0.25, min(4.0, float(clip.get("speed", 1.0))))
        out_ms = int(clip.get("outputStartMs", 0))
        clip_dur = (s1 - s0) / speed
        atempo = f",atempo={speed:.3f}" if abs(speed - 1.0) > 0.01 and 0.5 <= speed <= 2.0 else ""

        mic_path = resolve_path_fn(clip.get("micAudioUrl")) if not mic_muted else None
        if mic_path and os.path.exists(mic_path):
            inputs += ["-i", mic_path]
            lbl = f"m{idx}"
            fade_out_st = max(0.0, clip_dur - 0.03)
            filter_parts.append(
                f"[{idx}:a]aresample=48000:async=1:first_pts=0,atrim=start={s0:.3f}:end={s1:.3f},asetpts=PTS-STARTPTS{atempo},"
                f"afade=t=in:d=0.03,afade=t=out:st={fade_out_st:.3f}:d=0.03,"
                f"adelay={out_ms}|{out_ms},aresample=48000,aformat=channel_layouts=stereo[{lbl}]"
            )
            voice_labels.append(f"[{lbl}]")
            idx += 1

        sys_path = resolve_path_fn(clip.get("sysAudioUrl")) if not sys_muted else None
        if sys_path and os.path.exists(sys_path):
            inputs += ["-i", sys_path]
            lbl = f"s{idx}"
            filter_parts.append(
                f"[{idx}:a]aresample=48000:async=1:first_pts=0,atrim=start={s0:.3f}:end={s1:.3f},asetpts=PTS-STARTPTS{atempo},"
                f"adelay={out_ms}|{out_ms},aresample=48000,aformat=channel_layouts=stereo[{lbl}]"
            )
            sys_labels.append(f"[{lbl}]")
            idx += 1

    has_voice = len(voice_labels) > 0
    if has_voice:
        if len(voice_labels) > 1:
            filter_parts.append(f"{''.join(voice_labels)}amix=inputs={len(voice_labels)}:normalize=0[vraw]")
        else:
            filter_parts.append(f"{voice_labels[0]}acopy[vraw]")
        v_chain = "[vraw]"
        if voice_enhance:
            nr = int(-15 - voice_strength * 12)
            v_chain_expr = f"highpass=f=85,afftdn=nf={nr},acompressor=threshold=-20dB:ratio=3:attack=8:release=120"
            if normalize:
                v_chain_expr += ",loudnorm=I=-15:TP=-1.5:LRA=11"
            filter_parts.append(f"{v_chain}{v_chain_expr}[voice]")
        else:
            filter_parts.append(f"{v_chain}acopy[voice]")
    else:
        filter_parts.append(f"anullsrc=r=48000:cl=stereo,atrim=0:{dur_s:.3f}[voice]")

    # Optional BGM track
    bgm_enabled = bool(audio_cfg.get("musicEnabled", False))
    bgm_path = resolve_path_fn(audio_cfg.get("musicFileUrl")) if bgm_enabled else None
    mix_inputs = ["[base]", "[voice]"] + sys_labels
    if bgm_path and os.path.exists(bgm_path):
        inputs += ["-stream_loop", "-1", "-i", bgm_path]
        vol = float(audio_cfg.get("musicVolume", 0.25))
        fade_in = float(audio_cfg.get("musicFadeInMs", 800)) / 1000.0
        fade_out = float(audio_cfg.get("musicFadeOutMs", 1500)) / 1000.0
        fo_st = max(0.0, dur_s - fade_out)
        filter_parts.append(
            f"[{idx}:a]atrim=0:{dur_s:.3f},asetpts=PTS-STARTPTS,volume={vol:.3f},"
            f"afade=t=in:d={fade_in:.2f},afade=t=out:st={fo_st:.2f}:d={fade_out:.2f},"
            f"aresample=48000,aformat=channel_layouts=stereo[bgm_raw]"
        )
        if has_voice and bool(audio_cfg.get("musicDucking", True)):
            duck = float(audio_cfg.get("musicDuckLevel", 0.35))
            ratio = round(min(10.0, max(1.5, 1.0 / max(0.1, duck))), 2)
            filter_parts.append("[voice]asplit=2[v_mix][v_sc]")
            filter_parts.append(
                f"[bgm_raw][v_sc]sidechaincompress=threshold=0.02:ratio={ratio}:attack=60:release=400[bgm]"
            )
            mix_inputs = ["[base]", "[v_mix]", "[bgm]"] + sys_labels
        else:
            mix_inputs.append("[bgm_raw]")

    filter_parts.append(
        f"{''.join(mix_inputs)}amix=inputs={len(mix_inputs)}:duration=first:normalize=0,volume={master_gain:.3f}[aout]"
    )

    cmd = [
        ffmpeg, "-y", "-copyts",
        *inputs,
        "-filter_complex", ";".join(filter_parts),
        "-map", "[aout]",
        "-t", f"{dur_s:.3f}",
        "-c:a", "pcm_s16le",
        out_wav,
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    return proc.returncode == 0 and os.path.exists(out_wav)
