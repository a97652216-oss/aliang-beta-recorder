import { create } from "zustand";
import type {
  AudioSettings,
  CameraSettings,
  ChapterItem,
  CursorSettings,
  ExportSettings,
  InspectorTab,
  LayoutSegment,
  OverlayItem,
  RedactionItem,
  ScreenSettings,
  StudioProject,
  SubtitleCue,
  SubtitleSettings,
  TeleprompterSettings,
  ZoomSegment,
} from "../types/project";

export interface ProjectSummary {
  id: string;
  name: string;
  path: string;
  updatedAt: string;
  clipCount: number;
}

export interface PauseProposalItem {
  id: string;
  category: string;
  startMs: number;
  endMs: number;
  savedMs: number;
  hasActivityOverlap?: boolean;
  removedText?: string;
  keptText?: string;
  reason: string;
  checked: boolean;
}

export interface StudioPreset {
  id: string;
  name: string;
  screen: Partial<ScreenSettings>;
  camera: Partial<CameraSettings>;
}

const DEFAULT_PRESETS: StudioPreset[] = [
  {
    id: "default",
    name: "默认 · 专业暗色",
    screen: { backdropMode: "gradient", canvasPadding: 0.06, screenRadius: 16 },
    camera: { aspect: "square", sizePercent: 25, roundnessPercent: 50, defaultLayout: "side-by-side" },
  },
  {
    id: "pip-corner",
    name: "口播演示 · 右下圆窗",
    screen: { backdropMode: "gradient", canvasPadding: 0.05, screenRadius: 14 },
    camera: { aspect: "square", sizePercent: 20, roundnessPercent: 50, anchor: "bottom-right", center: { x: 0.87, y: 0.82 }, defaultLayout: "both" },
  },
  {
    id: "portrait-shorts",
    name: "竖屏短视频 · 9:16",
    screen: { canvasAspect: "9:16", screenFraming: "4:3", screenFramingFollow: true, backdropMode: "wallpaper", wallpaperId: "cobalt-mist", canvasPadding: 0.05 },
    camera: { aspect: "wide", sizePercent: 32, roundnessPercent: 22, anchor: "top-center", center: { x: 0.5, y: 0.22 }, defaultLayout: "both" },
  },
  {
    id: "clean-screen",
    name: "纯净无边框录屏",
    screen: { canvasAspect: "16:9", backdropMode: "none", canvasPadding: 0, screenRadius: 0 },
    camera: { enabled: false, defaultLayout: "screen" },
  },
];

export type TimelineMode = "pointer" | "layers" | "subtitles" | "zooms";

interface StudioState {
  enginePort: number;
  project: StudioProject | null;
  projects: ProjectSummary[];
  past: StudioProject[];
  future: StudioProject[];
  activeTab: InspectorTab;
  timelineMode: TimelineMode;
  inspectorOpen: boolean;
  previewFit: "fit" | "fill";
  previewQuality: "high" | "fast";
  currentMs: number;
  playing: boolean;
  playbackRate: number;
  timelineScale: number;
  selectedClipId: string | null;
  selectedZoomId: string | null;
  selectedLayoutId: string | null;
  presets: StudioPreset[];
  statusToast: string | null;
  showRecorderModal: boolean;
  showExportModal: boolean;
  showKodaModal: boolean;
  showProjectsDrawer: boolean;
  pauseProposals: PauseProposalItem[];
  subtitleDiagnostics: { id: string; text: string; warnings: string[] }[];

  setEnginePort: (port: number) => void;
  setActiveTab: (tab: InspectorTab) => void;
  setTimelineMode: (mode: TimelineMode) => void;
  setInspectorOpen: (open: boolean) => void;
  setPreviewFit: (fit: "fit" | "fill") => void;
  setPreviewQuality: (q: "high" | "fast") => void;
  setCurrentMs: (ms: number) => void;
  setPlaying: (p: boolean) => void;
  setPlaybackRate: (r: number) => void;
  setTimelineScale: (s: number) => void;
  setSelectedClipId: (id: string | null) => void;
  setSelectedZoomId: (id: string | null) => void;
  setSelectedLayoutId: (id: string | null) => void;
  setToast: (msg: string | null) => void;
  setShowRecorderModal: (v: boolean) => void;
  setShowExportModal: (v: boolean) => void;
  setShowKodaModal: (v: boolean) => void;
  setShowProjectsDrawer: (v: boolean) => void;
  setPauseProposals: (items: PauseProposalItem[]) => void;
  setSubtitleDiagnostics: (diags: { id: string; text: string; warnings: string[] }[]) => void;

  setProjects: (list: ProjectSummary[]) => void;
  loadProjectState: (proj: StudioProject) => void;
  mutateProject: (mutator: (draft: StudioProject) => void, recordHistory?: boolean) => void;
  undo: () => void;
  redo: () => void;

  updateScreen: (patch: Partial<ScreenSettings>) => void;
  updateCursor: (patch: Partial<CursorSettings>) => void;
  updateCamera: (patch: Partial<CameraSettings>) => void;
  updateAudio: (patch: Partial<AudioSettings>) => void;
  updateSubtitleSettings: (patch: Partial<SubtitleSettings>) => void;
  updateExportSettings: (patch: Partial<ExportSettings>) => void;
  updateTeleprompter: (patch: Partial<TeleprompterSettings>) => void;
  updateSubtitles: (cues: SubtitleCue[]) => void;
  updateChapters: (chapters: ChapterItem[]) => void;
  addZoom: (z: ZoomSegment) => void;
  updateZoom: (id: string, patch: Partial<ZoomSegment>) => void;
  removeZoom: (id: string) => void;
  addLayout: (l: LayoutSegment) => void;
  updateLayout: (id: string, patch: Partial<LayoutSegment>) => void;
  removeLayout: (id: string) => void;
  addOverlay: (o: OverlayItem) => void;
  removeOverlay: (id: string) => void;
  addRedaction: (r: RedactionItem) => void;
  removeRedaction: (id: string) => void;
  splitSelectedOrAtPlayhead: () => void;
  applyPreset: (presetId: string) => void;
  saveCustomPreset: (name: string) => void;
  saveCurrentProjectToDisk: () => Promise<void>;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function cloneProj(p: StudioProject): StudioProject {
  return JSON.parse(JSON.stringify(p));
}

export function getProjectDurationMs(p: StudioProject | null): number {
  if (!p || !p.clips.length) return 0;
  let maxEnd = 0;
  for (const c of p.clips) {
    const spd = Math.max(0.25, c.speed || 1);
    const end = c.outputStartMs + (c.sourceEndMs - c.sourceStartMs) / spd;
    if (end > maxEnd) maxEnd = end;
  }
  return Math.max(500, Math.round(maxEnd));
}

export const useStudioStore = create<StudioState>((set, get) => ({
  enginePort: 5210,
  project: null,
  projects: [],
  past: [],
  future: [],
  activeTab: "camera",
  timelineMode: "pointer",
  inspectorOpen: true,
  previewFit: "fit",
  previewQuality: "high",
  currentMs: 0,
  playing: false,
  playbackRate: 1,
  timelineScale: 1,
  selectedClipId: null,
  selectedZoomId: null,
  selectedLayoutId: null,
  presets: DEFAULT_PRESETS,
  statusToast: null,
  showRecorderModal: false,
  showExportModal: false,
  showKodaModal: false,
  showProjectsDrawer: false,
  pauseProposals: [],
  subtitleDiagnostics: [],

  setEnginePort: (port) => set({ enginePort: port }),
  setActiveTab: (tab) => set({ activeTab: tab, inspectorOpen: true }),
  setTimelineMode: (mode) => set({ timelineMode: mode }),
  setInspectorOpen: (open) => set({ inspectorOpen: open }),
  setPreviewFit: (fit) => set({ previewFit: fit }),
  setPreviewQuality: (q) => set({ previewQuality: q }),
  setCurrentMs: (ms) => {
    const dur = getProjectDurationMs(get().project);
    set({ currentMs: Math.max(0, Math.min(dur || 60000, ms)) });
  },
  setPlaying: (playing) => set({ playing }),
  setPlaybackRate: (playbackRate) => set({ playbackRate }),
  setTimelineScale: (timelineScale) => set({ timelineScale: Math.max(0.4, Math.min(4, timelineScale)) }),
  setSelectedClipId: (selectedClipId) => set({ selectedClipId }),
  setSelectedZoomId: (selectedZoomId) => set({ selectedZoomId }),
  setSelectedLayoutId: (selectedLayoutId) => set({ selectedLayoutId }),
  setToast: (statusToast) => {
    set({ statusToast });
    if (statusToast) {
      setTimeout(() => {
        if (get().statusToast === statusToast) set({ statusToast: null });
      }, 3600);
    }
  },
  setShowRecorderModal: (showRecorderModal) => set({ showRecorderModal }),
  setShowExportModal: (showExportModal) => set({ showExportModal }),
  setShowKodaModal: (showKodaModal) => set({ showKodaModal }),
  setShowProjectsDrawer: (showProjectsDrawer) => set({ showProjectsDrawer }),
  setPauseProposals: (pauseProposals) => set({ pauseProposals }),
  setSubtitleDiagnostics: (subtitleDiagnostics) => set({ subtitleDiagnostics }),

  setProjects: (projects) => set({ projects }),

  loadProjectState: (proj) =>
    set({
      project: proj,
      past: [],
      future: [],
      currentMs: 0,
      playing: false,
      selectedClipId: proj.clips[0]?.id || null,
      selectedZoomId: null,
      selectedLayoutId: null,
      pauseProposals: [],
    }),

  mutateProject: (mutator, recordHistory = true) => {
    const cur = get().project;
    if (!cur) return;
    const prevSnap = recordHistory ? cloneProj(cur) : null;
    const next = cloneProj(cur);
    mutator(next);
    next.saved = false;
    set((s) => ({
      project: next,
      past: prevSnap ? [...s.past.slice(-39), prevSnap] : s.past,
      future: recordHistory ? [] : s.future,
    }));

    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      void get().saveCurrentProjectToDisk();
    }, 650);
  },

  undo: () => {
    const { past, project, future } = get();
    if (!past.length || !project) return;
    const prev = past[past.length - 1];
    set({
      project: prev,
      past: past.slice(0, -1),
      future: [cloneProj(project), ...future.slice(0, 39)],
    });
    void get().saveCurrentProjectToDisk();
  },

  redo: () => {
    const { past, project, future } = get();
    if (!future.length || !project) return;
    const nxt = future[0];
    set({
      project: nxt,
      past: [...past, cloneProj(project)],
      future: future.slice(1),
    });
    void get().saveCurrentProjectToDisk();
  },

  updateScreen: (patch) =>
    get().mutateProject((d) => {
      Object.assign(d.screen, patch);
    }),

  updateCursor: (patch) =>
    get().mutateProject((d) => {
      Object.assign(d.cursor, patch);
    }),

  updateCamera: (patch) =>
    get().mutateProject((d) => {
      Object.assign(d.camera, patch);
    }),

  updateAudio: (patch) =>
    get().mutateProject((d) => {
      Object.assign(d.audio, patch);
    }),

  updateSubtitleSettings: (patch) =>
    get().mutateProject((d) => {
      Object.assign(d.subtitleSettings, patch);
    }),

  updateExportSettings: (patch) =>
    get().mutateProject((d) => {
      Object.assign(d.exportSettings, patch);
    }),

  updateTeleprompter: (patch) =>
    get().mutateProject((d) => {
      Object.assign(d.teleprompter, patch);
    }),

  updateSubtitles: (cues) =>
    get().mutateProject((d) => {
      d.subtitles = cues;
    }),

  updateChapters: (chapters) =>
    get().mutateProject((d) => {
      d.chapters = chapters;
    }),

  addZoom: (z) =>
    get().mutateProject((d) => {
      d.zooms.push(z);
      d.zooms.sort((a, b) => a.startMs - b.startMs);
    }),

  updateZoom: (id, patch) =>
    get().mutateProject((d) => {
      const target = d.zooms.find((x) => x.id === id);
      if (target) Object.assign(target, patch);
    }),

  removeZoom: (id) =>
    get().mutateProject((d) => {
      d.zooms = d.zooms.filter((x) => x.id !== id);
    }),

  addLayout: (l) =>
    get().mutateProject((d) => {
      d.layouts.push(l);
      d.layouts.sort((a, b) => a.startMs - b.startMs);
    }),

  updateLayout: (id, patch) =>
    get().mutateProject((d) => {
      const target = d.layouts.find((x) => x.id === id);
      if (target) Object.assign(target, patch);
    }),

  removeLayout: (id) =>
    get().mutateProject((d) => {
      d.layouts = d.layouts.filter((x) => x.id !== id);
    }),

  addOverlay: (o) =>
    get().mutateProject((d) => {
      d.overlays.push(o);
    }),

  removeOverlay: (id) =>
    get().mutateProject((d) => {
      d.overlays = d.overlays.filter((x) => x.id !== id);
    }),

  addRedaction: (r) =>
    get().mutateProject((d) => {
      d.redactions.push(r);
    }),

  removeRedaction: (id) =>
    get().mutateProject((d) => {
      d.redactions = d.redactions.filter((x) => x.id !== id);
    }),

  splitSelectedOrAtPlayhead: () => {
    const t = Math.round(get().currentMs);
    get().mutateProject((d) => {
      const idx = d.clips.findIndex((c) => {
        const spd = Math.max(0.25, c.speed || 1);
        const end = c.outputStartMs + (c.sourceEndMs - c.sourceStartMs) / spd;
        return t > c.outputStartMs + 250 && t < end - 250;
      });
      if (idx < 0) return;
      const c = d.clips[idx];
      const spd = Math.max(0.25, c.speed || 1);
      const splitSrc = Math.round(c.sourceStartMs + (t - c.outputStartMs) * spd);
      const first = { ...c, sourceEndMs: splitSrc };
      const second = {
        ...JSON.parse(JSON.stringify(c)),
        id: `${c.id}_s${Date.now().toString(36)}`,
        label: `${c.label} (2)`,
        sourceStartMs: splitSrc,
        outputStartMs: t,
      };
      d.clips.splice(idx, 1, first, second);
    });
  },

  applyPreset: (presetId) => {
    const preset = get().presets.find((p) => p.id === presetId);
    if (!preset) return;
    get().mutateProject((d) => {
      Object.assign(d.screen, preset.screen, { presetId });
      Object.assign(d.camera, preset.camera);
    });
  },

  saveCustomPreset: (name) => {
    const proj = get().project;
    if (!proj) return;
    const id = `custom_${Date.now().toString(36)}`;
    const nextPreset: StudioPreset = {
      id,
      name,
      screen: { ...proj.screen, presetId: id },
      camera: { ...proj.camera },
    };
    set((s) => ({ presets: [...s.presets, nextPreset] }));
    get().updateScreen({ presetId: id });
  },

  saveCurrentProjectToDisk: async () => {
    const { project, enginePort } = get();
    if (!project) return;
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/projects/save`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project }),
      });
      const json = await res.json();
      if (json.ok && json.project) {
        set((s) =>
          s.project && s.project.id === json.project.id
            ? { project: { ...s.project, saved: true, updatedAt: json.project.updatedAt } }
            : {},
        );
      }
    } catch {
      // ignore background save errors
    }
  },
}));
