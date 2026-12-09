import React, { useEffect, useState } from "react";
import { Network, Pause, Play, ScrollText, Square, X } from "lucide-react";

export const RecorderBarView: React.FC = () => {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [stopping, setStopping] = useState(false);
  const [paused, setPaused] = useState(false);
  const [level, setLevel] = useState(0);
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!window.aliangAPI) return;
    const apply = (st: Record<string, unknown>) => {
      if (typeof st.elapsedMs === "number") setElapsedMs(st.elapsedMs);
      if (typeof st.paused === "boolean") setPaused(st.paused);
      if (typeof st.stopping === "boolean") setStopping(st.stopping);
      if (typeof st.micLevel === "number") setLevel(st.micLevel);
      if (typeof st.cameraPreview === "string") setPreview(st.cameraPreview);
      if (st.error) setError(String(st.error));
    };
    void window.aliangAPI.getRecordingStatus?.().then(apply).catch(() => {});
    return window.aliangAPI.onRecordingTick(apply);
  }, []);

  const sec = elapsedMs / 1000;
  const fmt = `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  const stop = async (discard: boolean) => {
    if (!window.aliangAPI) return;
    setStopping(true); setError("");
    try {
      const result = await (discard ? window.aliangAPI.cancelRecording() : window.aliangAPI.stopRecording());
      if (!result.ok) { setError(String(result.error || "写盘失败")); setStopping(false); }
    } catch (e) { setError(String(e)); setStopping(false); }
  };

  return (
    <div
      className="drag-region recorder-bar al-glass-liquid al-on-glass"
      style={{
        width: "100vw",
        height: "100vh",
        borderRadius: "var(--al-r-panel)",
        border: "1px solid var(--al-glass-border)",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        padding: "0 14px",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        {preview && <img src={preview} alt="摄像头实时预览" style={{ width: 78, height: 58, objectFit: "cover", borderRadius: 5 }} />}
        <span className="record-light" style={paused ? { animation: "none", opacity: 0.4 } : undefined} />
        <span className="tabular-nums" style={{ fontWeight: 600, fontSize: 14 }}>{fmt}</span>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", maxWidth: 145 }} aria-live="polite">
          <div>{error || (stopping ? "正在封装写盘…" : paused ? "已暂停" : "防穿帮录制中")}</div>
          <meter aria-label="麦克风实时音量" min={0} max={1} value={Math.min(1, Math.max(0, level))} style={{ width: 100, height: 13 }} />
        </div>
      </div>

      <div className="no-drag" style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <button className="btn-ghost" disabled={stopping || pending || !!error || window.aliangAPI?.platform === "win32"} title="暂停/继续 · ⌘⇧P" aria-label={paused ? "继续录制" : "暂停录制"} onClick={async () => {
          setPending(true);
          try { const r = await window.aliangAPI?.pauseRecording(); if (r?.ok) setPaused(!paused); else setError(String(r?.error || "暂停失败")); }
          catch (e) { setError(String(e)); } finally { setPending(false); }
        }}>{paused ? <Play size={14} /> : <Pause size={14} />}</button>
        <button className="btn-ghost" disabled={stopping || pending} title="放弃本次录制，不创建工程 · ⌘⇧Esc" aria-label="放弃重录" onClick={() => void stop(true)}><X size={14} /></button>
        <button
          className="btn-ghost"
          style={{ height: 30, padding: "0 8px" }}
          onClick={() => void window.aliangAPI?.toggleTeleprompter()}
          title="显示/隐藏提词器"
          aria-label="显示/隐藏提词器"
        >
          <ScrollText size={13} />
        </button>
        <button
          className="btn-ghost"
          style={{ height: 30, padding: "0 8px" }}
          onClick={() => void window.aliangAPI?.launchWhiteboardPrompter?.({ stealth: true, mode: "timeline", layout: "horizontal" })}
          title="唤起手写白板隐身时间线提词"
          aria-label="唤起手写白板隐身提词"
        >
          <Network size={13} />
        </button>

        <button
          className="btn-primary"
          disabled={stopping || pending || !!error}
          style={{ height: 30, background: "var(--al-status-err)", color: "#FFFFFF", padding: "0 10px" }}
          onClick={() => void stop(false)}
        >
          <Square size={10} fill="currentColor" />
          <span>{stopping ? "写盘中…" : "停止"}</span>
        </button>
      </div>
    </div>
  );
};
