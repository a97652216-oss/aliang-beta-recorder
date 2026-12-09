import React from "react";
import { useStudioStore } from "../../store/useStudioStore";
import { IonBadge } from "../IonBadge";

export const AudioPanel: React.FC = () => {
  const { project, updateAudio, setToast } = useStudioStore();
  if (!project) return null;
  const a = project.audio;

  const pickBgm = async () => {
    if (!window.aliangAPI) return;
    const f = await window.aliangAPI.pickOpenFile([{ name: "音频文件", extensions: ["mp3", "wav", "m4a"] }]);
    if (f) {
      updateAudio({ musicEnabled: true, musicSource: "file", musicFileUrl: f });
      setToast("已导入自定义背景音乐");
    }
  };

  return (
    <div className="panel-scroll" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div className="slider-pill">
        <span>总音量</span>
        <input type="range" className="studio-slider" min={0} max={200} value={Math.round(a.masterGain * 100)} onChange={(e) => updateAudio({ masterGain: Number(e.target.value) / 100 })} />
        <span className="tabular-nums" style={{ textAlign: "right" }}>{Math.round(a.masterGain * 100)}%</span>
      </div>

      <div className="al-settings-row">
        <IonBadge id="volume-high" variant="soft" />
        <div className="al-settings-copy">
          <strong>静音麦克风</strong>
          <small>导出与预览中屏蔽人声轨</small>
        </div>
        <button role="switch" aria-checked={a.micMuted} className={`pill-toggle ${a.micMuted ? "on" : ""}`} onClick={() => updateAudio({ micMuted: !a.micMuted })} />
      </div>

      <div className="al-settings-row">
        <IonBadge id="notifications" variant="soft" />
        <div className="al-settings-copy">
          <strong>静音系统声音</strong>
          <small>过滤桌面通知与系统提示音</small>
        </div>
        <button role="switch" aria-checked={a.systemMuted} className={`pill-toggle ${a.systemMuted ? "on" : ""}`} onClick={() => updateAudio({ systemMuted: !a.systemMuted })} />
      </div>

      <div className="al-settings-row">
        <IonBadge id="sparkles" variant="soft" />
        <div className="al-settings-copy">
          <strong>AI 人声降噪增强</strong>
          <small>导出时自动高通滤除底噪与空调嗡声</small>
        </div>
        <button role="switch" aria-checked={a.voiceEnhance} className={`pill-toggle ${a.voiceEnhance ? "on" : ""}`} onClick={() => updateAudio({ voiceEnhance: !a.voiceEnhance })} />
      </div>

      {a.voiceEnhance && (
        <div className="slider-pill">
          <span>增强强度</span>
          <input type="range" className="studio-slider" min={0} max={100} value={a.voiceStrength} onChange={(e) => updateAudio({ voiceStrength: Number(e.target.value) })} />
          <span className="tabular-nums" style={{ textAlign: "right" }}>{a.voiceStrength}%</span>
        </div>
      )}

      <div className="al-settings-row">
        <IonBadge id="stats-chart" variant="soft" />
        <div className="al-settings-copy">
          <strong>统一人声响度</strong>
          <small>EBU R128 自动均衡至平台标准响度</small>
        </div>
        <button role="switch" aria-checked={a.normalizeLoudness} className={`pill-toggle ${a.normalizeLoudness ? "on" : ""}`} onClick={() => updateAudio({ normalizeLoudness: !a.normalizeLoudness })} />
      </div>

      <div className="al-settings-row">
        <IonBadge id="musical-notes" variant="soft" />
        <div className="al-settings-copy">
          <strong>背景音乐</strong>
          <small>导入本地配乐并支持说话自动闪避</small>
        </div>
        <button role="switch" aria-checked={a.musicEnabled} className={`pill-toggle ${a.musicEnabled ? "on" : ""}`} onClick={() => updateAudio({ musicEnabled: !a.musicEnabled })} />
      </div>

      {a.musicEnabled && (
        <>
          <button className="btn-ghost" onClick={pickBgm}>
            {a.musicFileUrl ? `已选：${a.musicFileUrl.split(/[\\/]/).pop()}` : "选择本地 MP3/WAV 配乐…"}
          </button>

          <div className="slider-pill">
            <span>音乐音量</span>
            <input type="range" className="studio-slider" min={0} max={100} value={Math.round(a.musicVolume * 100)} onChange={(e) => updateAudio({ musicVolume: Number(e.target.value) / 100 })} />
            <span className="tabular-nums" style={{ textAlign: "right" }}>{Math.round(a.musicVolume * 100)}%</span>
          </div>

          <div className="ctrl-row">
            <div>
              <div className="ctrl-label">说话时自动压低音乐</div>
              <div className="ctrl-sub">Sidechain 智能闪避，避免盖住口播</div>
            </div>
            <button role="switch" aria-checked={a.musicDucking} className={`pill-toggle ${a.musicDucking ? "on" : ""}`} onClick={() => updateAudio({ musicDucking: !a.musicDucking })} />
          </div>
        </>
      )}
    </div>
  );
};
