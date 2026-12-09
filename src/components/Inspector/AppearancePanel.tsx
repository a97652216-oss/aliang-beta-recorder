import React from "react";
import { COLOR_PRESETS, useAppearance } from "../Appearance";
import { IonBadge } from "../IonBadge";

export const AppearancePanel: React.FC = () => {
  const {
    theme,
    resolvedTheme,
    material,
    aurora,
    preset,
    osMode,
    setTheme,
    setMaterial,
    setAurora,
    setPreset,
    randomizePreset,
  } = useAppearance();

  const currentPreset = COLOR_PRESETS.find((p) => p.id === preset) || COLOR_PRESETS[0];

  return (
    <div className="panel-scroll" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div className="al-settings-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <IonBadge id="contrast" variant="soft" />
          <div className="al-settings-copy">
            <strong>外观模式</strong>
            <small>默认 Obsidian Dark，可选浅色或跟随系统</small>
          </div>
        </div>

        <div className="mac-thumbs" role="group" aria-label="外观模式选择">
          <button
            type="button"
            className="mac-thumb"
            data-set-theme="dark"
            aria-pressed={theme === "dark"}
            onClick={() => setTheme("dark")}
          >
            <span className="mac-thumb-box is-dark">
              <span className="mac-thumb-win">
                <span className="mac-thumb-dots">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </span>
            <span>深色</span>
          </button>
          <button
            type="button"
            className="mac-thumb"
            data-set-theme="light"
            aria-pressed={theme === "light"}
            onClick={() => setTheme("light")}
          >
            <span className="mac-thumb-box is-light">
              <span className="mac-thumb-win">
                <span className="mac-thumb-dots">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </span>
            <span>浅色</span>
          </button>
          <button
            type="button"
            className="mac-thumb"
            data-set-theme="system"
            aria-pressed={theme === "system"}
            onClick={() => setTheme("system")}
          >
            <span className="mac-thumb-box is-auto">
              <span className="mac-thumb-win">
                <span className="mac-thumb-dots">
                  <i />
                  <i />
                  <i />
                </span>
              </span>
            </span>
            <span>跟随系统</span>
          </button>
        </div>
      </div>

      <div className="al-settings-row">
        <IonBadge id="layers" variant="soft" />
        <div className="al-settings-copy">
          <strong>界面材质</strong>
          <small>顶栏/侧栏/浮窗常驻液态玻璃，内容区零叠层</small>
        </div>
        <div className="al-segmented" role="group" aria-label="界面材质选择">
          <button
            type="button"
            aria-pressed={material === "classic"}
            onClick={() => setMaterial("classic")}
          >
            经典
          </button>
          <button
            type="button"
            aria-pressed={material === "glass"}
            onClick={() => setMaterial("glass")}
          >
            玻璃
          </button>
        </div>
      </div>

      <div className="al-settings-row">
        <IonBadge id="sparkles" variant="soft" />
        <div className="al-settings-copy">
          <strong>氛围极光</strong>
          <small>低饱和背景流光，不影响画布色彩判断</small>
        </div>
        <button
          type="button"
          role="switch"
          aria-label="氛围极光"
          aria-checked={aurora === "on"}
          className="al-switch"
          onClick={() => setAurora(aurora === "on" ? "off" : "on")}
        >
          <span className="al-switch-knob" />
        </button>
      </div>

      <div className="al-settings-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <IonBadge id="color-wand" variant="soft" />
          <div className="al-settings-copy">
            <strong>主题配色（8 套风格包 + 随机）</strong>
            <small data-testid="active-preset-label">{currentPreset.name}</small>
          </div>
          <button
            type="button"
            className="al-ghost"
            style={{ padding: "6px 10px", fontSize: 12, minHeight: 30 }}
            onClick={() => randomizePreset()}
          >
            随机一套
          </button>
        </div>

        <div className="mac-color-dots" role="group" aria-label="配色风格包" style={{ paddingLeft: 44 }}>
          <button
            type="button"
            className="mac-color-dot is-multi"
            aria-label="随机切换配色风格"
            title="随机切换一套风格"
            onClick={() => randomizePreset()}
          />
          {COLOR_PRESETS.map((p) => {
            const swatch = resolvedTheme === "light" ? p.lightSwatch : p.darkSwatch;
            const active = preset === p.id;
            return (
              <button
                key={p.id || "default"}
                type="button"
                className="mac-color-dot"
                data-set-preset={p.id}
                aria-label={p.name}
                aria-pressed={active}
                title={p.name}
                style={{ background: swatch }}
                onClick={() => setPreset(p.id)}
              />
            );
          })}
        </div>
      </div>

      <div className="al-settings-row">
        <IonBadge id="settings" variant="soft" />
        <div className="al-settings-copy">
          <strong>宿主窗口控制</strong>
          <small>
            {osMode === "windows"
              ? "Windows 宿主 · 右上角最小化/最大化/关闭"
              : "macOS 宿主 · 左上角红黄绿窗口控制"}
          </small>
        </div>
        <span className="al-footnote">{osMode === "windows" ? "右上" : "左上"}</span>
      </div>

      <div className="al-settings-row">
        <IonBadge id="information-circle" variant="soft" />
        <div className="al-settings-copy">
          <strong>开源免费协议（MIT）</strong>
          <small>本地运行无水印导出 · 无付费墙与激活码</small>
        </div>
      </div>
    </div>
  );
};
