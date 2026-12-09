import React, { useState } from "react";
import { Check, EyeOff, Plus, Scissors, Sparkles, Type } from "lucide-react";
import { useStudioStore } from "../../store/useStudioStore";
import { IonBadge } from "../IonBadge";

export const AiPanel: React.FC = () => {
  const {
    project,
    enginePort,
    currentMs,
    pauseProposals,
    setPauseProposals,
    loadProjectState,
    addOverlay,
    removeOverlay,
    addRedaction,
    removeRedaction,
    updateChapters,
    setToast,
  } = useStudioStore();
  const [scanning, setScanning] = useState(false);

  if (!project) return null;

  const scanPauses = async () => {
    setScanning(true);
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/analyze/pauses`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, thresholdMs: 1400, keepPadMs: 360 }),
      }).then((r) => r.json());
      if (res.ok) {
        setPauseProposals(res.cuts || []);
        setToast(res.cuts?.length ? `找到 ${res.cuts.length} 处停顿/空档` : "没有超过 1.4 秒的长停顿");
      }
    } catch (e) {
      setToast("分析失败：" + String(e));
    } finally {
      setScanning(false);
    }
  };

  const applyCuts = async () => {
    const res = await fetch(`http://127.0.0.1:${enginePort}/api/analyze/apply-cuts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ project, cuts: pauseProposals }),
    }).then((r) => r.json());
    if (res.ok && res.project) {
      loadProjectState(res.project);
      setPauseProposals([]);
      setToast("已应用剪辑并同步更新片段");
    }
  };

  return (
    <div className="panel-scroll" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="al-settings-row">
        <IonBadge id="sparkles" variant="soft" />
        <div className="al-settings-copy">
          <strong>AI 智能去停顿 / 口误重说</strong>
          <small>自动分析波形与动作空档</small>
        </div>
      </div>

      <button className="btn-primary" onClick={scanPauses} disabled={scanning}>
        <Scissors size={13} />
        <span>{scanning ? "正在分析波形与动作…" : "扫描长停顿与操作空档"}</span>
      </button>

      {pauseProposals.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          {pauseProposals.map((item, idx) => (
            <label
              key={item.id}
              style={{
                display: "flex",
                alignItems: "flex-start",
                gap: 8,
                background: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "var(--al-r-control)",
                padding: 8,
                cursor: "pointer",
              }}
            >
              <input
                type="checkbox"
                checked={item.checked}
                onChange={(e) => {
                  const next = [...pauseProposals];
                  next[idx] = { ...item, checked: e.target.checked };
                  setPauseProposals(next);
                }}
              />
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 12, fontWeight: 600 }}>
                  {(item.startMs / 1000).toFixed(1)}s - {(item.endMs / 1000).toFixed(1)}s（省 {(item.savedMs / 1000).toFixed(1)}s）
                </div>
                <div className="ctrl-sub">{item.reason}</div>
              </div>
            </label>
          ))}
          <button className="btn-primary" onClick={applyCuts}>
            <Check size={13} />
            <span>确认剪掉已选区间</span>
          </button>
        </div>
      )}

      <div className="section-divider" />

      <div className="al-settings-row">
        <IonBadge id="images" variant="soft" />
        <div className="al-settings-copy">
          <strong>画面元素与打码</strong>
          <small>在当前播放头插入标题贴图或局部马赛克</small>
        </div>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        <button
          className="btn-ghost"
          style={{ flex: 1 }}
          onClick={() => {
            addOverlay({
              id: `ov_${Date.now().toString(36)}`,
              kind: "text",
              layer: "float",
              startMs: Math.round(currentMs),
              endMs: Math.round(currentMs + 3000),
              text: "重点提示标题",
              template: "title",
              frame: { x: 0.5, y: 0.14, fontSize: 0.048 },
              opacity: 1,
              enterStyle: "pop",
              exitStyle: "fade",
            });
            setToast("已在当前时间点添加文字贴图");
          }}
        >
          <Type size={13} />
          <span>加标题贴图</span>
        </button>

        <button
          className="btn-ghost"
          style={{ flex: 1 }}
          onClick={() => {
            addRedaction({
              id: `red_${Date.now().toString(36)}`,
              startMs: Math.round(currentMs),
              endMs: Math.round(currentMs + 4000),
              region: { x: 0.62, y: 0.08, width: 0.28, height: 0.1 },
              style: "pixelate",
              reason: "遮盖敏感信息",
            });
            setToast("已添加固定打码遮罩");
          }}
        >
          <EyeOff size={13} />
          <span>加局部打码</span>
        </button>
      </div>

      {project.overlays.map((ov) => (
        <div key={ov.id} className="ctrl-row" style={{ background: "var(--bg-elevated)", padding: "4px 8px", borderRadius: "var(--al-r-control)" }}>
          <input
            className="studio-input"
            style={{ flex: 1 }}
            value={ov.text || "图片贴图"}
            onChange={(e) => {
              useStudioStore.getState().mutateProject((d) => {
                const target = d.overlays.find((x) => x.id === ov.id);
                if (target) target.text = e.target.value;
              });
            }}
          />
          <button style={{ color: "var(--text-muted)", fontSize: 12 }} onClick={() => removeOverlay(ov.id)}>删</button>
        </div>
      ))}

      {project.redactions.map((red) => (
        <div key={red.id} className="ctrl-row" style={{ background: "var(--bg-elevated)", padding: "4px 8px", borderRadius: "var(--al-r-control)" }}>
          <span style={{ fontSize: 12 }}>打码 {(red.startMs / 1000).toFixed(1)}s-{(red.endMs / 1000).toFixed(1)}s</span>
          <button style={{ color: "var(--text-muted)", fontSize: 12 }} onClick={() => removeRedaction(red.id)}>删</button>
        </div>
      ))}

      <div className="section-divider" />

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>章节进度条 ({project.chapters.length})</span>
        <button
          className="btn-ghost"
          style={{ height: 24, fontSize: 12 }}
          onClick={() => {
            updateChapters([
              ...project.chapters,
              { id: `ch_${Date.now().toString(36)}`, startMs: Math.round(currentMs), title: `章节 ${project.chapters.length + 1}` },
            ].sort((a, b) => a.startMs - b.startMs));
          }}
        >
          <Plus size={12} /> 加章节
        </button>
      </div>

      {project.chapters.map((ch, idx) => (
        <div key={ch.id} className="ctrl-row" style={{ background: "var(--bg-elevated)", padding: "4px 8px", borderRadius: "var(--al-r-control)" }}>
          <span className="tabular-nums" style={{ fontSize: 12, color: "var(--success)" }}>{(ch.startMs / 1000).toFixed(1)}s</span>
          <input
            className="studio-input"
            style={{ flex: 1 }}
            value={ch.title}
            onChange={(e) => {
              const next = [...project.chapters];
              next[idx] = { ...ch, title: e.target.value };
              updateChapters(next);
            }}
          />
          <button style={{ color: "var(--text-muted)", fontSize: 12 }} onClick={() => updateChapters(project.chapters.filter((x) => x.id !== ch.id))}>删</button>
        </div>
      ))}

      <div className="ctrl-sub" style={{ display: "flex", alignItems: "center", gap: 4 }}>
        <Sparkles size={12} /> 所有调整均可按 ⌘Z 撤销并直接无水印导出
      </div>
    </div>
  );
};
