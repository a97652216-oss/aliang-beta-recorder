import React from "react";
import { useStudioStore } from "../../store/useStudioStore";
import type { AspectRatio, BackdropMode, TransitionStyle } from "../../types/project";
import { IonBadge } from "../IonBadge";

const ASPECTS: AspectRatio[] = ["16:9", "9:16", "1:1", "4:3", "4:5"];
const WALLPAPER_OPTIONS = [
  { id: "aurora-night", label: "极光深蓝" },
  { id: "cobalt-mist", label: "钴蓝科技" },
  { id: "obsidian-gold", label: "黑金质感" },
  { id: "emerald-studio", label: "深邃祖母绿" },
  { id: "sunset-amber", label: "落日琥珀" },
];

export const ScreenPanel: React.FC = () => {
  const { project, updateScreen } = useStudioStore();
  if (!project) return null;
  const s = project.screen;

  return (
    <div className="panel-scroll" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>画幅比例</div>
      <div className="seg-group">
        {ASPECTS.map((a) => (
          <button key={a} className={`seg-btn ${s.canvasAspect === a ? "active" : ""}`} onClick={() => updateScreen({ canvasAspect: a })}>
            {a}
          </button>
        ))}
      </div>

      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>背景样式</div>
      <div className="seg-group">
        {([
          ["none", "无"],
          ["gradient", "渐变"],
          ["wallpaper", "壁纸"],
          ["color", "纯色"],
        ] as [BackdropMode, string][]).map(([id, label]) => (
          <button key={id} className={`seg-btn ${s.backdropMode === id ? "active" : ""}`} onClick={() => updateScreen({ backdropMode: id })}>
            {label}
          </button>
        ))}
      </div>

      {s.backdropMode === "wallpaper" && (
        <select className="studio-select" value={s.wallpaperId} onChange={(e) => updateScreen({ wallpaperId: e.target.value })}>
          {WALLPAPER_OPTIONS.map((w) => (
            <option key={w.id} value={w.id}>{w.label}</option>
          ))}
        </select>
      )}

      {s.backdropMode === "color" && (
        <div className="ctrl-row">
          <span className="ctrl-label">纯色背景</span>
          <input type="color" value={s.backdropColor} onChange={(e) => updateScreen({ backdropColor: e.target.value })} />
        </div>
      )}

      {s.backdropMode === "gradient" && (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className="ctrl-sub">渐变起止色</span>
          <input
            type="color"
            value={s.backdropGradient.stops[0]?.color || "#0b1120"}
            onChange={(e) => {
              const stops = [...s.backdropGradient.stops];
              stops[0] = { at: 0, color: e.target.value };
              updateScreen({ backdropGradient: { ...s.backdropGradient, stops } });
            }}
          />
          <input
            type="color"
            value={s.backdropGradient.stops[s.backdropGradient.stops.length - 1]?.color || "#1e1b4b"}
            onChange={(e) => {
              const stops = [...s.backdropGradient.stops];
              stops[stops.length - 1] = { at: 1, color: e.target.value };
              updateScreen({ backdropGradient: { ...s.backdropGradient, stops } });
            }}
          />
        </div>
      )}

      <div className="slider-pill">
        <span>画面留白</span>
        <input type="range" className="studio-slider" min={0} max={20} value={Math.round(s.canvasPadding * 100)} onChange={(e) => updateScreen({ canvasPadding: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{Math.round(s.canvasPadding * 100)}%</span>
      </div>

      <div className="slider-pill">
        <span>画面圆角</span>
        <input type="range" className="studio-slider" min={0} max={48} value={s.screenRadius} onChange={(e) => updateScreen({ screenRadius: Number(e.target.value) })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{s.screenRadius}px</span>
      </div>

      <div className="slider-pill">
        <span>阴影强度</span>
        <input type="range" className="studio-slider" min={0} max={100} value={Math.round(s.shadowOpacity * 100)} onChange={(e) => updateScreen({ shadowOpacity: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{Math.round(s.shadowOpacity * 100)}%</span>
      </div>

      <div className="slider-pill">
        <span>缩放模糊</span>
        <input type="range" className="studio-slider" min={0} max={100} value={Math.round(s.zoomBlurStrength * 100)} onChange={(e) => updateScreen({ zoomBlurStrength: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{Math.round(s.zoomBlurStrength * 100)}%</span>
      </div>

      <div className="al-settings-row">
        <IonBadge id="layers" variant="soft" />
        <div className="al-settings-copy">
          <strong>剪切点过渡</strong>
          <small>片段衔接处的画面转场效果</small>
        </div>
        <select className="studio-select" value={s.transitionStyle} onChange={(e) => updateScreen({ transitionStyle: e.target.value as TransitionStyle })}>
          <option value="none">无过渡</option>
          <option value="dissolve">叠化 (Dissolve)</option>
          <option value="softPush">轻推 (Soft Push)</option>
        </select>
      </div>

      <div className="al-settings-row">
        <IonBadge id="brush" variant="soft" />
        <div className="al-settings-copy">
          <strong>角落水印（可选）</strong>
          <small>默认关闭，完全开源免费无强制水印</small>
        </div>
        <button role="switch" aria-checked={s.watermarkEnabled} className={`pill-toggle ${s.watermarkEnabled ? "on" : ""}`} onClick={() => updateScreen({ watermarkEnabled: !s.watermarkEnabled })} />
      </div>

      {s.watermarkEnabled && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <input className="studio-input" value={s.watermarkText} placeholder="输入水印文字" onChange={(e) => updateScreen({ watermarkText: e.target.value })} />
          <select className="studio-select" value={s.watermarkPosition} onChange={(e) => updateScreen({ watermarkPosition: e.target.value as typeof s.watermarkPosition })}>
            <option value="bottom-right">右下角</option>
            <option value="bottom-left">左下角</option>
            <option value="top-right">右上角</option>
            <option value="top-left">左上角</option>
          </select>
        </div>
      )}
    </div>
  );
};
