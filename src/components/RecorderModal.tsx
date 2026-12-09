import React, { useEffect, useRef, useState } from "react";
import { FileText, Monitor, Network, Radio, ScrollText, ShieldCheck, Sparkles, Upload, X } from "lucide-react";
import type { CaptureDeviceItem, CaptureSourceItem, WhiteboardStatusInfo, WhiteboardTimelineLayout } from "../types/electron";
import { useStudioStore } from "../store/useStudioStore";
import { IonBadge } from "./IonBadge";
import { StudioMark } from "./StudioMark";

export const RecorderModal: React.FC = () => {
  const {
    project,
    enginePort,
    showRecorderModal,
    setShowRecorderModal,
    loadProjectState,
    setToast,
  } = useStudioStore();

  const [sources, setSources] = useState<CaptureSourceItem[]>([]);
  const [cameras, setCameras] = useState<CaptureDeviceItem[]>([]);
  const [mics, setMics] = useState<CaptureDeviceItem[]>([]);
  const [selectedSourceId, setSelectedSourceId] = useState("");
  const [selectedSourceKind, setSelectedSourceKind] = useState<"display" | "window">("display");
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [selectedMicId, setSelectedMicId] = useState<string>("");
  const [systemAudio, setSystemAudio] = useState(true);
  const [voiceOnly, setVoiceOnly] = useState(false);
  const [appendToCurrent, setAppendToCurrent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [permissions, setPermissions] = useState<Record<string, unknown>>({});
  const [maxWidth, setMaxWidth] = useState(3840);
  const [cameraPreview, setCameraPreview] = useState(false);
  const [excludeWhiteboard, setExcludeWhiteboard] = useState(true);
  const [whiteboardLayout, setWhiteboardLayout] = useState<WhiteboardTimelineLayout>("horizontal");
  const [whiteboardStatus, setWhiteboardStatus] = useState<WhiteboardStatusInfo | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownToken = useRef(0);

  useEffect(() => {
    if (!showRecorderModal) countdownToken.current += 1;
  }, [showRecorderModal]);

  useEffect(() => {
    if (!showRecorderModal || !window.aliangAPI) return;
    void (async () => {
      const [sRes, dRes, pRes, wbRes] = await Promise.all([
        window.aliangAPI!.listSources(),
        window.aliangAPI!.listDevices(),
        window.aliangAPI!.getPermissions(),
        window.aliangAPI!.getWhiteboardStatus ? window.aliangAPI!.getWhiteboardStatus() : Promise.resolve(null),
      ]);
      setPermissions(pRes);
      if (wbRes) setWhiteboardStatus(wbRes);
      const srcs = sRes.sources || [];
      setSources(srcs);
      if (srcs.length) {
        setSelectedSourceId(srcs[0].id);
        setSelectedSourceKind(srcs[0].kind);
      }
      setCameras(dRes.cameras || []);
      setMics(dRes.microphones || []);
      if (dRes.cameras?.length) setSelectedCameraId(dRes.cameras[0].id);
      if (dRes.microphones?.length) setSelectedMicId(dRes.microphones[0].id);
    })().catch((e) => setToast(`读取录制设备失败：${String(e)}`));
    const refresh = () => { void window.aliangAPI?.getPermissions().then(setPermissions); };
    window.addEventListener("focus", refresh);
    return () => { window.removeEventListener("focus", refresh); countdownToken.current += 1; };
  }, [showRecorderModal]);

  if (!showRecorderModal) return null;

  const startRecord = async () => {
    if (!window.aliangAPI) {
      setToast("浏览器预览模式无法调用原生屏幕采集，请使用桌面版运行");
      return;
    }
    setBusy(true);
    const token = ++countdownToken.current;
    try {
      for (let n = 3; n > 0; n--) {
        if (token !== countdownToken.current) return;
        setCountdown(n);
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      if (token !== countdownToken.current) return;
      setCountdown(null);
      const res = await window.aliangAPI.startRecording({
        sourceKind: selectedSourceKind,
        sourceId: selectedSourceId || "1",
        fps: 60,
        maxWidth,
        cameraPreview,
        systemAudio,
        micId: selectedMicId || null,
        cameraId: selectedCameraId || null,
        voiceOnly,
        projectId: appendToCurrent && project ? project.id : null,
        teleprompterText: project?.teleprompter.text || "",
        excludeWhiteboard,
      });
      if (res.ok) {
        setShowRecorderModal(false);
        setToast("正在录制中（悬浮条与提词器均已开启防穿帮隐身）");
      } else {
        setToast(String(res.error || "启动录制失败"));
      }
    } catch (e) {
      setToast(`启动录制失败：${String(e)}`);
    } finally {
      setCountdown(null);
      setBusy(false);
    }
  };

  const importVideo = async () => {
    if (!window.aliangAPI) return;
    const f = await window.aliangAPI.pickOpenFile([{ name: "视频文件", extensions: ["mp4", "mov", "m4v"] }]);
    if (!f) return;
    setBusy(true);
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/projects/import-video`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ videoPath: f }),
      }).then((r) => r.json());
      if (res.ok) {
        loadProjectState(res.project);
        setShowRecorderModal(false);
        setToast("已导入视频到工程");
      }
    } finally {
      setBusy(false);
    }
  };

  const buildWhiteboardPayload = () => ({
    title: project?.name || "录制提词时间线",
    outlineText: project?.teleprompter.text || "",
    chapters: project?.chapters?.map((c) => ({ title: c.title, startMs: c.startMs })) || [],
    stealth: excludeWhiteboard,
    mode: "timeline" as const,
    layout: whiteboardLayout,
  });

  const handleLaunchWhiteboard = async () => {
    if (!window.aliangAPI?.launchWhiteboardPrompter) {
      setToast("浏览器预览模式无法唤起本地手写白板，请在桌面版使用");
      return;
    }
    const res = await window.aliangAPI.launchWhiteboardPrompter(buildWhiteboardPayload());
    if (res.ok) {
      const dirText = whiteboardLayout === "vertical" ? "纵向" : "横向";
      setToast(`已后台唤起手写白板（隐身${dirText}时间线模式），大纲已写入 ~/.cloverboard/inbox.json`);
    } else {
      setToast(String(res.error || "唤起手写白板失败"));
    }
  };

  const handleExportOutline = async () => {
    if (!window.aliangAPI?.exportWhiteboardOutline) {
      setToast("浏览器预览模式无法导出大纲文件，请在桌面版使用");
      return;
    }
    const res = await window.aliangAPI.exportWhiteboardOutline(buildWhiteboardPayload());
    if (res.ok) {
      setToast(`已导出时间线框架大纲至 ~/.cloverboard/inbox.json 并复制到剪贴板（${String(res.charCount || 0)} 字）`);
    }
  };

  const loadDemo = async () => {
    setBusy(true);
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/projects/demo`, { method: "POST" }).then((r) => r.json());
      if (res.ok) {
        loadProjectState(res.project);
        setShowRecorderModal(false);
        setToast("已加载示例工程");
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => { if (!busy) setShowRecorderModal(false); }}>
      <div className="modal-card recorder-modal al-floating al-on-glass" role="dialog" aria-modal="true" aria-labelledby="recorder-title" onClick={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="ctrl-row">
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <StudioMark size={40} />
            <div><strong id="recorder-title" style={{ fontSize: 20 }}>新建录制 / 导入素材</strong><div className="ctrl-sub">选择画面与声音，开始你的下一段表达。</div></div>
          </div>
          <button className="btn-ghost" disabled={busy} aria-label="关闭录制设置" style={{ width: 28, height: 28, padding: 0 }} onClick={() => setShowRecorderModal(false)}>
            <X size={14} />
          </button>
        </div>

        <div aria-label="录制权限体检" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
          {[["screenRecording", "屏幕录制"], ["accessibility", "辅助功能"], ["camera", "摄像头"], ["microphone", "麦克风"]].map(([key, label]) => {
            const granted = permissions[key] === true || permissions[key] === "authorized";
            return <div key={key} style={{ padding: "4px 8px", background: "var(--bg-elevated)", borderRadius: "var(--al-r-control)", fontSize: 12 }}>
              {label} · {granted ? "已授权" : permissions[key] === undefined ? "检查中" : "未授权"}
              {!granted && window.aliangAPI?.platform === "darwin" && <button className="btn-ghost" style={{ padding: "0 4px", fontSize: 12 }} onClick={async () => {
                await window.aliangAPI?.openPrivacySettings(key);
                const next = await window.aliangAPI?.getPermissions();
                if (next) setPermissions(next);
              }}>前往设置</button>}
            </div>;
          })}
          <div className="ctrl-sub" style={{ gridColumn: "1 / -1" }}>辅助功能用于记录鼠标与快捷键；授权屏幕录制后可能需要重启应用。
            <button className="btn-ghost" onClick={() => void window.aliangAPI?.getPermissions().then(setPermissions)}>重新检查</button>
          </div>
        </div>

        {!voiceOnly && <label className="ctrl-row"><span className="ctrl-label">录制分辨率</span>
          <select aria-label="录制分辨率" className="studio-select" value={maxWidth} disabled={busy} onChange={(e) => setMaxWidth(Number(e.target.value))}>
            <option value={1920}>1080p · 最宽 1920px</option><option value={2560}>2K · 最宽 2560px</option><option value={3840}>4K 原生 · 最宽 3840px</option>
          </select>
        </label>}

        <div className="al-settings-row">
          <IonBadge id="volume-high" variant="soft" />
          <div className="al-settings-copy">
            <strong>仅录口播（不录屏幕）</strong>
            <small>先对着摄像头与提词器录好人声，之后再分段补录演示画面</small>
          </div>
          <button role="switch" aria-checked={voiceOnly} className={`pill-toggle ${voiceOnly ? "on" : ""}`} onClick={() => setVoiceOnly(!voiceOnly)} />
        </div>

        {selectedCameraId && <label className="ctrl-row"><span className="ctrl-label">悬浮条摄像头预览（不入镜）</span>
          <input type="checkbox" checked={cameraPreview} disabled={busy} onChange={(e) => setCameraPreview(e.target.checked)} />
        </label>}

        {!voiceOnly && (
          <div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>选择录屏窗口或显示器</div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 160, overflowY: "auto" }}>
              {sources.length === 0 ? (
                <div className="ctrl-sub">当前为非桌面宿主环境，或未检测到可录制窗口</div>
              ) : (
                sources.map((s) => {
                  const active = s.id === selectedSourceId && s.kind === selectedSourceKind;
                  return (
                    <button
                      key={`${s.kind}_${s.id}`}
                      onClick={() => {
                        setSelectedSourceId(s.id);
                        setSelectedSourceKind(s.kind);
                      }}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        padding: "8px 10px",
                        borderRadius: "var(--al-r-control)",
                        background: active ? "var(--al-accent-soft)" : "var(--bg-elevated)",
                        border: active ? "1px solid var(--al-accent-border)" : "1px solid var(--border-subtle)",
                        textAlign: "left",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                        <Monitor size={14} />
                        <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          <span style={{ fontWeight: 600 }}>{s.appName}</span>
                          <span style={{ color: "var(--text-muted)", marginLeft: 4 }}>{s.title}</span>
                        </div>
                      </div>
                      <span className="tabular-nums" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {s.width}×{s.height}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>摄像头</div>
            <select className="studio-select" style={{ width: "100%" }} value={selectedCameraId} onChange={(e) => setSelectedCameraId(e.target.value)}>
              <option value="">不录摄像头</option>
              {cameras.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
          <div>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>麦克风</div>
            <select className="studio-select" style={{ width: "100%" }} value={selectedMicId} onChange={(e) => setSelectedMicId(e.target.value)}>
              <option value="">不录麦克风</option>
              {mics.map((m) => (
                <option key={m.id} value={m.id}>{m.name}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="al-settings-row">
          <IonBadge id="musical-notes" variant="soft" />
          <div className="al-settings-copy">
            <strong>同时录制系统声音</strong>
            <small>同步采集桌面应用与浏览器音频</small>
          </div>
          <button role="switch" aria-checked={systemAudio} className={`pill-toggle ${systemAudio ? "on" : ""}`} onClick={() => setSystemAudio(!systemAudio)} />
        </div>

        {project && (
          <div className="al-settings-row">
            <IonBadge id="layers" variant="soft" />
            <div className="al-settings-copy">
              <strong>追加录制到当前工程末尾</strong>
              <small>将本次录制片段无缝接续到当前时间轴</small>
            </div>
            <button role="switch" aria-checked={appendToCurrent} className={`pill-toggle ${appendToCurrent ? "on" : ""}`} onClick={() => setAppendToCurrent(!appendToCurrent)} />
          </div>
        )}

        <div
          aria-label="手写白板思维导图提词（隐身）"
          style={{
            background: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
            borderRadius: "var(--al-r-control)",
            padding: "10px 12px",
            display: "flex",
            flexDirection: "column",
            gap: 8,
          }}
        >
          <div className="ctrl-row">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <IonBadge id="git-network" variant="soft" />
              <span className="ctrl-label" style={{ fontWeight: 600 }}>手写白板思维导图提词（隐身）</span>
            </div>
            <span style={{ fontSize: 12, color: whiteboardStatus?.installed ? "var(--success)" : "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 4 }}>
              <ShieldCheck size={12} />
              {whiteboardStatus?.installed
                ? `已检测到 ${whiteboardStatus.appName}${whiteboardStatus.version ? ` v${whiteboardStatus.version}` : ""}`
                : "未检测到 /Applications/手写白板.app"}
            </span>
          </div>
          <div className="ctrl-sub">
            录屏时通过原生窗口排除机制自动隐身；导出大纲统一写入 ~/.cloverboard/inbox.json，保留【钩子】【痛点】【核心】【案例】【结尾】框架逻辑词结构并静默唤起时间线提词。
          </div>
          <label className="ctrl-row">
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>时间线叙事方向</span>
            <select
              aria-label="白板时间线方向"
              className="studio-select"
              value={whiteboardLayout}
              disabled={busy}
              onChange={(e) => setWhiteboardLayout(e.target.value === "vertical" ? "vertical" : "horizontal")}
            >
              <option value="horizontal">横向时间线（horizontal）</option>
              <option value="vertical">纵向时间线（vertical）</option>
            </select>
          </label>
          <div className="ctrl-row">
            <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>录屏时自动隐身排除手写白板窗口</span>
            <button
              role="switch"
              aria-label="录屏时自动隐身排除手写白板窗口"
              aria-checked={excludeWhiteboard}
              className={`pill-toggle ${excludeWhiteboard ? "on" : ""}`}
              onClick={() => setExcludeWhiteboard(!excludeWhiteboard)}
            />
          </div>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
            <button className="btn-ghost" disabled={busy} onClick={() => void handleLaunchWhiteboard()}>
              <Network size={13} />
              <span>唤起隐身白板提词</span>
            </button>
            <button className="btn-ghost" disabled={busy} onClick={() => void handleExportOutline()}>
              <FileText size={13} />
              <span>导出录制大纲</span>
            </button>
          </div>
        </div>

        <div className="section-divider" style={{ margin: "4px 0" }} />

        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 4 }}>
            <button
              className="btn-ghost"
              onClick={async () => {
                if (window.aliangAPI) {
                  await window.aliangAPI.toggleTeleprompter(true);
                  if (project) window.aliangAPI.syncTeleprompter(project.teleprompter as unknown as Record<string, unknown>);
                }
              }}
            >
              <ScrollText size={13} />
              <span>打开隐身提词器</span>
            </button>
            <button className="btn-ghost" onClick={importVideo} disabled={busy}>
              <Upload size={13} />
              <span>导入视频</span>
            </button>
            <button className="btn-ghost" onClick={loadDemo} disabled={busy}>
              <Sparkles size={13} />
              <span>示例工程</span>
            </button>
          </div>

          {countdown !== null && <button className="btn-ghost" onClick={() => { countdownToken.current += 1; setCountdown(null); }}>取消倒计时</button>}
          <button className="btn-primary" onClick={startRecord} disabled={busy || (!voiceOnly && sources.length === 0) || (voiceOnly && !selectedCameraId && !selectedMicId) || (!voiceOnly && permissions.screenRecording === false) || (!!selectedCameraId && permissions.camera !== "authorized") || (!!selectedMicId && permissions.microphone !== "authorized")}>
            <Radio size={14} color="var(--danger)" />
            <span>{countdown !== null ? `${countdown} 秒后开始…` : busy ? "启动中…" : "开始录制"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
