import React, { useState } from "react";
import {
  ChevronLeft,
  Download,
  FolderOpen,
  Link2,
  PanelRight,
  Radio,
  Redo2,
  ScrollText,
  Trash2,
  Undo2,
} from "lucide-react";
import { getProjectDurationMs, useStudioStore } from "../store/useStudioStore";
import { useAppearance } from "./Appearance";
import { StudioMark } from "./StudioMark";

function formatDuration(ms: number): string {
  const totalSec = ms / 1000;
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}

export const TopBar: React.FC = () => {
  const {
    project,
    past,
    future,
    inspectorOpen,
    setInspectorOpen,
    setShowProjectsDrawer,
    showProjectsDrawer,
    setShowRecorderModal,
    setShowExportModal,
    setShowKodaModal,
    undo,
    redo,
    mutateProject,
    enginePort,
    setToast,
    setProjects,
    loadProjectState,
  } = useStudioStore();

  const { osMode } = useAppearance();
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const durMs = getProjectDurationMs(project);
  const isWindows = osMode === "windows";
  const isElectronRuntime =
    typeof navigator !== "undefined" && /Electron/i.test(navigator.userAgent || "");

  const handleToggleTeleprompter = async () => {
    if (window.aliangAPI) {
      const shown = await window.aliangAPI.toggleTeleprompter();
      if (shown && project) {
        window.aliangAPI.syncTeleprompter(project.teleprompter as unknown as Record<string, unknown>);
      }
    } else {
      setToast("浏览器预览模式请在桌面版中开启「防穿帮隐身提词器」");
    }
  };

  const handleDeleteProject = async () => {
    if (!project) return;
    if (!window.confirm(`确认删除工程「${project.name}」吗？此操作会移除本地录制缓存。`)) return;
    await fetch(`http://127.0.0.1:${enginePort}/api/projects/${encodeURIComponent(project.id)}`, {
      method: "DELETE",
    });
    const listRes = await fetch(`http://127.0.0.1:${enginePort}/api/projects`).then((r) => r.json());
    setProjects(listRes.projects || []);
    if (listRes.projects?.length) {
      const first = await fetch(
        `http://127.0.0.1:${enginePort}/api/projects/${encodeURIComponent(listRes.projects[0].id)}`,
      ).then((r) => r.json());
      if (first.ok) loadProjectState(first.project);
    } else {
      useStudioStore.setState({ project: null });
    }
    setToast("已删除工程");
  };

  return (
    <header
      className="drag-region studio-topbar al-glass-topbar"
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        paddingLeft: !isWindows && isElectronRuntime ? 80 : 14,
        paddingRight: isWindows && isElectronRuntime ? 140 : 14,
        height: 56,
      }}
    >
      <div className="no-drag" style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
        {!isWindows && !isElectronRuntime && (
          <div className="traffic-lights" aria-label="macOS 窗口控制" data-testid="mac-traffic-lights">
            <i />
            <i />
            <i />
          </div>
        )}
        <StudioMark size={30} />
        <button
          className="btn-ghost"
          style={{ width: 32, minWidth: 32, height: 34, padding: 0 }}
          onClick={() => setShowProjectsDrawer(!showProjectsDrawer)}
          title="工程列表"
          aria-label="工程列表"
        >
          {showProjectsDrawer ? <ChevronLeft size={15} /> : <FolderOpen size={14} />}
        </button>

        {project ? (
          <div style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
            {editingName ? (
              <input
                className="studio-input"
                value={nameDraft}
                autoFocus
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  if (nameDraft.trim()) {
                    mutateProject((d) => {
                      d.name = nameDraft.trim();
                    });
                  }
                  setEditingName(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                }}
                style={{ height: 22, padding: "0 4px", fontWeight: 600 }}
              />
            ) : (
              <button
                onDoubleClick={() => {
                  setNameDraft(project.name);
                  setEditingName(true);
                }}
                title="双击重命名工程"
                style={{
                  textAlign: "left",
                  fontWeight: 600,
                  fontSize: 12.5,
                  color: "var(--text-primary)",
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  maxWidth: 260,
                }}
              >
                {project.name}
              </button>
            )}
            <span className="tabular-nums" style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
              {formatDuration(durMs)} · {project.saved ? "已保存" : "保存中…"}
            </span>
          </div>
        ) : (
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontWeight: 600, fontSize: 14 }}>阿良Beta-1</span>
            <span className="brand-description" style={{ fontSize: 12, color: "var(--text-muted)" }}>
              录制 · 精剪 · 表达
            </span>
          </div>
        )}
      </div>

      <div className="no-drag" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        <button
          className="btn-ghost"
          style={{ width: 32, minWidth: 32, height: 34, padding: 0 }}
          disabled={!past.length}
          onClick={undo}
          title="撤销 (⌘Z)"
          aria-label="撤销"
        >
          <Undo2 size={14} />
        </button>
        <button
          className="btn-ghost"
          style={{ width: 32, minWidth: 32, height: 34, padding: 0 }}
          disabled={!future.length}
          onClick={redo}
          title="重做 (⇧⌘Z)"
          aria-label="重做"
        >
          <Redo2 size={14} />
        </button>

        <div style={{ width: 1, height: 18, background: "var(--border-subtle)", margin: "0 2px" }} />

        <button className="btn-ghost" style={{ height: 34 }} onClick={handleToggleTeleprompter} title="开启防穿帮悬浮提词器 (⌘⇧T)">
          <ScrollText size={14} />
          <span>提词器</span>
        </button>

        <button className="btn-ghost" style={{ height: 34 }} onClick={() => setShowKodaModal(true)} title="联动 Koda 剪辑工作台">
          <Link2 size={14} />
          <span>联动 Koda</span>
        </button>

        <button className="btn-ghost" style={{ height: 34 }} onClick={() => setShowRecorderModal(true)} title="新建录制或导入视频">
          <Radio size={14} color="var(--al-status-err)" />
          <span>录制 / 导入</span>
        </button>

        {project && (
          <button
            className="btn-ghost"
            style={{ width: 32, minWidth: 32, height: 34, padding: 0 }}
            onClick={handleDeleteProject}
            title="删除当前工程"
            aria-label="删除工程"
          >
            <Trash2 size={14} />
          </button>
        )}

        <button
          className="btn-ghost"
          style={{ width: 32, minWidth: 32, height: 34, padding: 0 }}
          onClick={() => setInspectorOpen(!inspectorOpen)}
          title="切换右侧属性栏"
          aria-label="切换右侧属性栏"
        >
          <PanelRight size={14} />
        </button>

        <button
          className="btn-primary"
          style={{ height: 34 }}
          disabled={!project}
          onClick={() => setShowExportModal(true)}
          title="本地免费无水印导出"
        >
          <Download size={14} />
          <span>导出</span>
        </button>

        {isWindows && !isElectronRuntime && (
          <div className="win-controls" aria-label="Windows 窗口控制" data-testid="win-window-controls">
            <button
              type="button"
              title="最小化"
              aria-label="最小化"
              onClick={() => void window.aliangAPI?.windowAction?.("minimize")}
            >
              ─
            </button>
            <button
              type="button"
              title="最大化"
              aria-label="最大化"
              onClick={() => void window.aliangAPI?.windowAction?.("maximize")}
            >
              □
            </button>
            <button
              type="button"
              className="is-close"
              title="关闭"
              aria-label="关闭"
              onClick={() => void window.aliangAPI?.windowAction?.("close")}
            >
              ✕
            </button>
          </div>
        )}
      </div>
    </header>
  );
};
