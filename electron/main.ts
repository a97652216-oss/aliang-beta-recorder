import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, Menu, nativeImage, nativeTheme, screen, shell, systemPreferences, Tray } from "electron";
import { ChildProcess, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { CrossPlatformCaptureManager, StartCaptureArgs } from "./platform/capture-manager";
import {
  buildCloverboardLaunchArgs,
  WhiteboardOutlineOptions,
  writeCloverboardInbox,
} from "./platform/whiteboard-bridge";
import { computeCameraDockBounds } from "./platform/teleprompter-layout";

const APP_ROOT = path.resolve(__dirname, "..");
const UNPACKED_ROOT = APP_ROOT.includes("app.asar")
  ? APP_ROOT.replace(/app\.asar(?=[\\/]|$)/, "app.asar.unpacked")
  : APP_ROOT;
const ENGINE_PORT = Number(process.env.ALIANG_ENGINE_PORT || "5211");
if (!Number.isInteger(ENGINE_PORT) || ENGINE_PORT < 1 || ENGINE_PORT > 65535) {
  throw new Error("ALIANG_ENGINE_PORT must be an integer between 1 and 65535");
}
const IS_DEV = !app.isPackaged && process.env.NODE_ENV !== "production";

let mainWindow: BrowserWindow | null = null;
let teleprompterWindow: BrowserWindow | null = null;
let recorderBarWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let engineProc: ChildProcess | null = null;
let tickTimer: NodeJS.Timeout | null = null;
let stopOperation: Promise<Record<string, unknown>> | null = null;

const captureManager = new CrossPlatformCaptureManager(UNPACKED_ROOT);

function resolvePythonBin(): string {
  if (process.env.ALIANG_PYTHON_BIN && fs.existsSync(process.env.ALIANG_PYTHON_BIN)) {
    return process.env.ALIANG_PYTHON_BIN;
  }
  if (process.platform === "win32") return "python";
  const candidates = [
    "/opt/homebrew/bin/python3",
    "/usr/local/bin/python3",
    "/usr/bin/python3",
    "python3",
  ];
  return candidates.find((p) => (p.includes("/") ? fs.existsSync(p) : true)) || "python3";
}

interface WhiteboardStatus {
  ok: boolean;
  installed: boolean;
  appPath: string;
  appName: string;
  bundleId: string;
  version: string;
  serverPort: number | null;
  stealthSupported: boolean;
}

function readPlistString(xml: string, key: string): string {
  const match = xml.match(new RegExp(`<key>${key}</key>\\s*<string>([^<]+)</string>`));
  return match ? match[1].trim() : "";
}

function readPlistInt(xml: string, key: string): number | null {
  const match = xml.match(new RegExp(`<key>${key}</key>\\s*<integer>(\\d+)</integer>`));
  return match ? Number(match[1]) : null;
}

function detectWhiteboardApp(): WhiteboardStatus {
  const candidates = [
    process.env.ALIANG_WHITEBOARD_APP_PATH || "",
    "/Applications/手写白板.app",
    path.join(os.homedir(), "Applications", "手写白板.app"),
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(p)) || "";
  if (!found) {
    return {
      ok: true,
      installed: false,
      appPath: candidates[0] || "/Applications/手写白板.app",
      appName: "手写白板",
      bundleId: "",
      version: "",
      serverPort: null,
      stealthSupported: process.platform === "darwin",
    };
  }
  let bundleId = "";
  let version = "";
  let appName = path.basename(found, ".app");
  let serverPort: number | null = null;
  const plistPath = path.join(found, "Contents", "Info.plist");
  if (fs.existsSync(plistPath)) {
    try {
      const xml = fs.readFileSync(plistPath, "utf8");
      bundleId = readPlistString(xml, "CFBundleIdentifier");
      version = readPlistString(xml, "CFBundleShortVersionString");
      appName = readPlistString(xml, "CFBundleDisplayName") || readPlistString(xml, "CFBundleName") || appName;
      serverPort = readPlistInt(xml, "WBServerPort");
    } catch {}
  }
  return {
    ok: true,
    installed: true,
    appPath: found,
    appName,
    bundleId,
    version,
    serverPort,
    stealthSupported: process.platform === "darwin",
  };
}

function writeWhiteboardOutline(opts?: WhiteboardOutlineOptions) {
  const result = writeCloverboardInbox(opts);
  try {
    clipboard.writeText(result.markdown);
  } catch {}
  return result;
}

function startPythonEngine(): Promise<number> {
  return new Promise((resolve) => {
    const script = path.join(UNPACKED_ROOT, "engine", "server.py");
    engineProc = spawn(resolvePythonBin(), [script, "--port", String(ENGINE_PORT)], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let resolved = false;
    const fallbackTimer = setTimeout(() => {
      if (!resolved) {
        resolved = true;
        resolve(ENGINE_PORT);
      }
    }, 2500);

    engineProc.stdout?.on("data", (d: Buffer) => {
      for (const ln of d.toString("utf8").split("\n")) {
        if (!ln.trim().startsWith("{")) continue;
        try {
          const msg = JSON.parse(ln.trim());
          if (!resolved && msg.ok && msg.port) {
            clearTimeout(fallbackTimer);
            resolved = true;
            resolve(Number(msg.port));
          }
        } catch {}
      }
    });
  });
}

function postEngineJson(urlPath: string, payload: Record<string, unknown>): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const raw = Buffer.from(JSON.stringify(payload), "utf8");
    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: ENGINE_PORT,
        path: urlPath,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": raw.length,
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          try {
            resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
          } catch (e) {
            reject(e);
          }
        });
      },
    );
    req.on("error", reject);
    req.write(raw);
    req.end();
  });
}

function uiUrl(query = ""): string {
  if (IS_DEV) {
    return `http://127.0.0.1:5199/${query}`;
  }
  const indexPath = path.join(APP_ROOT, "dist", "index.html");
  return `file://${indexPath}${query}`;
}

function createMainWindow(): void {
  const iconPath = path.join(APP_ROOT, "assets", "icon.png");
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1120,
    minHeight: 720,
    title: "阿良Beta-1",
    icon: fs.existsSync(iconPath) ? iconPath : undefined,
    backgroundColor: "#202127",
    ...(process.platform === "darwin"
      ? {
          titleBarStyle: "hiddenInset" as const,
          trafficLightPosition: { x: 16, y: 21 },
          vibrancy: "under-window" as const,
          visualEffectState: "active" as const,
        }
      : {
          titleBarStyle: "hidden" as const,
          titleBarOverlay: { color: "#202127", symbolColor: "#f5f5f7", height: 56 },
        }),
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
    },
  });

  mainWindow.loadURL(uiUrl());
  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function dockTeleprompterToCamera(): { ok: boolean; bounds?: { x: number; y: number; width: number; height: number } } {
  if (!teleprompterWindow || teleprompterWindow.isDestroyed()) {
    return { ok: false };
  }
  const current = teleprompterWindow.getBounds();
  const display = screen.getDisplayMatching(current) || screen.getPrimaryDisplay();
  const bounds = computeCameraDockBounds(display.workArea, current.width, current.height);
  teleprompterWindow.setBounds(bounds, true);
  teleprompterWindow.setAlwaysOnTop(true, process.platform === "darwin" ? "floating" : "screen-saver");
  return { ok: true, bounds };
}

function createTeleprompterWindow(): void {
  if (teleprompterWindow && !teleprompterWindow.isDestroyed()) {
    teleprompterWindow.show();
    return;
  }
  const primaryWorkArea = screen.getPrimaryDisplay().workArea;
  const dockBounds = computeCameraDockBounds(primaryWorkArea);
  teleprompterWindow = new BrowserWindow({
    x: dockBounds.x,
    y: dockBounds.y,
    width: dockBounds.width,
    height: dockBounds.height,
    minWidth: 360,
    minHeight: 160,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    hasShadow: false,
    resizable: true,
    skipTaskbar: true,
    title: "阿良Beta-1 · 隐身提词器",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  // Core anti-leak protection: NSWindow.sharingType = .none on macOS & WDA_EXCLUDEFROMCAPTURE on Windows
  teleprompterWindow.setContentProtection(true);
  teleprompterWindow.setAlwaysOnTop(true, process.platform === "darwin" ? "floating" : "screen-saver");
  if (process.platform === "darwin") {
    teleprompterWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  teleprompterWindow.loadURL(uiUrl("?window=teleprompter"));
  teleprompterWindow.on("closed", () => {
    teleprompterWindow = null;
  });
}

function showRecorderBar(): void {
  if (recorderBarWindow && !recorderBarWindow.isDestroyed()) {
    recorderBarWindow.showInactive();
    return;
  }
  recorderBarWindow = new BrowserWindow({
    width: 590,
    height: 92,
    show: false,
    focusable: false,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    hasShadow: true,
    resizable: false,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  recorderBarWindow.setContentProtection(true);
  if (process.platform === "darwin") {
    recorderBarWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }
  recorderBarWindow.loadURL(uiUrl("?window=recorderBar"));
  recorderBarWindow.webContents.once("did-finish-load", () => {
    recorderBarWindow?.webContents.send("capture:tick", captureManager.status());
  });
  recorderBarWindow.once("ready-to-show", () => recorderBarWindow?.showInactive());
  recorderBarWindow.on("closed", () => {
    recorderBarWindow = null;
  });
}

function hideRecorderBar(): void {
  if (recorderBarWindow && !recorderBarWindow.isDestroyed()) {
    recorderBarWindow.close();
  }
  recorderBarWindow = null;
}

function handleStopRecording(discard = false): Promise<Record<string, unknown>> {
  if (stopOperation) return stopOperation;
  if (discard && !captureManager.isRecording()) {
    captureManager.release(false);
    hideRecorderBar();
    return Promise.resolve({ ok: true, cancelled: true });
  }
  stopOperation = (async () => {
    try {
      const cap = await captureManager.stop();
      if (discard) {
        captureManager.release(true);
        mainWindow?.webContents.send("capture:finished", { ok: true, cancelled: true });
        hideRecorderBar();
        return { ok: true, cancelled: true };
      }
      if (!cap.ok) {
        recorderBarWindow?.webContents.send("capture:tick", { ...captureManager.status(), stopping: false, error: cap.error });
        captureManager.release(false);
        return cap;
      }
      const created = await postEngineJson("/api/projects/create-from-capture", {
        projectId: cap.projectId || undefined,
        screenPath: cap.screenPath,
        cameraPath: cap.cameraPath,
        micPath: cap.micPath,
        sysAudioPath: cap.sysAudioPath,
        eventsPath: cap.eventsPath,
        teleprompterText: cap.teleprompterText,
      });
      if (created.ok) { captureManager.release(true); hideRecorderBar(); }
      else {
        captureManager.release(false);
        recorderBarWindow?.webContents.send("capture:tick", { stopping: false, error: created.error || "工程保存失败，临时素材已保留" });
      }
      mainWindow?.webContents.send("capture:finished", created);
      return created;
    } catch (error) {
      captureManager.release(false);
      const result = { ok: false, error: `工程保存失败，临时素材已保留：${String(error)}` };
      recorderBarWindow?.webContents.send("capture:tick", { stopping: false, error: result.error });
      return result;
    } finally {
      if (tickTimer) clearInterval(tickTimer);
      tickTimer = null;
      stopOperation = null;
    }
  })();
  return stopOperation;
}

function registerIpc(): void {
  ipcMain.handle("engine:getPort", () => ENGINE_PORT);
  ipcMain.handle("capture:permissions", () => captureManager.permissions());
  ipcMain.handle("capture:openPrivacy", async (_ev, kind: string) => {
    if (process.platform !== "darwin") return;
    if (kind === "camera" || kind === "microphone") {
      const status = systemPreferences.getMediaAccessStatus(kind);
      if (status === "not-determined") {
        await systemPreferences.askForMediaAccess(kind);
        return;
      }
    }
    const panes: Record<string, string> = { screenRecording: "ScreenCapture", accessibility: "Accessibility", camera: "Camera", microphone: "Microphone" };
    if (panes[kind]) return shell.openExternal(`x-apple.systempreferences:com.apple.preference.security?Privacy_${panes[kind]}`);
  });
  ipcMain.handle("capture:sources", () => captureManager.sources());
  ipcMain.handle("capture:devices", () => captureManager.devices());
  ipcMain.handle("capture:status", () => captureManager.status());

  ipcMain.handle("capture:start", async (_ev, opts: StartCaptureArgs) => {
    const startOpts: StartCaptureArgs = { ...opts };
    if (opts.excludeWhiteboard !== false) {
      const wb = detectWhiteboardApp();
      const appNames = new Set(startOpts.excludeAppNames || []);
      const bundleIds = new Set(startOpts.excludeBundleIds || []);
      appNames.add(wb.appName || "手写白板");
      if (wb.bundleId) bundleIds.add(wb.bundleId);
      startOpts.excludeAppNames = Array.from(appNames);
      startOpts.excludeBundleIds = Array.from(bundleIds);
    }
    const res = await captureManager.start(startOpts);
    if (res.ok) {
      if (tickTimer) clearInterval(tickTimer);
      showRecorderBar();
      tickTimer = setInterval(() => {
        const st = captureManager.status();
        recorderBarWindow?.webContents.send("capture:tick", st);
        mainWindow?.webContents.send("capture:tick", st);
      }, 250);
    }
    else captureManager.release(false);
    return res;
  });

  ipcMain.handle("whiteboard:status", () => detectWhiteboardApp());

  ipcMain.handle("whiteboard:exportOutline", (_ev, opts?: WhiteboardOutlineOptions) => {
    const { inboxPath, outlinePath, markdown, payload, deepLinkUrl } = writeWhiteboardOutline(opts);
    return {
      ok: true,
      inboxPath,
      outlinePath,
      deepLinkUrl,
      mode: payload.mode,
      layout: payload.layout,
      stealth: payload.stealth,
      nodeCount: payload.nodes.length,
      frameworkTags: payload.nodes.map((n) => n.label),
      copiedToClipboard: true,
      charCount: markdown.length,
    };
  });

  ipcMain.handle("whiteboard:launch", (_ev, opts?: WhiteboardOutlineOptions) => {
    const status = detectWhiteboardApp();
    const { inboxPath, outlinePath, markdown, payload, deepLinkUrl } = writeWhiteboardOutline(opts);
    const stealth = payload.stealth;
    if (!status.installed) {
      return {
        ok: false,
        installed: false,
        appPath: status.appPath,
        inboxPath,
        outlinePath,
        deepLinkUrl,
        mode: payload.mode,
        layout: payload.layout,
        nodeCount: payload.nodes.length,
        frameworkTags: payload.nodes.map((n) => n.label),
        copiedToClipboard: true,
        error: `未检测到手写白板应用（${status.appPath}），已先写入 ~/.cloverboard/inbox.json 并复制大纲到剪贴板`,
      };
    }
    const { command, args } = buildCloverboardLaunchArgs({
      stealth,
      mode: payload.mode,
      layout: payload.layout,
    });
    try {
      const child = spawn(command, args, { detached: true, stdio: "ignore" });
      child.unref();
      return {
        ok: true,
        installed: true,
        launchMethod: "url-scheme",
        deepLinkUrl,
        appPath: status.appPath,
        appName: status.appName,
        bundleId: status.bundleId,
        inboxPath,
        outlinePath,
        mode: payload.mode,
        layout: payload.layout,
        nodeCount: payload.nodes.length,
        frameworkTags: payload.nodes.map((n) => n.label),
        charCount: markdown.length,
        copiedToClipboard: true,
        stealthExcluded: stealth,
      };
    } catch (e) {
      return {
        ok: false,
        installed: true,
        appPath: status.appPath,
        inboxPath,
        outlinePath,
        deepLinkUrl,
        copiedToClipboard: true,
        error: `唤起手写白板失败：${String(e)}`,
      };
    }
  });

  ipcMain.handle("capture:stop", () => handleStopRecording());
  ipcMain.handle("capture:pause", async () => {
    const res = await captureManager.togglePause();
    const st = captureManager.status();
    recorderBarWindow?.webContents.send("capture:tick", st);
    mainWindow?.webContents.send("capture:tick", st);
    return res;
  });
  ipcMain.handle("capture:cancel", () => handleStopRecording(true));

  ipcMain.handle("teleprompter:toggle", (_ev, show?: boolean) => {
    const visible = teleprompterWindow && !teleprompterWindow.isDestroyed() && teleprompterWindow.isVisible();
    const shouldShow = show ?? !visible;
    if (shouldShow) {
      createTeleprompterWindow();
      return true;
    }
    teleprompterWindow?.hide();
    return false;
  });

  ipcMain.on("teleprompter:sync", (_ev, payload) => {
    teleprompterWindow?.webContents.send("teleprompter:state", payload);
    mainWindow?.webContents.send("teleprompter:state", payload);
  });

  ipcMain.on("teleprompter:clickThrough", (_ev, ignore: boolean) => {
    teleprompterWindow?.setIgnoreMouseEvents(Boolean(ignore), { forward: true });
  });

  ipcMain.handle("teleprompter:dockCamera", () => dockTeleprompterToCamera());

  ipcMain.handle("teleprompter:setAlwaysOnTop", (_ev, pinned: boolean) => {
    const next = Boolean(pinned);
    if (teleprompterWindow && !teleprompterWindow.isDestroyed()) {
      teleprompterWindow.setAlwaysOnTop(next, next ? (process.platform === "darwin" ? "floating" : "screen-saver") : "normal");
      return { ok: true, alwaysOnTop: next };
    }
    return { ok: false, alwaysOnTop: next };
  });

  ipcMain.handle("dialog:save", async (_ev, { defaultName, filters }) => {
    const win = mainWindow || BrowserWindow.getFocusedWindow();
    const res = await dialog.showSaveDialog(win!, { defaultPath: defaultName, filters });
    return res.canceled ? null : res.filePath;
  });

  ipcMain.handle("dialog:openFile", async (_ev, { filters }) => {
    const win = mainWindow || BrowserWindow.getFocusedWindow();
    const res = await dialog.showOpenDialog(win!, { properties: ["openFile"], filters });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  ipcMain.handle("dialog:openFolder", async () => {
    const win = mainWindow || BrowserWindow.getFocusedWindow();
    const res = await dialog.showOpenDialog(win!, { properties: ["openDirectory"] });
    return res.canceled ? null : res.filePaths[0] || null;
  });

  ipcMain.handle("shell:reveal", (_ev, filePath: string) => {
    if (filePath) shell.showItemInFolder(filePath);
  });

  ipcMain.handle("window:action", (_ev, action: "minimize" | "maximize" | "close") => {
    const win = mainWindow || BrowserWindow.getFocusedWindow();
    if (!win || win.isDestroyed()) return { ok: false };
    if (action === "minimize") win.minimize();
    else if (action === "maximize") {
      if (win.isMaximized()) win.unmaximize();
      else win.maximize();
    } else if (action === "close") win.close();
    return { ok: true, maximized: win.isMaximized() };
  });

  ipcMain.on("window:syncAppearance", (_ev, opts: { themeMode?: string; resolvedTheme?: string }) => {
    const mode = opts?.themeMode;
    if (mode === "dark" || mode === "light" || mode === "system") {
      nativeTheme.themeSource = mode;
    }
    const isLight = opts?.resolvedTheme === "light";
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(isLight ? "#F5F5F7" : "#202127");
      if (process.platform === "win32") {
        mainWindow.setTitleBarOverlay({
          color: isLight ? "#F5F5F7" : "#202127",
          symbolColor: isLight ? "#111317" : "#f5f5f7",
          height: 56,
        });
      }
    }
  });
}

app.whenReady().then(async () => {
  await startPythonEngine();
  registerIpc();
  createMainWindow();

  try {
    const icon = nativeImage.createEmpty();
    tray = new Tray(icon);
    tray.setTitle("阿良");
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: "打开 阿良Beta-1", click: () => mainWindow?.show() },
        { label: "显示/隐藏 提词器", click: () => createTeleprompterWindow() },
        { type: "separator" },
        { label: "退出", role: "quit" },
      ]),
    );
  } catch {
    // Tray optional in headless Linux/environments
  }

  globalShortcut.register("CommandOrControl+Shift+T", () => {
    if (teleprompterWindow && teleprompterWindow.isVisible()) {
      teleprompterWindow.hide();
    } else {
      createTeleprompterWindow();
    }
  });

  globalShortcut.register("CommandOrControl+Shift+R", () => {
    if (captureManager.isRecording()) {
      void handleStopRecording();
    } else {
      mainWindow?.show();
    }
  });
  globalShortcut.register("CommandOrControl+Shift+P", () => {
    void captureManager.togglePause().then(() => {
      const st = captureManager.status();
      recorderBarWindow?.webContents.send("capture:tick", st);
      mainWindow?.webContents.send("capture:tick", st);
    });
  });
  globalShortcut.register("CommandOrControl+Shift+Escape", () => {
    if (captureManager.isRecording()) void handleStopRecording(true);
  });
});

app.on("will-quit", () => {
  globalShortcut.unregisterAll();
  if (engineProc) {
    try {
      engineProc.kill();
    } catch {}
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (!mainWindow) createMainWindow();
});
