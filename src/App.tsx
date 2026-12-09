import React, { useEffect } from "react";
import { ExportModal } from "./components/ExportModal";
import { AiPanel } from "./components/Inspector/AiPanel";
import { AppearancePanel } from "./components/Inspector/AppearancePanel";
import { AudioPanel } from "./components/Inspector/AudioPanel";
import { CameraPanel } from "./components/Inspector/CameraPanel";
import { CursorPanel } from "./components/Inspector/CursorPanel";
import { InspectorSidebar } from "./components/Inspector/InspectorSidebar";
import { ScreenPanel } from "./components/Inspector/ScreenPanel";
import { SubtitlePanel } from "./components/Inspector/SubtitlePanel";
import { KodaBridgeModal } from "./components/KodaBridgeModal";
import { RecorderBarView } from "./components/RecorderBarView";
import { RecorderModal } from "./components/RecorderModal";
import { StageCanvas } from "./components/StageCanvas";
import { TeleprompterView } from "./components/TeleprompterView";
import { TimelineDock } from "./components/Timeline/TimelineDock";
import { TopBar } from "./components/TopBar";
import { useStudioStore } from "./store/useStudioStore";
import { useAppearance } from "./components/Appearance";

export const App: React.FC = () => {
  useAppearance();
  const mode = new URLSearchParams(window.location.search).get("window");

  useEffect(() => {
    const isFloatingChild = mode === "teleprompter" || mode === "recorderBar";
    document.documentElement.classList.toggle("is-transparent-window", isFloatingChild);
    return () => {
      document.documentElement.classList.remove("is-transparent-window");
    };
  }, [mode]);

  if (mode === "teleprompter") {
    return <TeleprompterView />;
  }
  if (mode === "recorderBar") {
    return <RecorderBarView />;
  }

  return <MainStudio />;
};

const MainStudio: React.FC = () => {
  const {
    project,
    projects,
    activeTab,
    inspectorOpen,
    showProjectsDrawer,
    statusToast,
    enginePort,
    setEnginePort,
    setProjects,
    loadProjectState,
    setShowProjectsDrawer,
    setToast,
  } = useStudioStore();

  useEffect(() => {
    void (async () => {
      const port = window.aliangAPI ? await window.aliangAPI.getEnginePort() : 5211;
      setEnginePort(port);
      try {
        const res = await fetch(`http://127.0.0.1:${port}/api/projects`).then((r) => r.json());
        if (res.ok && Array.isArray(res.projects)) {
          setProjects(res.projects);
          if (res.projects.length > 0 && !useStudioStore.getState().project) {
            const detail = await fetch(
              `http://127.0.0.1:${port}/api/projects/${encodeURIComponent(res.projects[0].id)}`,
            ).then((r) => r.json());
            if (detail.ok && detail.project) {
              loadProjectState(detail.project);
            }
          }
        }
      } catch {
        // engine may still be starting
      }
    })();
  }, [setEnginePort, setProjects, loadProjectState]);

  useEffect(() => {
    if (!window.aliangAPI) return;
    return window.aliangAPI.onRecordingFinished((res) => {
      const created = res as { ok?: boolean; project?: typeof project; error?: string };
      if (created.ok && created.project) {
        loadProjectState(created.project);
        setToast(`录制完成，已自动打开工程「${created.project.name}」`);
      } else if (created.error) {
        setToast(created.error);
      }
    });
  }, [loadProjectState, setToast]);

  // Global studio keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const st = useStudioStore.getState();
      if (e.key === "Escape") {
        e.preventDefault();
        const modal = [...document.querySelectorAll<HTMLElement>(".modal-backdrop")].pop();
        if (modal) { modal.click(); return; }
        if (st.showProjectsDrawer) { st.setShowProjectsDrawer(false); return; }
        if (st.playing) { st.setPlaying(false); return; }
        if (st.inspectorOpen) st.setInspectorOpen(false);
        return;
      }
      if (document.querySelector(".modal-backdrop")) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        if (st.project) st.setPlaying(!st.playing);
      } else if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === "z") {
        e.preventDefault();
        st.redo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        st.undo();
      } else if (e.key.toLowerCase() === "s" && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        st.splitSelectedOrAtPlayhead();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const openProjectById = async (pid: string) => {
    const res = await fetch(`http://127.0.0.1:${enginePort}/api/projects/${encodeURIComponent(pid)}`).then((r) => r.json());
    if (res.ok && res.project) {
      loadProjectState(res.project);
      setShowProjectsDrawer(false);
    }
  };

  return (
    <div className="studio-shell">
      <TopBar />

      <div className={`studio-main ${inspectorOpen ? "" : "inspector-collapsed"}`} style={{ position: "relative" }}>
        {showProjectsDrawer && (
          <div
            className="projects-drawer al-floating al-on-glass"
            style={{
              position: "absolute",
              left: 0,
              top: 0,
              bottom: 0,
              width: 260,
              zIndex: 35,
              borderRight: "1px solid var(--border-strong)",
              padding: 12,
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text-secondary)", marginBottom: 4 }}>
              本地录屏工程 ({projects.length})
            </div>
            {projects.length === 0 ? (
              <div className="ctrl-sub">暂无本地工程，可先点击顶部「录制 / 导入」或加载示例工程。</div>
            ) : (
              projects.map((p) => (
                <button
                  key={p.id}
                  onClick={() => void openProjectById(p.id)}
                  style={{
                    textAlign: "left",
                    padding: "9px 10px",
                    borderRadius: 4,
                    background: project?.id === p.id ? "var(--bg-control-hover)" : "var(--bg-elevated)",
                    border: project?.id === p.id ? "1px solid rgba(255,255,255,0.25)" : "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ fontWeight: 600, fontSize: 12 }}>{p.name}</div>
                  <div className="ctrl-sub">{p.clipCount} 段素材 · {p.updatedAt?.slice(0, 10)}</div>
                </button>
              ))
            )}
          </div>
        )}

        <InspectorSidebar />

        <StageCanvas />

        <aside
          className="inspector-settings"
          style={{
            overflow: "hidden",
            display: inspectorOpen ? "flex" : "none",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
          <div className="inspector-heading">
            <strong>
              {{
                screen: "画面设置",
                cursor: "光标设置",
                camera: "摄像头设置",
                audio: "声音设置",
                subtitles: "字幕设置",
                ai: "AI 设置",
                appearance: "外观设置",
              }[activeTab]}
            </strong>
            <span>属性</span>
          </div>
          {!project && activeTab !== "appearance" && (
            <div className="settings-empty">录制或导入素材后，在这里调整画面、声音与字幕。</div>
          )}
          {activeTab === "screen" && <ScreenPanel />}
          {activeTab === "cursor" && <CursorPanel />}
          {activeTab === "camera" && <CameraPanel />}
          {activeTab === "audio" && <AudioPanel />}
          {activeTab === "subtitles" && <SubtitlePanel />}
          {activeTab === "ai" && <AiPanel />}
          {activeTab === "appearance" && <AppearancePanel />}
        </aside>
      </div>

      <TimelineDock />

      <RecorderModal />
      <ExportModal />
      <KodaBridgeModal />

      {statusToast && (
        <div
          role="status"
          aria-live="polite"
          className="al-floating al-on-glass"
          style={{
            position: "fixed",
            top: 64,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 80,
            border: "1px solid var(--al-glass-border)",
            borderRadius: "var(--al-r-pill)",
            padding: "8px 16px",
            fontSize: 12.5,
            fontWeight: 500,
            pointerEvents: "none",
          }}
        >
          {statusToast}
        </div>
      )}
    </div>
  );
};

export default App;
