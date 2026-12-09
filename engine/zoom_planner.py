"""Auto-zoom planner: clusters clicks into smooth, comfortable zoom segments."""
from __future__ import annotations

import uuid


def plan_zooms(
    events: list[dict],
    duration_ms: int,
    default_level: float = 1.28,
    merge_gap_ms: int = 950,
    lead_in_ms: int = 350,
    hold_ms: int = 2100,
) -> list[dict]:
    """Generate automatic zoom segments around user clicks while preventing rapid camera whiplash."""
    clicks = [
        e for e in events
        if e.get("type") in ("click", "rightClick")
        and 300 <= int(e.get("tMs", 0)) <= max(300, duration_ms - 600)
    ]
    if not clicks:
        return []

    clusters: list[list[dict]] = []
    for c in clicks:
        if not clusters:
            clusters.append([c])
            continue
        prev = clusters[-1][-1]
        dt = int(c["tMs"]) - int(prev["tMs"])
        dist = ((float(c["u"]) - float(prev["u"])) ** 2 + (float(c["v"]) - float(prev["v"])) ** 2) ** 0.5
        if dt <= merge_gap_ms and dist <= 0.28:
            clusters[-1].append(c)
        else:
            clusters.append([c])

    zooms: list[dict] = []
    for idx, grp in enumerate(clusters):
        t_first = int(grp[0]["tMs"])
        t_last = int(grp[-1]["tMs"])
        start_ms = max(0, t_first - lead_in_ms)
        end_ms = min(duration_ms, t_last + hold_ms)
        if end_ms - start_ms < 1400:
            end_ms = min(duration_ms, start_ms + 1500)
        if zooms and start_ms - zooms[-1]["endMs"] < 900:
            # Merge adjacent close zoom if transition would look jittery
            prev_z = zooms[-1]
            dist = (
                (float(grp[0]["u"]) - prev_z["target"]["x"]) ** 2
                + (float(grp[0]["v"]) - prev_z["target"]["y"]) ** 2
            ) ** 0.5
            if dist < 0.35:
                prev_z["endMs"] = max(prev_z["endMs"], end_ms)
                continue
            start_ms = max(start_ms, prev_z["endMs"] + 450)
            if end_ms - start_ms < 900:
                continue

        avg_u = sum(float(x["u"]) for x in grp) / len(grp)
        avg_v = sum(float(x["v"]) for x in grp) / len(grp)
        zooms.append({
            "id": f"z_{idx + 1}_{uuid.uuid4().hex[:6]}",
            "startMs": start_ms,
            "endMs": end_ms,
            "level": round(max(1.12, min(2.4, default_level)), 2),
            "mode": "auto",
            "target": {"x": round(avg_u, 4), "y": round(avg_v, 4)},
            "transition": "smooth",
            "origin": "recorded",
            "reason": f"跟随点击自动推近（{len(grp)} 次交互）",
        })
    return zooms
