"""Local Whisper transcription, teleprompter script forced alignment, diagnostics & SRT export."""
from __future__ import annotations

import difflib
import json
import os
import re
import subprocess
import tempfile
import uuid
from pathlib import Path

from media_probe import find_bin, find_whisper_python, probe_media

PUN_RE = r"[，。、：？！“”\"\s,.?!:;；…（）()《》「」‘’'—-]"
FILLER_ONLY = set("嗯啊呃额唔哦噢诶欸哎呐")


def _clean(t: str) -> str:
    return re.sub(PUN_RE, "", str(t))


def transcribe_audio(audio_path: str, locale: str = "zh-CN", model_size: str = "small") -> dict:
    """Run local faster-whisper transcription returning segments and character timestamps."""
    vpy = find_whisper_python()
    ffmpeg = find_bin("ffmpeg")
    if not ffmpeg or not audio_path or not os.path.exists(audio_path):
        return {"ok": False, "error": "找不到 ffmpeg 或音频文件", "segments": [], "words": []}

    lang = "en" if locale.lower().startswith("en") else "zh"
    prompt = "以下是普通话口播，请输出简体中文。" if lang == "zh" else "Clear technical demo narration in English."

    code = r"""
import json, sys, wave, numpy as np
from faster_whisper import WhisperModel
wav_path, model_name, lang, prompt = sys.argv[1:5]
model = WhisperModel(model_name, device="cpu", compute_type="int8")
with wave.open(wav_path) as w:
    sr = w.getframerate()
    au = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float32) / 32768.0
segs, _ = model.transcribe(au, word_timestamps=True, vad_filter=False, language=lang, initial_prompt=prompt)
out_segs = []
out_words = []
for s in segs:
    out_segs.append({
        "startMs": int(round(s.start * 1000)),
        "endMs": int(round(s.end * 1000)),
        "text": s.text.strip(),
        "confidence": round(float(getattr(s, "avg_logprob", -0.3)), 3),
    })
    for x in (s.words or []):
        out_words.append({
            "startMs": int(round(x.start * 1000)),
            "endMs": int(round(x.end * 1000)),
            "word": x.word.strip(),
        })
print(json.dumps({"ok": True, "segments": out_segs, "words": out_words}, ensure_ascii=False))
"""
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, "asr.wav")
        subprocess.run(
            [ffmpeg, "-v", "error", "-y", "-i", audio_path, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", wav],
            check=False,
        )
        if not os.path.exists(wav):
            return {"ok": False, "error": "音频转码失败", "segments": [], "words": []}
        proc = subprocess.run([vpy, "-c", code, wav, model_size, lang, prompt], capture_output=True, text=True)
        if proc.returncode != 0:
            err = (proc.stderr or proc.stdout).strip().splitlines()[-1:] or ["本地识别未就绪"]
            return {"ok": False, "error": err[0], "segments": [], "words": []}
        try:
            return json.loads(proc.stdout.strip().splitlines()[-1])
        except Exception as exc:
            return {"ok": False, "error": str(exc), "segments": [], "words": []}


def split_script_cues(script_text: str, max_chars: int = 18) -> list[str]:
    """Split teleprompter script into natural short subtitle lines."""
    cues: list[str] = []
    for raw_line in script_text.splitlines():
        line = raw_line.strip()
        if not line or line.startswith(("#", "〔", "//")):
            continue
        cur = ""
        for part in [x for x in re.split(r"(?<=[，。！？；：,.!?])", line) if x.strip()]:
            while len(_clean(part)) > max_chars:
                cues.append(part[:max_chars].strip())
                part = part[max_chars:]
            if cur and len(_clean(cur + part)) <= max_chars and not re.search(r"[。！？.!?]$", cur):
                cur += part
            else:
                if cur:
                    cues.append(cur.strip().rstrip("，、；：,"))
                cur = part
        if cur:
            cues.append(cur.strip().rstrip("，、；：,"))
    return [c for c in cues if _clean(c)]


def align_script_with_words(script_text: str, words: list[dict], duration_ms: int) -> list[dict]:
    """Force-align teleprompter script lines against Whisper word timestamps."""
    lines = split_script_cues(script_text)
    if not lines:
        return []
    if not words:
        total_chars = max(1, sum(len(_clean(x)) for x in lines))
        cursor = 0
        out = []
        for idx, line in enumerate(lines):
            dur = int(duration_ms * len(_clean(line)) / total_chars)
            end = duration_ms if idx == len(lines) - 1 else min(duration_ms, cursor + max(500, dur))
            out.append({"id": f"cue_{idx+1}_{uuid.uuid4().hex[:5]}", "startMs": cursor, "endMs": end, "text": line})
            cursor = end
        return out

    # Flatten words to per-character times
    rec_chars: list[tuple[int, int, str]] = []
    for w in words:
        cs = list(_clean(w["word"]).lower())
        if not cs:
            continue
        s0, s1 = int(w["startMs"]), int(w["endMs"])
        for k, ch in enumerate(cs):
            a = s0 + int((s1 - s0) * k / len(cs))
            b = s0 + int((s1 - s0) * (k + 1) / len(cs))
            rec_chars.append((a, b, ch))

    script_keys = [_clean(x).lower() or " " for x in lines]
    s_flat = "".join(script_keys)
    r_flat = "".join(c for _, _, c in rec_chars)
    times: list[tuple[int, int] | None] = [None] * len(s_flat)
    for a, b, n in difflib.SequenceMatcher(None, s_flat, r_flat, autojunk=False).get_matching_blocks():
        for k in range(n):
            times[a + k] = (rec_chars[b + k][0], rec_chars[b + k][1])

    known = [i for i, x in enumerate(times) if x is not None]
    if len(known) < max(3, len(s_flat) * 0.25):
        return align_script_with_words(script_text, [], duration_ms)

    for i in range(len(s_flat)):
        if times[i] is not None:
            continue
        left = max((k for k in known if k < i), default=None)
        right = min((k for k in known if k > i), default=None)
        t0 = times[left][1] if left is not None else 0
        t1 = times[right][0] if right is not None else duration_ms
        i0 = left if left is not None else -1
        i1 = right if right is not None else len(s_flat)
        f0 = (i - i0 - 1) / max(1, i1 - i0 - 1)
        f1 = (i - i0) / max(1, i1 - i0 - 1)
        times[i] = (int(t0 + (t1 - t0) * f0), int(t0 + (t1 - t0) * min(1.0, f1)))

    cues: list[dict] = []
    pos = 0
    for idx, (line, key) in enumerate(zip(lines, script_keys)):
        span = times[pos : pos + len(key)]
        pos += len(key)
        a = span[0][0] if span else 0
        b = span[-1][1] if span else a + 800
        if cues and a < cues[-1]["endMs"]:
            a = cues[-1]["endMs"]
        b = max(a + 300, min(duration_ms, b))
        cues.append({"id": f"cue_{idx+1}_{uuid.uuid4().hex[:5]}", "startMs": a, "endMs": b, "text": line})
    return cues


def diagnose_subtitles(cues: list[dict]) -> list[dict]:
    """Return proofreading warnings per cue (residual fillers, repeated words, length)."""
    diagnostics: list[dict] = []
    for c in cues:
        txt = str(c.get("text", "")).strip()
        warnings: list[str] = []
        if re.search(r"^(呃|嗯|额|啊)[，,\s]?", txt):
            warnings.append("句首残留语气词")
        if re.search(r"([\u4e00-\u9fff]{1,3})\1", txt) and not re.search(r"(看看|试试|说说|聊聊|想想|等等|慢慢|仅仅|常常|往往)", txt):
            warnings.append("疑似口吃重复词")
        if len(_clean(txt)) > 22:
            warnings.append("单行过长建议断句")
        if warnings:
            diagnostics.append({"id": c["id"], "text": txt, "warnings": warnings})
    return diagnostics


def format_srt_time(ms: int) -> str:
    ms = max(0, int(ms))
    h = ms // 3_600_000
    m = (ms % 3_600_000) // 60_000
    s = (ms % 60_000) // 1000
    rem = ms % 1000
    return f"{h:02d}:{m:02d}:{s:02d},{rem:03d}"


def cues_to_srt(cues: list[dict], language: str = "zh") -> str:
    blocks: list[str] = []
    for idx, c in enumerate(cues, 1):
        zh = str(c.get("text", "")).strip()
        en = str(c.get("textEn", "")).strip()
        if language == "en" and en:
            body = en
        elif language == "bilingual" and en:
            body = f"{zh}\n{en}"
        else:
            body = zh
        if not body:
            continue
        blocks.append(f"{idx}\n{format_srt_time(c['startMs'])} --> {format_srt_time(c['endMs'])}\n{body}\n")
    return "\n".join(blocks)
