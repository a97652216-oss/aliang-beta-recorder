import React from "react";
import { useStudioStore } from "../../store/useStudioStore";
import type { InspectorTab } from "../../types/project";
import { Appearance } from "../Appearance";
import { IonBadge, type IonBadgeId } from "../IonBadge";

const TABS: { id: InspectorTab; label: string; badgeId: IonBadgeId }[] = [
  { id: "screen", label: "画面", badgeId: "videocam" },
  { id: "cursor", label: "光标", badgeId: "color-wand" },
  { id: "camera", label: "摄像头", badgeId: "images" },
  { id: "audio", label: "声音", badgeId: "volume-high" },
  { id: "subtitles", label: "字幕", badgeId: "document-text" },
  { id: "ai", label: "AI", badgeId: "sparkles" },
  { id: "appearance", label: "外观", badgeId: "contrast" },
];

export const InspectorSidebar: React.FC = () => {
  const { activeTab, setActiveTab, setInspectorOpen } = useStudioStore();

  return (
    <aside
      className="inspector-tabs al-sidebar"
      aria-label="工作台导航"
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "stretch",
        padding: "16px 14px",
        gap: 4,
        minHeight: 0,
        overflowY: "auto",
      }}
    >
      <div style={{ padding: "0 6px 8px" }}>
        <strong className="sidebar-title" style={{ display: "block", marginBottom: 2 }}>
          口播工作台
        </strong>
        <span className="ctrl-sub">录制与编辑</span>
      </div>

      <nav style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {TABS.map(({ id, label, badgeId }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              aria-label={`${label}设置`}
              aria-pressed={active}
              className={`sidebar-nav-item ${active ? "is-active" : ""}`}
              onClick={() => {
                setActiveTab(id);
                setInspectorOpen(true);
              }}
              style={{
                width: "100%",
                height: 38,
                borderRadius: "var(--al-r-pill)",
                display: "flex",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "flex-start",
                padding: "0 12px",
                gap: 10,
                background: active ? "var(--accent)" : "transparent",
                color: active ? "var(--al-text-on-accent)" : "var(--text-secondary)",
                transition: "background var(--al-dur-hover-in) var(--al-ease-out), color var(--al-dur-hover-in) var(--al-ease-out)",
              }}
            >
              <IonBadge id={badgeId} variant="solid" />
              <span style={{ fontSize: 13.5, fontWeight: active ? 600 : 500 }}>{label}</span>
            </button>
          );
        })}
      </nav>

      <Appearance />
    </aside>
  );
};
