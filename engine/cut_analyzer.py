"""Intelligent cut analyzer: pause tightening, idle removal & oral retakes/fillers."""
from __future__ import annotations

import difflib
import re
from typing import Any

from media_probe import detect_speech_ranges

FILLERS_ZH = set("嗯啊呃额唔哦噢诶欸哎呐")
FILLERS_EN = {"um", "uh", "er", "ah", "hmm"}


def _clean_text(s: str) -> str:
    return re.sub(r"[^\w\u4e00-\u9fff]", "", s).lower()


def analyze_pauses_and_idle(
    duration_ms: int,
    audio_path: str | None,
    events: list[dict],
    threshold_ms: int = 1500,
    keep_pad_ms: int = 380,
) -> dict[str, Any]:
    """Find silence or idle waiting segments eligible for safe removal."""
    if duration_ms <= 0:
        return {"cuts": [], "totalSavedMs": 0}

    cuts: list[dict[str, Any]] = []
    if audio_path:
        speech = detect_speech_ranges(
            audio_path,
            duration_ms,
            threshold_db=-35.0,
            min_silence_sec=max(0.4, threshold_ms / 1000.0),
        )
        cursor = 0
        for s_ms, e_ms in speech:
            gap = s_ms - cursor
            if gap >= threshold_ms:
                cut_start = cursor + keep_pad_ms
                cut_end = s_ms - keep_pad_ms
                if cut_end - cut_start >= 300:
                    has_click = any(
                        cut_start <= int(ev.get("tMs", -1)) <= cut_end
                        and ev.get("type") in ("click", "rightClick", "key")
                        for ev in events
                    )
                    cuts.append({
                        "id": f"cut_sil_{len(cuts)+1}",
                        "category": "silence",
                        "startMs": cut_start,
                        "endMs": cut_end,
                        "savedMs": cut_end - cut_start,
                        "hasActivityOverlap": has_click,
                        "reason": f"停顿 {gap/1000:.1f} 秒" + ("（含界面操作，默认提醒）" if has_click else ""),
                        "checked": not has_click,
                    })
            cursor = e_ms
        if duration_ms - cursor >= threshold_ms:
            cut_start = cursor + keep_pad_ms
            cut_end = max(cut_start, duration_ms - 250)
            if cut_end - cut_start >= 300:
                cuts.append({
                    "id": f"cut_tail_{len(cuts)+1}",
                    "category": "silence",
                    "startMs": cut_start,
                    "endMs": cut_end,
                    "savedMs": cut_end - cut_start,
                    "hasActivityOverlap": False,
                    "reason": f"片尾空白 {(duration_ms - cursor)/1000:.1f} 秒",
                    "checked": True,
                })
    else:
        # Silent demo: find long gaps with zero mouse/key events
        active_ts = sorted(int(e.get("tMs", 0)) for e in events)
        if not active_ts:
            return {"cuts": [], "totalSavedMs": 0}
        points = [0] + active_ts + [duration_ms]
        for a, b in zip(points, points[1:]):
            if b - a >= threshold_ms + 2 * keep_pad_ms:
                cs = a + keep_pad_ms
                ce = b - keep_pad_ms
                if ce - cs >= 400:
                    cuts.append({
                        "id": f"cut_idle_{len(cuts)+1}",
                        "category": "idle",
                        "startMs": cs,
                        "endMs": ce,
                        "savedMs": ce - cs,
                        "hasActivityOverlap": False,
                        "reason": f"无操作等待 {(b - a)/1000:.1f} 秒",
                        "checked": True,
                    })

    total_saved = sum(c["savedMs"] for c in cuts if c["checked"])
    return {"cuts": cuts, "totalSavedMs": total_saved}


def analyze_oral_retakes(segments: list[dict], events: list[dict]) -> list[dict]:
    """Detect filler utterances and abandoned retakes from transcribed segments."""
    proposals: list[dict] = []
    for i, seg in enumerate(segments):
        txt = str(seg.get("text", "")).strip()
        cleaned = _clean_text(txt)
        start_ms = int(seg["startMs"])
        end_ms = int(seg["endMs"])
        if not cleaned:
            continue
        is_filler = (set(cleaned) <= FILLERS_ZH and len(cleaned) <= 3) or (cleaned in FILLERS_EN)
        if is_filler:
            proposals.append({
                "id": f"cut_fill_{i}",
                "category": "filler",
                "startMs": start_ms,
                "endMs": end_ms,
                "savedMs": max(0, end_ms - start_ms),
                "removedText": txt,
                "keptText": "",
                "reason": f"独立语气词「{txt}」",
                "checked": True,
            })
            continue

        # Look ahead up to 5 segments / 25s for a retake covering this line
        for nxt in segments[i + 1 : i + 6]:
            if int(nxt["startMs"]) - end_ms > 25_000:
                break
            b = _clean_text(str(nxt.get("text", "")))
            if len(cleaned) >= 4 and len(b) >= len(cleaned):
                ratio = difflib.SequenceMatcher(None, cleaned, b[: len(cleaned) + 4]).ratio()
                if b.startswith(cleaned[: max(4, len(cleaned) * 2 // 3)]) or ratio > 0.72:
                    has_click = any(
                        start_ms <= int(ev.get("tMs", -1)) <= end_ms
                        and ev.get("type") in ("click", "rightClick")
                        for ev in events
                    )
                    proposals.append({
                        "id": f"cut_retake_{i}",
                        "category": "abandoned_take",
                        "startMs": start_ms,
                        "endMs": end_ms,
                        "savedMs": max(0, end_ms - start_ms),
                        "removedText": txt,
                        "keptText": str(nxt.get("text", "")).strip(),
                        "hasActivityOverlap": has_click,
                        "reason": "重说前一遍（后文已完整复述）",
                        "checked": not has_click,
                    })
                    break
    return proposals


def apply_cuts_to_clips(clips: list[dict], cuts: list[dict]) -> list[dict]:
    """Split clip timeline cleanly around accepted cuts, updating outputStartMs & sourceStartMs/EndMs."""
    if not clips or not cuts:
        return clips
    sorted_cuts = sorted(
        [(int(c["startMs"]), int(c["endMs"])) for c in cuts if c.get("checked", True)],
        key=lambda x: x[0],
    )
    if not sorted_cuts:
        return clips

    new_clips: list[dict] = []
    out_cursor = 0
    for clip in clips:
        c_out_start = int(clip.get("outputStartMs", 0))
        c_src_start = int(clip.get("sourceStartMs", 0))
        c_src_end = int(clip.get("sourceEndMs", 0))
        speed = float(clip.get("speed", 1.0)) or 1.0
        c_out_dur = int((c_src_end - c_src_start) / speed)
        c_out_end = c_out_start + c_out_dur

        # Subtract overlapping cuts in output timeline coordinates
        cursor = c_out_start
        part_idx = 0
        for cs, ce in sorted_cuts:
            if ce <= c_out_start or cs >= c_out_end:
                continue
            keep_end = max(cursor, min(cs, c_out_end))
            if keep_end - cursor >= 180:
                part_idx += 1
                s0 = c_src_start + int((cursor - c_out_start) * speed)
                s1 = c_src_start + int((keep_end - c_out_start) * speed)
                dur_out = int((s1 - s0) / speed)
                seg_clip = dict(clip)
                seg_clip["id"] = f"{clip['id']}_p{part_idx}" if part_idx > 1 else clip["id"]
                seg_clip["sourceStartMs"] = s0
                seg_clip["sourceEndMs"] = s1
                seg_clip["outputStartMs"] = out_cursor
                new_clips.append(seg_clip)
                out_cursor += dur_out
            cursor = max(cursor, min(ce, c_out_end))

        if c_out_end - cursor >= 180:
            part_idx += 1
            s0 = c_src_start + int((cursor - c_out_start) * speed)
            s1 = c_src_end
            dur_out = int((s1 - s0) / speed)
            seg_clip = dict(clip)
            seg_clip["id"] = f"{clip['id']}_p{part_idx}" if part_idx > 1 else clip["id"]
            seg_clip["sourceStartMs"] = s0
            seg_clip["sourceEndMs"] = s1
            seg_clip["outputStartMs"] = out_cursor
            new_clips.append(seg_clip)
            out_cursor += dur_out

    return new_clips
