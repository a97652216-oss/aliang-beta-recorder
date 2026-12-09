import { contextBridge, ipcRenderer } from "electron";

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

contextBridge.exposeInMainWorld("aliangAPI", {
  platform: process.platform,
  getEnginePort: () => ipcRenderer.invoke("engine:getPort") as Promise<number>,
  getPermissions: () => ipcRenderer.invoke("capture:permissions"),
  openPrivacySettings: (kind: string) => ipcRenderer.invoke("capture:openPrivacy", kind),
  listSources: () => ipcRenderer.invoke("capture:sources") as Promise<{ ok: boolean; sources: CaptureSourceItem[]; error?: string }>,
  listDevices: () => ipcRenderer.invoke("capture:devices") as Promise<{ ok: boolean; cameras: CaptureDeviceItem[]; microphones: CaptureDeviceItem[] }>,
  startRecording: (opts: StartRecordOptions) => ipcRenderer.invoke("capture:start", opts),
  stopRecording: () => ipcRenderer.invoke("capture:stop"),
  pauseRecording: () => ipcRenderer.invoke("capture:pause"),
  cancelRecording: () => ipcRenderer.invoke("capture:cancel"),
  getRecordingStatus: () => ipcRenderer.invoke("capture:status"),
  toggleTeleprompter: (show?: boolean) => ipcRenderer.invoke("teleprompter:toggle", show),
  syncTeleprompter: (payload: Record<string, unknown>) => ipcRenderer.send("teleprompter:sync", payload),
  onTeleprompterSync: (cb: (payload: Record<string, unknown>) => void) => {
    const handler = (_: unknown, data: Record<string, unknown>) => cb(data);
    ipcRenderer.on("teleprompter:state", handler);
    return () => ipcRenderer.removeListener("teleprompter:state", handler);
  },
  setTeleprompterClickThrough: (ignore: boolean) => ipcRenderer.send("teleprompter:clickThrough", ignore),
  dockTeleprompterToCamera: () => ipcRenderer.invoke("teleprompter:dockCamera") as Promise<{ ok: boolean; bounds?: { x: number; y: number; width: number; height: number } }>,
  setTeleprompterAlwaysOnTop: (pinned: boolean) => ipcRenderer.invoke("teleprompter:setAlwaysOnTop", pinned) as Promise<{ ok: boolean; alwaysOnTop: boolean }>,
  onRecordingFinished: (cb: (result: Record<string, unknown>) => void) => {
    const handler = (_: unknown, data: Record<string, unknown>) => cb(data);
    ipcRenderer.on("capture:finished", handler);
    return () => ipcRenderer.removeListener("capture:finished", handler);
  },
  onRecordingTick: (cb: (status: Record<string, unknown>) => void) => {
    const handler = (_: unknown, data: Record<string, unknown>) => cb(data);
    ipcRenderer.on("capture:tick", handler);
    return () => ipcRenderer.removeListener("capture:tick", handler);
  },
  pickSavePath: (defaultName: string, filters: { name: string; extensions: string[] }[]) =>
    ipcRenderer.invoke("dialog:save", { defaultName, filters }) as Promise<string | null>,
  pickOpenFile: (filters: { name: string; extensions: string[] }[]) =>
    ipcRenderer.invoke("dialog:openFile", { filters }) as Promise<string | null>,
  pickFolder: () => ipcRenderer.invoke("dialog:openFolder") as Promise<string | null>,
  revealPath: (filePath: string) => ipcRenderer.invoke("shell:reveal", filePath),
  windowAction: (action: "minimize" | "maximize" | "close") => ipcRenderer.invoke("window:action", action),
  syncWindowAppearance: (opts: { themeMode: "dark" | "light" | "system"; resolvedTheme: "dark" | "light" }) =>
    ipcRenderer.send("window:syncAppearance", opts),
  getWhiteboardStatus: () => ipcRenderer.invoke("whiteboard:status"),
  exportWhiteboardOutline: (opts?: {
    title?: string;
    outlineText?: string;
    chapters?: Array<{ title: string; startMs?: number }>;
    stealth?: boolean;
    mode?: "timeline" | "mindmap";
    layout?: "horizontal" | "vertical";
  }) => ipcRenderer.invoke("whiteboard:exportOutline", opts),
  launchWhiteboardPrompter: (opts?: {
    title?: string;
    outlineText?: string;
    chapters?: Array<{ title: string; startMs?: number }>;
    stealth?: boolean;
    mode?: "timeline" | "mindmap";
    layout?: "horizontal" | "vertical";
  }) => ipcRenderer.invoke("whiteboard:launch", opts),
});
