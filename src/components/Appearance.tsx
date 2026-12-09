import React, { useCallback, useEffect, useState } from "react";

export type ThemeMode = "dark" | "light" | "system";
export type MaterialMode = "classic" | "glass";
export type AuroraMode = "on" | "off";
export type OsMode = "mac" | "windows";

export interface ColorPresetOption {
  id: string;
  name: string;
  darkSwatch: string;
  lightSwatch: string;
}

export const COLOR_PRESETS: ColorPresetOption[] = [
  { id: "", name: "默认科技蓝", darkSwatch: "#0A84FF", lightSwatch: "#007AFF" },
  { id: "ember-hollow", name: "琥珀余烬 (Ember Hollow)", darkSwatch: "#F4B62A", lightSwatch: "#B45309" },
  { id: "foil-ledger", name: "箔金青碧 (Foil Ledger)", darkSwatch: "#52D3B8", lightSwatch: "#0F766E" },
  { id: "limelit-loom", name: "青柠织机 (Limelit Loom)", darkSwatch: "#C9F53D", lightSwatch: "#3F6212" },
  { id: "midnight-flyer", name: "午夜海报 (Midnight Flyer)", darkSwatch: "#5B8CFF", lightSwatch: "#1F4FD8" },
  { id: "moss-podium", name: "苔原领奖台 (Moss Podium)", darkSwatch: "#4BE38A", lightSwatch: "#15803D" },
  { id: "riso-tillback", name: "孔版印艺 (Riso Tillback)", darkSwatch: "#34D399", lightSwatch: "#166534" },
  { id: "stompbox-gig", name: "效果器硬朗风 (Stompbox Gig)", darkSwatch: "#FF6B4A", lightSwatch: "#C2410C" },
  { id: "wobble-drops", name: "柔墨手帐 (Wobble Drops)", darkSwatch: "#F59E0B", lightSwatch: "#B45309" },
];

export function detectHostOs(): OsMode {
  if (typeof window !== "undefined") {
    if (window.aliangAPI?.platform === "win32") return "windows";
    if (window.aliangAPI?.platform === "darwin") return "mac";
    const plat = (navigator.platform || "").toLowerCase();
    const ua = navigator.userAgent || "";
    if (plat.includes("win") || /Windows/i.test(ua)) return "windows";
  }
  return "mac";
}

function resolveDark(mode: ThemeMode): boolean {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

function readStoredTheme(): ThemeMode {
  try {
    const v = localStorage.getItem("aliang-theme");
    if (v === "light" || v === "dark" || v === "system") return v;
  } catch {}
  return "dark";
}

function readStoredMaterial(): MaterialMode {
  try {
    const v = localStorage.getItem("aliang-material");
    if (v === "glass" || v === "classic") return v;
  } catch {}
  return "classic";
}

function readStoredAurora(): AuroraMode {
  try {
    const v = localStorage.getItem("aliang-aurora");
    if (v === "on" || v === "off") return v;
  } catch {}
  return "off";
}

function readStoredPreset(): string {
  try {
    return localStorage.getItem("aliang-preset") || "";
  } catch {}
  return "";
}

function applyAppearanceToDom(state: {
  theme: ThemeMode;
  material: MaterialMode;
  aurora: AuroraMode;
  preset: string;
  osMode: OsMode;
}) {
  const root = document.documentElement;
  const resolvedTheme = resolveDark(state.theme) ? "dark" : "light";
  root.setAttribute("data-theme", resolvedTheme);
  root.setAttribute("data-theme-mode", state.theme);
  root.setAttribute("data-material", state.material);
  root.setAttribute("data-aurora", state.aurora);
  root.setAttribute("data-os", state.osMode);
  if (state.preset) {
    root.setAttribute("data-preset", state.preset);
  } else {
    root.removeAttribute("data-preset");
  }
  window.aliangAPI?.syncWindowAppearance?.({ themeMode: state.theme, resolvedTheme });
}

const APPEARANCE_EVENT = "aliang:appearance-sync";

export function useAppearance() {
  const [theme, setThemeState] = useState<ThemeMode>(readStoredTheme);
  const [material, setMaterialState] = useState<MaterialMode>(readStoredMaterial);
  const [aurora, setAuroraState] = useState<AuroraMode>(readStoredAurora);
  const [preset, setPresetState] = useState<string>(readStoredPreset);
  const [osMode, setOsMode] = useState<OsMode>(detectHostOs);

  const resolvedTheme: "dark" | "light" = resolveDark(theme) ? "dark" : "light";

  useEffect(() => {
    setOsMode(detectHostOs());
  }, []);

  useEffect(() => {
    applyAppearanceToDom({ theme, material, aurora, preset, osMode });
  }, [theme, material, aurora, preset, osMode]);

  useEffect(() => {
    const mq = window.matchMedia?.("(prefers-color-scheme: dark)");
    const onSchemeChange = () => {
      if (readStoredTheme() === "system") {
        applyAppearanceToDom({
          theme: "system",
          material: readStoredMaterial(),
          aurora: readStoredAurora(),
          preset: readStoredPreset(),
          osMode: detectHostOs(),
        });
      }
    };
    mq?.addEventListener?.("change", onSchemeChange);

    const onLocalSync = () => {
      setThemeState(readStoredTheme());
      setMaterialState(readStoredMaterial());
      setAuroraState(readStoredAurora());
      setPresetState(readStoredPreset());
    };
    const onStorage = (event: StorageEvent) => {
      if (
        event.key === "aliang-theme" ||
        event.key === "aliang-material" ||
        event.key === "aliang-aurora" ||
        event.key === "aliang-preset"
      ) {
        onLocalSync();
      }
    };
    window.addEventListener(APPEARANCE_EVENT, onLocalSync);
    window.addEventListener("storage", onStorage);
    return () => {
      mq?.removeEventListener?.("change", onSchemeChange);
      window.removeEventListener(APPEARANCE_EVENT, onLocalSync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const notifyAll = () => {
    window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT));
  };

  const setTheme = useCallback((next: string) => {
    const mode: ThemeMode = next === "light" || next === "system" || next === "dark" ? next : "dark";
    try {
      localStorage.setItem("aliang-theme", mode);
    } catch {}
    setThemeState(mode);
    notifyAll();
  }, []);

  const setMaterial = useCallback((next: MaterialMode) => {
    try {
      localStorage.setItem("aliang-material", next);
      if (next === "glass" && localStorage.getItem("aliang-aurora") !== "on") {
        localStorage.setItem("aliang-aurora", "on");
      }
    } catch {}
    setMaterialState(next);
    if (next === "glass") setAuroraState("on");
    notifyAll();
  }, []);

  const setAurora = useCallback((next: AuroraMode) => {
    try {
      localStorage.setItem("aliang-aurora", next);
    } catch {}
    setAuroraState(next);
    notifyAll();
  }, []);

  const setPreset = useCallback((next: string) => {
    try {
      localStorage.setItem("aliang-preset", next);
    } catch {}
    setPresetState(next);
    notifyAll();
  }, []);

  const randomizePreset = useCallback(() => {
    const pool = COLOR_PRESETS.map((p) => p.id).filter((id) => id !== "" && id !== preset);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || COLOR_PRESETS[1].id;
    setPreset(chosen);
    return chosen;
  }, [preset, setPreset]);

  return {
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
  };
}

export const Appearance: React.FC = () => {
  const { theme, resolvedTheme, material, setTheme, setMaterial } = useAppearance();
  const modeLabel =
    theme === "system"
      ? `跟随系统 (${resolvedTheme === "dark" ? "深" : "浅"})`
      : resolvedTheme === "dark"
        ? "深色"
        : "浅色";

  return (
    <div className="appearance">
      <div className="sidebar-status-row">
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
            <span className="status-dot" />
            <span>外观材质</span>
          </div>
          <div className="ctrl-sub" style={{ fontSize: 11.5, marginTop: 2 }}>
            {modeLabel} · {material === "glass" ? "通透玻璃" : "经典面板"}
          </div>
        </div>
        <button
          type="button"
          className="al-switch"
          role="switch"
          aria-checked={material === "glass"}
          aria-label="切换通透玻璃材质"
          onClick={() => setMaterial(material === "glass" ? "classic" : "glass")}
        >
          <span className="al-switch-knob" />
        </button>
      </div>

      <label style={{ display: "grid", gap: 4, fontSize: 12 }}>
        <span style={{ color: "var(--text-muted)", fontSize: 11.5 }}>外观</span>
        <select
          className="studio-select"
          aria-label="外观主题"
          value={theme}
          onChange={(e) => setTheme(e.target.value)}
        >
          <option value="dark">深色（Obsidian）</option>
          <option value="light">浅色</option>
          <option value="system">跟随系统</option>
        </select>
      </label>
    </div>
  );
};
