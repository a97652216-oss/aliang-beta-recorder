"""Koda Studio bidirectional bridge (optional, zero coupling)."""
from __future__ import annotations

import json
import os
import shutil
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


def discover_koda(works_root_hint: str | None = None, workbench_url: str = "http://localhost:5198") -> dict[str, Any]:
    """Probe local Koda workbench & library root without failing if Koda is absent."""
    workbench_online = False
    timeline_name = ""
    try:
        req = urllib.request.Request(
            f"{workbench_url.rstrip('/')}/api/rpc/methods",
            method="GET",
        )
        with urllib.request.urlopen(req, timeout=1.5) as resp:
            if resp.status == 200:
                workbench_online = True
    except Exception:
        pass

    if workbench_online:
        try:
            res = call_koda_rpc(workbench_url, "timeline.get", {})
            timeline_name = str((res or {}).get("name") or "")
        except Exception:
            pass

    home = Path.home()
    env_root = os.environ.get("KODA_WORKS_ROOT", "").strip()
    candidates = [
        works_root_hint,
        env_root or None,
        str(home / "Documents" / "Koda作品库"),
    ]
    works_root = next((c for c in candidates if c and os.path.isdir(c)), "")

    script_text = ""
    episode_title = ""
    episode_dir = ""
    if works_root:
        # Look for Koda connector active episode pointer
        for p in Path(works_root).rglob("连接器/本期.json"):
            try:
                info = json.loads(p.read_text(encoding="utf-8"))
                rel = info.get("epRel") or info.get("path") or ""
                episode_title = info.get("title") or info.get("name") or os.path.basename(rel)
                cand_ep = Path(rel) if os.path.isabs(rel) else Path(works_root) / rel
                if cand_ep.is_dir():
                    episode_dir = str(cand_ep)
                    voice_txt = cand_ep / "01 文案与分镜" / "配音稿.txt"
                    if voice_txt.exists():
                        script_text = voice_txt.read_text(encoding="utf-8")
                break
            except Exception:
                continue

    return {
        "ok": True,
        "workbenchOnline": workbench_online,
        "workbenchUrl": workbench_url,
        "timelineName": timeline_name,
        "worksRoot": works_root,
        "episodeTitle": episode_title,
        "episodeDir": episode_dir,
        "scriptText": script_text,
    }


def call_koda_rpc(workbench_url: str, method: str, params: dict[str, Any]) -> Any:
    payload = json.dumps({
        "jsonrpc": "2.0",
        "id": "aliang_bridge",
        "method": method,
        "params": params,
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{workbench_url.rstrip('/')}/api/rpc",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=8) as resp:
        data = json.loads(resp.read().decode("utf-8"))
    if "error" in data:
        raise RuntimeError(str(data["error"]))
    return data.get("result")


def push_to_koda(
    workbench_url: str,
    works_root: str | None,
    episode_dir: str | None,
    project: dict,
    exported_video_path: str | None,
    srt_path: str | None,
) -> dict[str, Any]:
    """Copy exported recording/SRT into Koda episode folder and push timeline clips via RPC."""
    copied_files: list[str] = []
    if episode_dir and os.path.isdir(episode_dir):
        dest_dir = Path(episode_dir) / "02 素材" / "录屏演示"
        dest_dir.mkdir(parents=True, exist_ok=True)
        for src in [exported_video_path, srt_path]:
            if src and os.path.exists(src):
                dst = dest_dir / os.path.basename(src)
                shutil.copy2(src, dst)
                copied_files.append(str(dst))

    rpc_pushed = False
    rpc_error = ""
    try:
        ops: list[dict[str, Any]] = []
        subtitles = project.get("subtitles", [])
        if exported_video_path and os.path.exists(exported_video_path):
            # Also copy into Koda workbench public/ if located under works_root
            if works_root:
                for wb_pub in Path(works_root).rglob("剪辑工作台/workbench/public"):
                    if wb_pub.is_dir():
                        media_dir = wb_pub / "aliang_imports"
                        media_dir.mkdir(parents=True, exist_ok=True)
                        pub_vid = media_dir / os.path.basename(exported_video_path)
                        shutil.copy2(exported_video_path, pub_vid)
                        total_ms = max(
                            [int(c.get("outputStartMs", 0)) + int((c["sourceEndMs"] - c["sourceStartMs"]) / max(0.25, c.get("speed", 1)))
                             for c in project.get("clips", [])] or [5000]
                        )
                        ops.append({
                            "op": "add",
                            "trackName": "录屏演示",
                            "clip": {
                                "cardId": "video-clip",
                                "label": project.get("name", "阿良录屏"),
                                "startSec": 0,
                                "durationSec": round(total_ms / 1000.0, 2),
                                "props": {"file": f"aliang_imports/{pub_vid.name}", "fit": "contain"},
                            },
                        })
                        break
        for cue in subtitles[:80]:
            ops.append({
                "op": "add",
                "trackName": "字幕",
                "clip": {
                    "cardId": "inkpress-caption",
                    "label": "字幕",
                    "startSec": round(cue["startMs"] / 1000.0, 3),
                    "durationSec": max(0.3, round((cue["endMs"] - cue["startMs"]) / 1000.0, 3)),
                    "props": {"text": cue["text"]},
                },
            })
        if ops:
            call_koda_rpc(workbench_url, "timeline.edit", {
                "ops": ops,
                "reply": f"已从阿良Beta-1 推送「{project.get('name', '录屏工程')}」",
            })
            rpc_pushed = True
    except Exception as exc:
        rpc_error = str(exc)

    return {
        "ok": rpc_pushed or len(copied_files) > 0,
        "rpcPushed": rpc_pushed,
        "rpcError": rpc_error,
        "copiedFiles": copied_files,
    }
