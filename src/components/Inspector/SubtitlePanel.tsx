import React, { useState } from "react";
import { AlertTriangle, Download, Sparkles } from "lucide-react";
import { useStudioStore } from "../../store/useStudioStore";
import type { SubtitleLanguageMode, SubtitleStyleId } from "../../types/project";
import { IonBadge } from "../IonBadge";

export const SubtitlePanel: React.FC = () => {
  const {
    project,
    enginePort,
    updateSubtitleSettings,
    updateSubtitles,
    subtitleDiagnostics,
    setSubtitleDiagnostics,
    setPauseProposals,
    setCurrentMs,
    setToast,
  } = useStudioStore();
  const [busy, setBusy] = useState(false);
  const [alignScript, setAlignScript] = useState(true);

  if (!project) return null;
  const sub = project.subtitleSettings;

  const generateSubs = async () => {
    setBusy(true);
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/subtitles/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, alignTeleprompter: alignScript }),
      }).then((r) => r.json());
      if (res.ok) {
        updateSubtitles(res.cues || []);
        setSubtitleDiagnostics(res.diagnostics || []);
        if (res.retakeProposals?.length) setPauseProposals(res.retakeProposals);
        setToast(`已生成 ${res.cues?.length || 0} 条本地字幕`);
      } else {
        setToast(res.error || "识别失败");
      }
    } catch (e) {
      setToast("识别失败：" + String(e));
    } finally {
      setBusy(false);
    }
  };

  const exportSrt = async () => {
    const savePath = window.aliangAPI
      ? await window.aliangAPI.pickSavePath(`${project.name}.srt`, [{ name: "SRT 字幕", extensions: ["srt"] }])
      : undefined;
    const res = await fetch(`http://127.0.0.1:${enginePort}/api/subtitles/export-srt`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project, outPath: savePath }),
    }).then((r) => r.json());
    if (res.ok) setToast(`SRT 已导出：${res.path}`);
  };

  return (
    <div className="panel-scroll" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="al-settings-row">
        <IonBadge id="document-text" variant="soft" />
        <div className="al-settings-copy">
          <strong>显示字幕</strong>
          <small>在画布与导出视频中渲染字幕</small>
        </div>
        <button role="switch" aria-checked={sub.enabled} className={`pill-toggle ${sub.enabled ? "on" : ""}`} onClick={() => updateSubtitleSettings({ enabled: !sub.enabled })} />
      </div>

      <div className="al-settings-row">
        <IonBadge id="reader" variant="soft" />
        <div className="al-settings-copy">
          <strong>提词稿强对齐</strong>
          <small>用提词器文字替换错别字，保留精准时间</small>
        </div>
        <button role="switch" aria-checked={alignScript} className={`pill-toggle ${alignScript ? "on" : ""}`} onClick={() => setAlignScript(!alignScript)} />
      </div>

      <div style={{ display: "flex", gap: 4 }}>
        <button className="btn-primary" style={{ flex: 1 }} onClick={generateSubs} disabled={busy}>
          <Sparkles size={13} />
          <span>{busy ? "本地 Whisper 识别中…" : "本地生成 / 对齐字幕"}</span>
        </button>
        <button className="btn-ghost" onClick={exportSrt} disabled={!project.subtitles.length} title="导出 SRT">
          <Download size={13} />
          <span>SRT</span>
        </button>
      </div>

      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>字幕样式</div>
      <div className="seg-group">
        {([
          ["classic", "经典"],
          ["outline", "描边"],
          ["card", "卡片"],
        ] as [SubtitleStyleId, string][]).map(([id, lbl]) => (
          <button key={id} className={`seg-btn ${sub.styleId === id ? "active" : ""}`} onClick={() => updateSubtitleSettings({ styleId: id })}>
            {lbl}
          </button>
        ))}
      </div>

      <div className="seg-group">
        {([
          ["zh", "中文"],
          ["en", "英文"],
          ["bilingual", "双语"],
        ] as [SubtitleLanguageMode, string][]).map(([id, lbl]) => (
          <button key={id} className={`seg-btn ${sub.burnLanguage === id ? "active" : ""}`} onClick={() => updateSubtitleSettings({ burnLanguage: id })}>
            {lbl}
          </button>
        ))}
      </div>

      <div className="slider-pill">
        <span>字体大小</span>
        <input type="range" className="studio-slider" min={80} max={150} value={Math.round(sub.fontScale * 100)} onChange={(e) => updateSubtitleSettings({ fontScale: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{sub.fontScale.toFixed(2)}×</span>
      </div>

      <div className="slider-pill">
        <span>底色浓度</span>
        <input type="range" className="studio-slider" min={0} max={85} value={Math.round(sub.boxOpacity * 100)} onChange={(e) => updateSubtitleSettings({ boxOpacity: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{Math.round(sub.boxOpacity * 100)}%</span>
      </div>

      <div className="al-settings-row">
        <IonBadge id="cut" variant="soft" />
        <div className="al-settings-copy">
          <strong>显示章节进度条</strong>
          <small>在画面底部展示当前口播章节进度</small>
        </div>
        <button role="switch" aria-checked={sub.chapterProgressEnabled} className={`pill-toggle ${sub.chapterProgressEnabled ? "on" : ""}`} onClick={() => updateSubtitleSettings({ chapterProgressEnabled: !sub.chapterProgressEnabled })} />
      </div>

      {subtitleDiagnostics.length > 0 && (
        <div style={{ background: "var(--al-accent-soft)", border: "1px solid var(--al-accent-border)", borderRadius: "var(--al-r-control)", padding: 8 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text-primary)", fontWeight: 600 }}>
            <AlertTriangle size={13} />
            <span>发现 {subtitleDiagnostics.length} 条可校对字幕</span>
          </div>
        </div>
      )}

      <div className="section-divider" />

      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>字幕列表 ({project.subtitles.length})</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {project.subtitles.map((cue, idx) => (
          <div
            key={cue.id}
            style={{
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--al-r-control)",
              padding: 8,
              display: "flex",
              flexDirection: "column",
              gap: 4,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <button
                className="tabular-nums"
                style={{ fontSize: 12, color: "var(--success)" }}
                onClick={() => setCurrentMs(cue.startMs)}
              >
                {(cue.startMs / 1000).toFixed(2)}s - {(cue.endMs / 1000).toFixed(2)}s
              </button>
              <button
                style={{ fontSize: 12, color: "var(--text-muted)" }}
                onClick={() => updateSubtitles(project.subtitles.filter((x) => x.id !== cue.id))}
              >
                删除
              </button>
            </div>
            <input
              className="studio-input"
              value={cue.text}
              onChange={(e) => {
                const next = [...project.subtitles];
                next[idx] = { ...cue, text: e.target.value };
                updateSubtitles(next);
              }}
            />
            {sub.burnLanguage !== "zh" && (
              <input
                className="studio-input"
                placeholder="英文译文..."
                value={cue.textEn || ""}
                onChange={(e) => {
                  const next = [...project.subtitles];
                  next[idx] = { ...cue, textEn: e.target.value };
                  updateSubtitles(next);
                }}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
