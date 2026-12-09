import React, { useRef, useState } from "react";
import {
  Captions,
  Layers,
  MousePointer2,
  Pause,
  Play,
  Plus,
  Scissors,
  SkipBack,
  SkipForward,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { getProjectDurationMs, useStudioStore } from "../../store/useStudioStore";
import type { LayoutType } from "../../types/project";

function fmtTime(ms: number): string {
  const totalSec = ms / 1000;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

export const TimelineDock: React.FC = () => {
  const {
    project,
    enginePort,
    timelineMode,
    setTimelineMode,
    currentMs,
    setCurrentMs,
    playing,
    setPlaying,
    playbackRate,
    setPlaybackRate,
    timelineScale,
    setTimelineScale,
    selectedClipId,
    setSelectedClipId,
    splitSelectedOrAtPlayhead,
    addZoom,
    removeZoom,
    addLayout,
    removeLayout,
    setPauseProposals,
    setActiveTab,
    setToast,
  } = useStudioStore();

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const trackWrapRef = useRef<HTMLDivElement | null>(null);
  const totalMs = Math.max(5000, getProjectDurationMs(project));
  const pxPerSec = 58 * timelineScale;
  const timelineWidth = Math.max(760, Math.ceil((totalMs / 1000) * pxPerSec) + 120);

  const seekFromPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = trackWrapRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = e.clientX - rect.left + el.scrollLeft;
    const ms = Math.max(0, Math.min(totalMs, (x / pxPerSec) * 1000));
    setCurrentMs(ms);
  };

  const handleQuickPauseScan = async () => {
    if (!project) return;
    setActiveTab("ai");
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/analyze/pauses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, thresholdMs: 1400, keepPadMs: 360 }),
      }).then((r) => r.json());
      if (res.ok) {
        setPauseProposals(res.cuts || []);
        setToast(res.cuts?.length ? `已识别 ${res.cuts.length} 处停顿，请在右侧 AI 面板确认剪除` : "未检测到长停顿");
      }
    } catch (e) {
      setToast("检测停顿失败：" + String(e));
    }
  };

  const addQuickLayout = (type: LayoutType) => {
    const startMs = Math.round(currentMs);
    addLayout({
      id: `lay_${Date.now().toString(36)}`,
      startMs,
      endMs: Math.min(totalMs, startMs + 3000),
      type,
      transitionSec: 0.5,
      reason: `分段切换为${type}`,
    });
    setAddMenuOpen(false);
    setToast(`已添加 3 秒「${type}」布局段`);
  };

  const tickStepSec = timelineScale > 1.5 ? 2 : 5;
  const ticks: number[] = [];
  for (let s = 0; s <= Math.ceil(totalMs / 1000) + 5; s += tickStepSec) ticks.push(s);

  return (
    <section
      className="timeline-dock"
      style={{
        display: "grid",
        gridTemplateColumns: "48px 1fr",
        background: "var(--bg-surface)",
        height: 224,
        overflow: "hidden",
      }}
    >
      {/* Left 4 vertical icon buttons studio controls */}
      <div
        style={{
          borderRight: "1px solid var(--border-subtle)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          padding: "10px 4px",
          gap: 8,
        }}
      >
        {([
          ["pointer", MousePointer2, "时间轴指针"],
          ["layers", Layers, "布局分段轨"],
          ["subtitles", Captions, "字幕轨"],
          ["zooms", ZoomIn, "缩放轨"],
        ] as [typeof timelineMode, React.ComponentType<{ size?: number }>, string][]).map(([id, Icon, title]) => (
          <button
            key={id}
            title={title}
            onClick={() => setTimelineMode(id)}
            style={{
              width: 34,
              height: 34,
              borderRadius: "var(--al-r-control)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: timelineMode === id ? "var(--bg-control-hover)" : "transparent",
              color: timelineMode === id ? "var(--text-primary)" : "var(--text-muted)",
            }}
          >
            <Icon size={15} />
          </button>
        ))}
      </div>

      <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
        {/* Transport Toolbar studio controls */}
        <div
          style={{
            height: 40,
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "0 14px",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 4, position: "relative" }}>
            <button className="btn-ghost" style={{ height: 26 }} onClick={splitSelectedOrAtPlayhead} disabled={!project} title="在播放头分割 (S)">
              <Scissors size={13} />
            </button>

            <button className="btn-ghost" style={{ height: 26 }} onClick={() => setAddMenuOpen(!addMenuOpen)} disabled={!project}>
              <Plus size={13} />
              <span>添加 ⌄</span>
            </button>

            {addMenuOpen && (
              <div
                className="al-context-menu al-on-glass"
                style={{
                  position: "absolute",
                  top: 32,
                  left: 38,
                  zIndex: 40,
                  width: 184,
                  borderRadius: "var(--al-r-card)",
                  padding: 4,
                  display: "flex",
                  flexDirection: "column",
                  gap: 4,
                }}
              >
                <button
                  className="btn-ghost"
                  style={{ justifyContent: "flex-start", border: "none" }}
                  onClick={() => {
                    const startMs = Math.round(currentMs);
                    addZoom({
                      id: `z_${Date.now().toString(36)}`,
                      startMs,
                      endMs: Math.min(totalMs, startMs + 2200),
                      level: project?.cursor.defaultZoomLevel || 1.35,
                      mode: "manual",
                      target: { x: 0.5, y: 0.5 },
                      transition: "smooth",
                      origin: "user",
                    });
                    setAddMenuOpen(false);
                  }}
                >
                  添加缩放段 (Zoom)
                </button>
                <button className="btn-ghost" style={{ justifyContent: "flex-start", border: "none" }} onClick={() => addQuickLayout("side-by-side")}>
                  切为「并排」布局段
                </button>
                <button className="btn-ghost" style={{ justifyContent: "flex-start", border: "none" }} onClick={() => addQuickLayout("camera")}>
                  切为「只有摄像头」段
                </button>
                <button className="btn-ghost" style={{ justifyContent: "flex-start", border: "none" }} onClick={() => addQuickLayout("screen")}>
                  切为「只有画面」段
                </button>
                <button className="btn-ghost" style={{ justifyContent: "flex-start", border: "none" }} onClick={() => addQuickLayout("both")}>
                  切为「画面+摄像头」段
                </button>
              </div>
            )}

            <button className="btn-ghost" style={{ height: 26 }} onClick={handleQuickPauseScan} disabled={!project}>
              <Scissors size={13} />
              <span>去除停顿</span>
            </button>
          </div>

          {/* Center playback controls */}
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <button
              className="btn-ghost tabular-nums"
              style={{ height: 24, fontSize: 12, padding: "0 8px" }}
              onClick={() => setPlaybackRate(playbackRate === 1 ? 1.5 : playbackRate === 1.5 ? 2 : 1)}
            >
              {playbackRate}x
            </button>
            <button className="btn-ghost" style={{ width: 26, height: 26, padding: 0 }} onClick={() => setCurrentMs(currentMs - 1000)}>
              <SkipBack size={13} />
            </button>
            <button
              className="btn-primary"
              style={{ width: 30, height: 28, padding: 0, borderRadius: "var(--al-r-control)" }}
              disabled={!project}
              onClick={() => setPlaying(!playing)}
              title="播放 / 暂停 (Space)"
            >
              {playing ? <Pause size={14} /> : <Play size={14} />}
            </button>
            <button className="btn-ghost" style={{ width: 26, height: 26, padding: 0 }} onClick={() => setCurrentMs(currentMs + 1000)}>
              <SkipForward size={13} />
            </button>
            <span className="tabular-nums" style={{ fontSize: 12, color: "var(--text-secondary)", minWidth: 112 }}>
              <strong style={{ color: "var(--text-primary)" }}>{fmtTime(currentMs)}</strong> / {fmtTime(totalMs)}
            </span>
          </div>

          {/* Right Timeline Zoom Slider */}
          <div style={{ display: "flex", alignItems: "center", gap: 4, width: 150 }}>
            <ZoomOut size={13} color="var(--text-muted)" />
            <input
              type="range"
              className="studio-slider"
              min={40}
              max={300}
              value={Math.round(timelineScale * 100)}
              onChange={(e) => setTimelineScale(Number(e.target.value) / 100)}
            />
            <ZoomIn size={13} color="var(--text-muted)" />
          </div>
        </div>

        {/* Scrollable Multi-Track Lanes */}
        <div
          ref={trackWrapRef}
          onPointerDown={(e) => {
            if ((e.target as HTMLElement).dataset.noSeek === "true") return;
            seekFromPointer(e);
          }}
          style={{
            position: "relative",
            flex: 1,
            overflowX: "auto",
            overflowY: "hidden",
            background: "var(--bg-app)",
          }}
        >
          <div style={{ position: "relative", width: timelineWidth, height: "100%" }}>
            {/* Time Ruler */}
            <div style={{ height: 24, borderBottom: "1px solid var(--border-subtle)", position: "relative" }}>
              {ticks.map((sec) => (
                <div
                  key={sec}
                  className="tabular-nums"
                  style={{
                    position: "absolute",
                    left: sec * pxPerSec,
                    top: 4,
                    fontSize: 12,
                    color: "var(--text-muted)",
                    paddingLeft: 4,
                    borderLeft: "1px solid rgba(255,255,255,0.12)",
                  }}
                >
                  {Math.floor(sec / 60)}:{String(sec % 60).padStart(2, "0")}
                </div>
              ))}
            </div>

            {/* Track 1: Main Media Clips (Thumbnails + Waveform) */}
            <div style={{ position: "relative", height: 74, marginTop: 8 }}>
              {project?.clips.map((clip) => {
                const spd = Math.max(0.25, clip.speed || 1);
                const durSec = (clip.sourceEndMs - clip.sourceStartMs) / spd / 1000;
                const left = (clip.outputStartMs / 1000) * pxPerSec;
                const width = Math.max(36, durSec * pxPerSec);
                const active = selectedClipId === clip.id;
                return (
                  <div
                    key={clip.id}
                    onClick={() => setSelectedClipId(clip.id)}
                    style={{
                      position: "absolute",
                      left,
                      width,
                      height: 68,
                      borderRadius: "var(--al-r-control)",
                      overflow: "hidden",
                      background: "var(--bg-control)",
                      border: active ? "1.5px solid var(--accent)" : "1px solid var(--border-strong)",
                      display: "flex",
                      flexDirection: "column",
                    }}
                  >
                    {/* Thumbnail filmstrip */}
                    <div style={{ flex: 1, display: "flex", overflow: "hidden", position: "relative" }}>
                      {(clip.thumbnails || []).map((t, i) => (
                        <img
                          key={i}
                          src={`http://127.0.0.1:${enginePort}/api/media/${encodeURIComponent(project.id)}/${t}`}
                          alt=""
                          style={{ height: "100%", flex: 1, objectFit: "cover", opacity: 0.82 }}
                        />
                      ))}
                      <div
                        style={{
                          position: "absolute",
                          top: 4,
                          left: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          textShadow: "0 1px 4px rgba(0,0,0,0.9)",
                          color: "#fff",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {clip.label}
                      </div>
                    </div>

                    {/* Waveform strip */}
                    <div
                      style={{
                        height: 20,
                        background: "#20201c",
                        display: "flex",
                        alignItems: "flex-end",
                        gap: 4,
                        padding: "4px 4px",
                      }}
                    >
                      {(clip.waveform?.length ? clip.waveform : Array.from({ length: 40 }, () => 0.15)).map((amp, i) => (
                        <div
                          key={i}
                          style={{
                            flex: 1,
                            height: `${Math.max(12, Math.round(amp * 100))}%`,
                            background: "#78b6a0",
                            borderRadius: 1,
                          }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Track 2: Zoom & Layout segments */}
            <div style={{ position: "relative", height: 32, marginTop: 8 }}>
              {project?.zooms.map((z) => {
                const left = (z.startMs / 1000) * pxPerSec;
                const width = Math.max(28, ((z.endMs - z.startMs) / 1000) * pxPerSec);
                return (
                  <div
                    key={z.id}
                    data-no-seek="true"
                    title={`缩放 ${z.level}× (双击删除)`}
                    onDoubleClick={() => removeZoom(z.id)}
                    style={{
                      position: "absolute",
                      left,
                      width,
                      height: 24,
                      borderRadius: "var(--al-r-control)",
                      background: "#294238",
                      border: "1px solid #78b6a0",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      padding: "0 8px",
                      fontSize: 12,
                      color: "#c8eadc",
                      cursor: "pointer",
                    }}
                  >
                    <span>缩放 {z.level.toFixed(2)}×</span>
                  </div>
                );
              })}

              {project?.layouts.map((l) => {
                const left = (l.startMs / 1000) * pxPerSec;
                const width = Math.max(28, ((l.endMs - l.startMs) / 1000) * pxPerSec);
                return (
                  <div
                    key={l.id}
                    data-no-seek="true"
                    title={`布局：${l.type} (双击删除)`}
                    onDoubleClick={() => removeLayout(l.id)}
                    style={{
                      position: "absolute",
                      left,
                      top: 28,
                      width,
                      height: 22,
                      borderRadius: "var(--al-r-control)",
                      background: "#463b28",
                      border: "1px solid #b99962",
                      display: "flex",
                      alignItems: "center",
                      padding: "0 8px",
                      fontSize: 12,
                      color: "#f3ddba",
                      cursor: "pointer",
                    }}
                  >
                    布局: {l.type}
                  </div>
                );
              })}
            </div>

            {/* Red Playhead */}
            <div
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: (currentMs / 1000) * pxPerSec,
                width: 2,
                background: "var(--accent)",
                pointerEvents: "none",
                zIndex: 20,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: -5,
                  width: 12,
                  height: 12,
                  borderRadius: "2px 2px 6px 6px",
                  background: "var(--accent)",
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
