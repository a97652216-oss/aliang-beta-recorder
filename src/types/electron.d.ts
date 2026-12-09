export interface CaptureSourceItem {
  id: string;
  kind: "display" | "window";
  title: string;
  appName: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CaptureDeviceItem {
  id: string;
  name: string;
}

export interface StartRecordOptions {
  sourceKind: "display" | "window";
  sourceId: string;
  fps?: number;
  maxWidth?: number;
  cameraPreview?: boolean;
  systemAudio?: boolean;
  micId?: string | null;
  cameraId?: string | null;
  voiceOnly?: boolean;
  projectId?: string | null;
  teleprompterText?: string;
  excludeWhiteboard?: boolean;
  excludeAppNames?: string[];
  excludeBundleIds?: string[];
}

export interface WhiteboardStatusInfo {
  ok: boolean;
  installed: boolean;
  appPath: string;
  appName: string;
  bundleId: string;
  version: string;
  serverPort: number | null;
  stealthSupported: boolean;
}

export type WhiteboardTimelineLayout = "horizontal" | "vertical";
export type WhiteboardMode = "timeline" | "mindmap";

export interface WhiteboardOutlinePayload {
  title?: string;
  outlineText?: string;
  chapters?: Array<{ title: string; startMs?: number }>;
  stealth?: boolean;
  mode?: WhiteboardMode;
  layout?: WhiteboardTimelineLayout;
}

export interface AliangElectronAPI {
  platform: string;
  getEnginePort: () => Promise<number>;
  getPermissions: () => Promise<Record<string, unknown>>;
  openPrivacySettings: (kind: string) => Promise<void>;
  listSources: () => Promise<{ ok: boolean; sources: CaptureSourceItem[]; error?: string }>;
  listDevices: () => Promise<{ ok: boolean; cameras: CaptureDeviceItem[]; microphones: CaptureDeviceItem[] }>;
  startRecording: (opts: StartRecordOptions) => Promise<Record<string, unknown>>;
  stopRecording: () => Promise<Record<string, unknown>>;
  pauseRecording: () => Promise<Record<string, unknown>>;
  cancelRecording: () => Promise<Record<string, unknown>>;
  getRecordingStatus: () => Promise<Record<string, unknown>>;
  toggleTeleprompter: (show?: boolean) => Promise<boolean>;
  syncTeleprompter: (payload: Record<string, unknown>) => void;
  onTeleprompterSync: (cb: (payload: Record<string, unknown>) => void) => () => void;
  setTeleprompterClickThrough: (ignore: boolean) => void;
  dockTeleprompterToCamera?: () => Promise<{ ok: boolean; bounds?: { x: number; y: number; width: number; height: number } }>;
  setTeleprompterAlwaysOnTop?: (pinned: boolean) => Promise<{ ok: boolean; alwaysOnTop: boolean }>;
  onRecordingFinished: (cb: (result: Record<string, unknown>) => void) => () => void;
  onRecordingTick: (cb: (status: Record<string, unknown>) => void) => () => void;
  pickSavePath: (defaultName: string, filters: { name: string; extensions: string[] }[]) => Promise<string | null>;
  pickOpenFile: (filters: { name: string; extensions: string[] }[]) => Promise<string | null>;
  pickFolder: () => Promise<string | null>;
  revealPath: (filePath: string) => Promise<void>;
  windowAction?: (action: "minimize" | "maximize" | "close") => Promise<{ ok: boolean; maximized?: boolean }>;
  syncWindowAppearance?: (opts: { themeMode: "dark" | "light" | "system"; resolvedTheme: "dark" | "light" }) => void;
  getWhiteboardStatus?: () => Promise<WhiteboardStatusInfo>;
  exportWhiteboardOutline?: (opts?: WhiteboardOutlinePayload) => Promise<Record<string, unknown>>;
  launchWhiteboardPrompter?: (opts?: WhiteboardOutlinePayload) => Promise<Record<string, unknown>>;
}

declare global {
  interface Window {
    aliangAPI?: AliangElectronAPI;
  }
}
