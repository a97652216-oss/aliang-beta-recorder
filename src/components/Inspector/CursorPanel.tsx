import React from "react";
import { useStudioStore } from "../../store/useStudioStore";
import { IonBadge } from "../IonBadge";

export const CursorPanel: React.FC = () => {
  const { project, updateCursor, enginePort, loadProjectState, setToast } = useStudioStore();
  if (!project) return null;
  const c = project.cursor;

  const replanZooms = async () => {
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/analyze/replan-zooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      }).then((r) => r.json());
      if (res.ok && res.project) {
        loadProjectState(res.project);
        setToast(`已根据点击轨迹重新生成 ${res.project.zooms.length} 段缩放`);
      }
    } catch (e) {
      setToast("重算缩放失败：" + String(e));
    }
  };

  return (
    <div className="panel-scroll" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="al-settings-row">
        <IonBadge id="eye" variant="soft" />
        <div className="al-settings-copy">
          <strong>隐藏光标</strong>
          <small>仅保留纯净屏幕画面</small>
        </div>
        <button role="switch" aria-checked={c.hidden} className={`pill-toggle ${c.hidden ? "on" : ""}`} onClick={() => updateCursor({ hidden: !c.hidden })} />
      </div>

      <div className="slider-pill">
        <span>光标大小</span>
        <input type="range" className="studio-slider" min={50} max={250} value={Math.round(c.scale * 100)} onChange={(e) => updateCursor({ scale: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{c.scale.toFixed(2)}×</span>
      </div>

      <div className="slider-pill">
        <span>默认缩放</span>
        <input type="range" className="studio-slider" min={110} max={240} value={Math.round(c.defaultZoomLevel * 100)} onChange={(e) => updateCursor({ defaultZoomLevel: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{c.defaultZoomLevel.toFixed(2)}×</span>
      </div>

      <div className="slider-pill">
        <span>光标角度</span>
        <input type="range" className="studio-slider" min={-30} max={30} value={c.angleDeg} onChange={(e) => updateCursor({ angleDeg: Number(e.target.value) })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{c.angleDeg}°</span>
      </div>

      <div className="al-settings-row">
        <IonBadge id="color-wand" variant="soft" />
        <div className="al-settings-copy">
          <strong>弹簧平滑轨迹</strong>
          <small>消除录屏抖动，让移动丝滑自然</small>
        </div>
        <button role="switch" aria-checked={c.springEnabled} className={`pill-toggle ${c.springEnabled ? "on" : ""}`} onClick={() => updateCursor({ springEnabled: !c.springEnabled })} />
      </div>

      <div className="al-settings-row">
        <IonBadge id="flame" variant="soft" />
        <div className="al-settings-copy">
          <strong>速度动态倾斜</strong>
          <small>快速移动时指针随速度方向微倾</small>
        </div>
        <button role="switch" aria-checked={c.velocityRotation} className={`pill-toggle ${c.velocityRotation ? "on" : ""}`} onClick={() => updateCursor({ velocityRotation: !c.velocityRotation })} />
      </div>

      <div className="al-settings-row">
        <IonBadge id="notifications" variant="soft" />
        <div className="al-settings-copy">
          <strong>点击波纹特效</strong>
          <small>点击瞬间展开强调色波纹</small>
        </div>
        <button role="switch" aria-checked={c.clickVisible} className={`pill-toggle ${c.clickVisible ? "on" : ""}`} onClick={() => updateCursor({ clickVisible: !c.clickVisible })} />
      </div>

      <div className="al-settings-row">
        <IonBadge id="moon" variant="soft" />
        <div className="al-settings-copy">
          <strong>闲置自动隐藏</strong>
          <small>停止移动超过 3.5 秒后自动隐去</small>
        </div>
        <button
          role="switch"
          aria-checked={c.idleHideMs !== null}
          className={`pill-toggle ${c.idleHideMs !== null ? "on" : ""}`}
          onClick={() => updateCursor({ idleHideMs: c.idleHideMs !== null ? null : 3500 })}
        />
      </div>

      <div className="section-divider" />

      <button className="btn-ghost" onClick={replanZooms}>
        按当前默认倍率重建全部自动缩放
      </button>
    </div>
  );
};
