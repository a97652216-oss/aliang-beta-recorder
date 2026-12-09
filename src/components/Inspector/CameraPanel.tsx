import React, { useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useStudioStore } from "../../store/useStudioStore";
import type { CameraAspect, CameraSettings, LayoutType } from "../../types/project";
import { IonBadge } from "../IonBadge";

const ANCHORS: { id: Exclude<CameraSettings["anchor"], "custom">; label: string; x: number; y: number }[] = [
  { id: "top-left", label: "左上", x: 0.14, y: 0.18 },
  { id: "top-center", label: "上方", x: 0.5, y: 0.18 },
  { id: "top-right", label: "右上", x: 0.86, y: 0.18 },
  { id: "mid-left", label: "左中", x: 0.14, y: 0.5 },
  { id: "center", label: "居中", x: 0.5, y: 0.5 },
  { id: "mid-right", label: "右中", x: 0.86, y: 0.5 },
  { id: "bottom-left", label: "左下", x: 0.14, y: 0.82 },
  { id: "bottom-center", label: "下方", x: 0.5, y: 0.85 },
  { id: "bottom-right", label: "右下", x: 0.86, y: 0.82 },
];

const ASPECTS: { id: CameraAspect; label: string }[] = [
  { id: "square", label: "方形" },
  { id: "wide", label: "宽屏" },
  { id: "portrait", label: "竖屏" },
  { id: "original", label: "原始" },
];

const LAYOUTS: { id: LayoutType; label: string }[] = [
  { id: "both", label: "画面 + 摄像头" },
  { id: "screen", label: "只有画面" },
  { id: "camera", label: "只有摄像头" },
  { id: "side-by-side", label: "并排" },
];

export const CameraPanel: React.FC = () => {
  const { project, presets, applyPreset, saveCustomPreset, updateCamera, setToast } = useStudioStore();
  const [beautyOpen, setBeautyOpen] = useState(true);
  const padRef = useRef<HTMLDivElement | null>(null);

  if (!project) return null;
  const cam = project.camera;
  const curAnchorLabel =
    cam.anchor === "custom"
      ? `自定义 (${Math.round(cam.center.x * 100)}%, ${Math.round(cam.center.y * 100)}%)`
      : ANCHORS.find((a) => a.id === cam.anchor)?.label || "下方";

  const updateDragCenter = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const x = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
    const y = Math.max(0.1, Math.min(0.9, (e.clientY - rect.top) / rect.height));
    updateCamera({ anchor: "custom", center: { x: Number(x.toFixed(3)), y: Number(y.toFixed(3)) } });
  };

  return (
    <div className="panel-scroll" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {/* Style preset selector studio controls top */}
      <div style={{ display: "flex", gap: 4 }}>
        <select
          className="studio-select"
          style={{ flex: 1 }}
          value={project.screen.presetId}
          onChange={(e) => applyPreset(e.target.value)}
        >
          {presets.map((p) => (
            <option key={p.id} value={p.id}>
              样式：{p.name}
            </option>
          ))}
        </select>
        <button
          className="btn-ghost"
          style={{ height: 29, fontSize: 12 }}
          onClick={() => {
            const nm = window.prompt("输入新样式预设名称", "我的常用样式");
            if (nm?.trim()) {
              saveCustomPreset(nm.trim());
              setToast(`已保存预设「${nm.trim()}」`);
            }
          }}
        >
          存预设
        </button>
      </div>

      {/* Camera & Mirror toggles */}
      <div className="al-settings-row">
        <IonBadge id="videocam" variant="soft" />
        <div className="al-settings-copy">
          <strong>摄像头</strong>
          <small>开启或隐藏画中画人物摄像头</small>
        </div>
        <button
          role="switch"
          aria-checked={cam.enabled}
          className={`pill-toggle ${cam.enabled ? "on" : ""}`}
          onClick={() => updateCamera({ enabled: !cam.enabled })}
        />
      </div>

      <div className="al-settings-row">
        <IonBadge id="contrast" variant="soft" />
        <div className="al-settings-copy">
          <strong>水平镜像</strong>
          <small>使人像左右方向与镜子习惯一致</small>
        </div>
        <button
          role="switch"
          aria-checked={cam.mirrored}
          className={`pill-toggle ${cam.mirrored ? "on" : ""}`}
          onClick={() => updateCamera({ mirrored: !cam.mirrored })}
        />
      </div>

      {/* 3x3 Anchor Grid + Free-drag preview block studio controls */}
      <div style={{ display: "grid", gridTemplateColumns: "108px 1fr", gap: 10, alignItems: "center" }}>
        <div
          ref={padRef}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            updateDragCenter(e);
          }}
          onPointerMove={(e) => {
            if (e.buttons === 1) updateDragCenter(e);
          }}
          style={{
            position: "relative",
            width: 108,
            height: 76,
            borderRadius: "var(--al-r-control)",
            background: "var(--bg-app)",
            border: "1px solid var(--border-subtle)",
            cursor: "crosshair",
          }}
        >
          {ANCHORS.map((a) => (
            <button
              key={a.id}
              title={a.label}
              onClick={(e) => {
                e.stopPropagation();
                updateCamera({ anchor: a.id, center: { x: a.x, y: a.y } });
              }}
              style={{
                position: "absolute",
                left: `${a.x * 100}%`,
                top: `${a.y * 100}%`,
                width: 6,
                height: 6,
                transform: "translate(-50%, -50%)",
                borderRadius: "50%",
                background: cam.anchor === a.id ? "var(--accent)" : "var(--al-border-strong)",
              }}
            />
          ))}
          {/* Draggable position block */}
          <div
            style={{
              position: "absolute",
              left: `${(cam.anchor === "custom" ? cam.center.x : ANCHORS.find((a) => a.id === cam.anchor)?.x ?? 0.5) * 100}%`,
              top: `${(cam.anchor === "custom" ? cam.center.y : ANCHORS.find((a) => a.id === cam.anchor)?.y ?? 0.85) * 100}%`,
              transform: "translate(-50%, -50%)",
              width: 22,
              height: 15,
              borderRadius: "var(--al-r-control)",
              background: "var(--text-primary)",
              boxShadow: "0 2px 8px rgba(0,0,0,0.65)",
              pointerEvents: "none",
            }}
          />
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 12, color: "var(--text-muted)" }}>位置</span>
          <span style={{ fontSize: 12, fontWeight: 600 }}>{curAnchorLabel}</span>
          <span className="ctrl-sub">点选定位，或拖动色块微调</span>
        </div>
      </div>

      {/* Aspect ratio segmented tabs: 方形 / 宽屏 / 竖屏 / 原始 */}
      <div className="seg-group">
        {ASPECTS.map((asp) => (
          <button
            key={asp.id}
            className={`seg-btn ${cam.aspect === asp.id ? "active" : ""}`}
            onClick={() => updateCamera({ aspect: asp.id })}
          >
            {asp.label}
          </button>
        ))}
      </div>

      {/* Three precision sliders: 大小 / 圆角 / 缩放时大小 */}
      <div className="slider-pill">
        <span style={{ fontSize: 12 }}>大小</span>
        <input
          type="range"
          className="studio-slider"
          min={10}
          max={55}
          value={cam.sizePercent}
          onChange={(e) => updateCamera({ sizePercent: Number(e.target.value) })}
        />
        <span className="tabular-nums" style={{ textAlign: "right", color: "var(--text-secondary)" }}>
          {cam.sizePercent}%
        </span>
      </div>

      <div className="slider-pill">
        <span style={{ fontSize: 12 }}>圆角</span>
        <input
          type="range"
          className="studio-slider"
          min={0}
          max={100}
          value={cam.roundnessPercent}
          onChange={(e) => updateCamera({ roundnessPercent: Number(e.target.value) })}
        />
        <span className="tabular-nums" style={{ textAlign: "right", color: "var(--text-secondary)" }}>
          {cam.roundnessPercent}%
        </span>
      </div>

      <div className="slider-pill">
        <span style={{ fontSize: 12 }}>缩放时大小</span>
        <input
          type="range"
          className="studio-slider"
          min={30}
          max={100}
          value={cam.zoomScalePercent}
          onChange={(e) => updateCamera({ zoomScalePercent: Number(e.target.value) })}
        />
        <span className="tabular-nums" style={{ textAlign: "right", color: "var(--text-secondary)" }}>
          {cam.zoomScalePercent}%
        </span>
      </div>

      {/* Default Layout 2x2 Grid studio controls */}
      <div>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 8 }}>默认布局</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
          {LAYOUTS.map((lay) => {
            const active = cam.defaultLayout === lay.id;
            return (
              <button
                key={lay.id}
                onClick={() => updateCamera({ defaultLayout: lay.id })}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 4,
                  padding: "10px 8px",
                  borderRadius: "var(--al-r-control)",
                  background: active ? "var(--al-accent-soft)" : "var(--bg-elevated)",
                  border: active ? "1px solid var(--al-accent-border)" : "1px solid var(--border-subtle)",
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                }}
              >
                <LayoutThumb type={lay.id} active={active} />
                <span style={{ fontSize: 12, fontWeight: active ? 600 : 500 }}>{lay.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="section-divider" />

      {/* Camera Automation toggles */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 4 }}>自动</div>

        <div className="al-settings-row">
          <IonBadge id="eye" variant="soft" />
          <div className="al-settings-copy">
            <strong>避开点击位置</strong>
            <small>点击被摄像头遮挡的位置时，暂时只显示画面</small>
          </div>
          <button
            role="switch"
            aria-checked={cam.hideOnClickOverlap}
            className={`pill-toggle ${cam.hideOnClickOverlap ? "on" : ""}`}
            onClick={() => updateCamera({ hideOnClickOverlap: !cam.hideOnClickOverlap })}
          />
        </div>

        <div className="al-settings-row">
          <IonBadge id="moon" variant="soft" />
          <div className="al-settings-copy">
            <strong>不说话时隐藏</strong>
            <small>停顿超过 1.5 秒时摄像头淡出，开口前淡入</small>
          </div>
          <button
            role="switch"
            aria-checked={cam.hideDuringPauses}
            className={`pill-toggle ${cam.hideDuringPauses ? "on" : ""}`}
            onClick={() => updateCamera({ hideDuringPauses: !cam.hideDuringPauses })}
          />
        </div>

        <div className="al-settings-row">
          <IonBadge id="people" variant="soft" />
          <div className="al-settings-copy">
            <strong>人脸居中</strong>
            <small>裁切摄像头画面，让脸保持在中间</small>
          </div>
          <button
            role="switch"
            aria-checked={cam.centerFace}
            className={`pill-toggle ${cam.centerFace ? "on" : ""}`}
            onClick={() => updateCamera({ centerFace: !cam.centerFace })}
          />
        </div>
      </div>

      <div className="section-divider" />

      {/* Beauty & Avatar Collapsible Section */}
      <div>
        <button
          onClick={() => setBeautyOpen(!beautyOpen)}
          style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "4px 0" }}
        >
          <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>美颜与虚拟头像</span>
          {beautyOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>

        {beautyOpen && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 10 }}>
            <div className="ctrl-row">
              <span className="ctrl-label">启用美颜</span>
              <button
                role="switch"
                aria-checked={cam.beautyEnabled}
                className={`pill-toggle ${cam.beautyEnabled ? "on" : ""}`}
                onClick={() => updateCamera({ beautyEnabled: !cam.beautyEnabled })}
              />
            </div>

            {cam.beautyEnabled && (
              <>
                <div className="slider-pill">
                  <span>磨皮</span>
                  <input type="range" className="studio-slider" min={0} max={100} value={cam.beautySmoothing} onChange={(e) => updateCamera({ beautySmoothing: Number(e.target.value) })} />
                  <span className="tabular-nums" style={{ textAlign: "right" }}>{cam.beautySmoothing}%</span>
                </div>
                <div className="slider-pill">
                  <span>提亮</span>
                  <input type="range" className="studio-slider" min={0} max={100} value={cam.beautyBrighten} onChange={(e) => updateCamera({ beautyBrighten: Number(e.target.value) })} />
                  <span className="tabular-nums" style={{ textAlign: "right" }}>{cam.beautyBrighten}%</span>
                </div>
                <div className="slider-pill">
                  <span>暖度</span>
                  <input type="range" className="studio-slider" min={-50} max={50} value={cam.beautyWarmth} onChange={(e) => updateCamera({ beautyWarmth: Number(e.target.value) })} />
                  <span className="tabular-nums" style={{ textAlign: "right" }}>{cam.beautyWarmth}</span>
                </div>
                <div className="slider-pill">
                  <span>清晰度</span>
                  <input type="range" className="studio-slider" min={0} max={100} value={cam.beautyClarity} onChange={(e) => updateCamera({ beautyClarity: Number(e.target.value) })} />
                  <span className="tabular-nums" style={{ textAlign: "right" }}>{cam.beautyClarity}%</span>
                </div>
              </>
            )}

            <div className="ctrl-row" style={{ marginTop: 4 }}>
              <span className="ctrl-label">使用虚拟头像代替摄像头</span>
              <button
                role="switch"
                aria-checked={cam.avatarEnabled}
                className={`pill-toggle ${cam.avatarEnabled ? "on" : ""}`}
                onClick={() => updateCamera({ avatarEnabled: !cam.avatarEnabled })}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

const LayoutThumb: React.FC<{ type: LayoutType; active: boolean }> = ({ type, active }) => {
  const stroke = active ? "var(--text-primary)" : "var(--text-muted)";
  return (
    <svg width="46" height="30" viewBox="0 0 46 30" fill="none">
      <rect x="1" y="1" width="44" height="28" rx="5" fill="var(--bg-app)" stroke={stroke} strokeOpacity="0.45" />
      {type === "both" && (
        <>
          <rect x="6" y="6" width="26" height="16" rx="2" fill={stroke} fillOpacity="0.22" />
          <circle cx="34" cy="20" r="6" fill={stroke} />
        </>
      )}
      {type === "screen" && <rect x="6" y="6" width="34" height="18" rx="2" fill={stroke} fillOpacity="0.3" />}
      {type === "camera" && (
        <>
          <rect x="13" y="5" width="20" height="20" rx="5" fill={stroke} fillOpacity="0.25" />
          <circle cx="23" cy="13" r="4" fill={stroke} />
        </>
      )}
      {type === "side-by-side" && (
        <>
          <rect x="5" y="6" width="21" height="18" rx="2" fill={stroke} fillOpacity="0.28" />
          <rect x="28" y="6" width="13" height="18" rx="4" fill={stroke} />
        </>
      )}
    </svg>
  );
};
