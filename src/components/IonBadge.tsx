import React from "react";
import {
  Settings, Contrast, Bell, Volume2, Moon, ShieldCheck, Users, Keyboard,
  Sparkles, ChartColumnIncreasing, Cloud, Info, AtSign, Video, Scissors,
  Music2, FileText, Images, WandSparkles, Send, Flame, Eye, MessagesSquare,
  Library, Paintbrush, Network, BookOpenText, Layers,
  type LucideIcon,
} from "lucide-react";

/**
 * §5.7 Mac-style squircle registry, using lucide-react 0.511.0 (ISC / Feather MIT).
 * Legacy IDs are retained for callers and CSS; no Ionicons paths are embedded.
 * Every domain function across the product family shares the exact same icon and badge color.
 */
export type IonBadgeId =
  | "settings"
  | "contrast"
  | "notifications"
  | "volume-high"
  | "moon"
  | "shield-checkmark"
  | "people"
  | "keypad"
  | "sparkles"
  | "stats-chart"
  | "cloud"
  | "information-circle"
  | "at-circle"
  | "videocam"
  | "cut"
  | "musical-notes"
  | "document-text"
  | "images"
  | "color-wand"
  | "paper-plane"
  | "flame"
  | "eye"
  | "chatbubbles"
  | "library"
  | "brush"
  | "git-network"
  | "reader"
  | "layers";

export interface IonBadgeSpec {
  id: IonBadgeId;
  label: string;
  color: string;
  icon: LucideIcon;
}

export const ION_BADGE_REGISTRY: Record<IonBadgeId, IonBadgeSpec> = {
  settings: {
    id: "settings",
    label: "通用",
    color: "#8E8E93",
    icon: Settings,
  },
  contrast: {
    id: "contrast",
    label: "外观",
    color: "#1C1C1E",
    icon: Contrast,
  },
  notifications: {
    id: "notifications",
    label: "通知",
    color: "#FF3B30",
    icon: Bell,
  },
  "volume-high": {
    id: "volume-high",
    label: "声音",
    color: "#FF2D55",
    icon: Volume2,
  },
  moon: {
    id: "moon",
    label: "专注模式",
    color: "#5856D6",
    icon: Moon,
  },
  "shield-checkmark": {
    id: "shield-checkmark",
    label: "隐私与权限",
    color: "#007AFF",
    icon: ShieldCheck,
  },
  people: {
    id: "people",
    label: "账号与团队",
    color: "#007AFF",
    icon: Users,
  },
  keypad: {
    id: "keypad",
    label: "快捷键",
    color: "#8E8E93",
    icon: Keyboard,
  },
  sparkles: {
    id: "sparkles",
    label: "AI 引擎",
    color: "#AF52DE",
    icon: Sparkles,
  },
  "stats-chart": {
    id: "stats-chart",
    label: "数据统计",
    color: "#34C759",
    icon: ChartColumnIncreasing,
  },
  cloud: {
    id: "cloud",
    label: "存储同步",
    color: "#32ADE6",
    icon: Cloud,
  },
  "information-circle": {
    id: "information-circle",
    label: "更新与关于",
    color: "#FF9500",
    icon: Info,
  },
  "at-circle": {
    id: "at-circle",
    label: "自媒体账号",
    color: "#007AFF",
    icon: AtSign,
  },
  videocam: {
    id: "videocam",
    label: "视频与口播",
    color: "#FF3B30",
    icon: Video,
  },
  cut: {
    id: "cut",
    label: "剪辑时间线",
    color: "#FF9500",
    icon: Scissors,
  },
  "musical-notes": {
    id: "musical-notes",
    label: "音乐与音效",
    color: "#FF2D55",
    icon: Music2,
  },
  "document-text": {
    id: "document-text",
    label: "文案与字幕",
    color: "#5856D6",
    icon: FileText,
  },
  images: {
    id: "images",
    label: "图文与画面",
    color: "#AF52DE",
    icon: Images,
  },
  "color-wand": {
    id: "color-wand",
    label: "特效与模板",
    color: "#FF9F0A",
    icon: WandSparkles,
  },
  "paper-plane": {
    id: "paper-plane",
    label: "发布与导出",
    color: "#34C759",
    icon: Send,
  },
  flame: {
    id: "flame",
    label: "爆款与选题",
    color: "#FF6B4A",
    icon: Flame,
  },
  eye: {
    id: "eye",
    label: "同行监控",
    color: "#0A84FF",
    icon: Eye,
  },
  chatbubbles: {
    id: "chatbubbles",
    label: "客户与评论",
    color: "#32ADE6",
    icon: MessagesSquare,
  },
  library: {
    id: "library",
    label: "知识库论文",
    color: "#5856D6",
    icon: Library,
  },
  brush: {
    id: "brush",
    label: "白板与画笔",
    color: "#007AFF",
    icon: Paintbrush,
  },
  "git-network": {
    id: "git-network",
    label: "导图与大纲",
    color: "#30D158",
    icon: Network,
  },
  reader: {
    id: "reader",
    label: "隐身提词器",
    color: "#64748B",
    icon: BookOpenText,
  },
  layers: {
    id: "layers",
    label: "后台与队列",
    color: "#FF9500",
    icon: Layers,
  },
};

export const ION_BADGE_IDS = Object.keys(ION_BADGE_REGISTRY) as IonBadgeId[];

interface IonBadgeProps {
  id: IonBadgeId;
  variant?: "solid" | "soft";
  colorOverride?: string;
}

export const IonBadge: React.FC<IonBadgeProps> = ({ id, variant = "solid", colorOverride }) => {
  const spec = ION_BADGE_REGISTRY[id];
  const color = colorOverride || spec.color;
  const Icon = spec.icon;
  return (
    <span
      className={variant === "soft" ? "al-badge al-badge-soft" : "al-badge"}
      data-ion-badge={id}
      style={{ "--badge-color": color } as React.CSSProperties}
      aria-hidden="true"
    >
      <Icon aria-hidden="true" />
    </span>
  );
};
