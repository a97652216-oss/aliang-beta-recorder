import { ChildProcessWithoutNullStreams, execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export interface StartCaptureArgs {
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

export class CrossPlatformCaptureManager {
  private readonly appRoot: string;
  private activeProc: ChildProcessWithoutNullStreams | null = null;
  private activeOutDir: string | null = null;
  private activeStartedAt = 0;
  private activeOpts: StartCaptureArgs | null = null;
  private pausedAt = 0;
  private pausedMs = 0;
  private micLevel = 0;
  private levelAt = 0;
  private preview = "";
  private stopPromise: Promise<Record<string, unknown>> | null = null;
  private controlPending = false;
  private lastResult: Record<string, unknown> | null = null;
  private phase: "idle" | "recording" | "finalizing" = "idle";

  constructor(appRoot: string) {
    this.appRoot = appRoot;
  }

  private macBinaryPath(): string {
    return path.join(this.appRoot, "native", "macos", "bin", "aliang-mac-capture");
  }

  private winFallbackScript(): string {
    return path.join(this.appRoot, "native", "windows", "win_capture_fallback.py");
  }

  private pythonBin(): string {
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

  private async runHelperJson(args: string[]): Promise<Record<string, unknown>> {
    if (process.platform === "darwin") {
      const bin = this.macBinaryPath();
      if (!fs.existsSync(bin)) {
        return { ok: false, error: "macOS 原生采集器未编译，请运行 bash native/macos/build.sh" };
      }
      const { stdout } = await execFileAsync(bin, args, { maxBuffer: 4 * 1024 * 1024 });
      return JSON.parse(stdout.trim().split("\n").pop() || "{}");
    }
    if (process.platform === "win32") {
      const { stdout } = await execFileAsync(this.pythonBin(), [this.winFallbackScript(), ...args], {
        maxBuffer: 4 * 1024 * 1024,
      });
      return JSON.parse(stdout.trim().split("\n").pop() || "{}");
    }
    return { ok: false, error: `暂不支持当前系统: ${process.platform}` };
  }

  async permissions(): Promise<Record<string, unknown>> {
    return this.runHelperJson(["permissions"]).catch((e) => ({ ok: false, error: String(e) }));
  }

  async devices(): Promise<Record<string, unknown>> {
    return this.runHelperJson(["devices"]).catch((e) => ({ ok: false, cameras: [], microphones: [], error: String(e) }));
  }

  async sources(): Promise<Record<string, unknown>> {
    return this.runHelperJson(["sources"]).catch((e) => ({ ok: false, sources: [], error: String(e) }));
  }

  isRecording(): boolean {
    return this.activeProc !== null;
  }

  status(): Record<string, unknown> {
    return {
      recording: this.activeProc !== null,
      elapsedMs: this.activeProc ? (this.pausedAt || Date.now()) - this.activeStartedAt - this.pausedMs : 0,
      paused: this.pausedAt > 0,
      stopping: this.stopPromise !== null,
      phase: this.stopPromise ? "finalizing" : this.phase,
      micLevel: this.pausedAt || Date.now() - this.levelAt > 500 ? 0 : this.micLevel,
      cameraPreview: this.preview,
      heartbeatAt: Date.now(),
      sourceTitle: this.activeOpts?.sourceId || "",
    };
  }

  async start(opts: StartCaptureArgs): Promise<Record<string, unknown>> {
    if (this.activeProc || this.stopPromise) {
      return { ok: false, error: "当前正在录制中" };
    }
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "aliang_rec_"));
    const args = [
      "record",
      "--source-kind", opts.sourceKind || "display",
      "--source-id", opts.sourceId || "1",
      "--out-dir", outDir,
      "--fps", String(opts.fps || 60),
      "--max-width", String(opts.maxWidth || 3840),
    ];
    if (opts.systemAudio) args.push("--system-audio");
    if (opts.micId) args.push("--mic-id", opts.micId);
    if (opts.cameraId) args.push("--camera-id", opts.cameraId);
    if (opts.voiceOnly) args.push("--voice-only");
    if (opts.cameraPreview) args.push("--camera-preview");
    if (opts.excludeAppNames?.length) args.push("--exclude-app-names", opts.excludeAppNames.join(","));
    if (opts.excludeBundleIds?.length) args.push("--exclude-bundle-ids", opts.excludeBundleIds.join(","));

    let proc: ChildProcessWithoutNullStreams;
    if (process.platform === "darwin") {
      proc = spawn(this.macBinaryPath(), args, { stdio: ["pipe", "pipe", "pipe"] });
    } else if (process.platform === "win32") {
      proc = spawn(this.pythonBin(), [this.winFallbackScript(), ...args], { stdio: ["pipe", "pipe", "pipe"] });
    } else {
      throw new Error(`Unsupported platform: ${process.platform}`);
    }

    this.activeProc = proc;
    this.activeOutDir = outDir;
    this.activeStartedAt = Date.now();
    this.activeOpts = opts;
    this.pausedAt = this.pausedMs = this.micLevel = 0;
    this.preview = "";
    this.lastResult = null;
    this.phase = "recording";

    return await new Promise((resolve) => {
      let resolved = false;
      let errBuf = "";
      let stdoutBuf = "";
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          proc.kill("SIGTERM");
          resolve({ ok: false, error: "启动录制超时，请检查权限", outDir });
        }
      }, 20000);

      proc.stdout.on("data", (chunk: Buffer) => {
        stdoutBuf += chunk.toString("utf8");
        const lines = stdoutBuf.split("\n");
        stdoutBuf = lines.pop() || "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("{")) continue;
          try {
            const msg = JSON.parse(trimmed);
            if (msg.status === "level") { this.micLevel = Number(msg.micLevel) || 0; this.levelAt = Date.now(); }
            if (msg.status === "preview" && opts.cameraPreview) {
              try { this.preview = `data:image/jpeg;base64,${fs.readFileSync(path.join(outDir, "preview.jpg")).toString("base64")}`; } catch {}
            }
            if (msg.status === "stopped" || msg.ok === false) this.lastResult = msg;
            if (!resolved && (msg.status === "recording" || msg.ok === false)) {
              clearTimeout(timer);
              resolved = true;
              this.activeStartedAt = Date.now() - Number(msg.elapsedMs || 0);
              if (msg.ok === false) {
                this.activeProc = null;
              }
              resolve(msg);
            }
          } catch {
            // ignore non-json line
          }
        }
      });

      proc.stderr.on("data", (chunk: Buffer) => {
        errBuf = (errBuf + chunk.toString("utf8")).slice(-16000);
      });

      proc.on("error", (e) => {
        clearTimeout(timer);
        this.activeProc = null;
        this.lastResult = { ok: false, error: String(e), outDir };
        if (!resolved) { resolved = true; resolve(this.lastResult); }
      });

      proc.on("exit", (code) => {
        if (!this.stopPromise) this.activeProc = null;
        if (!this.lastResult) this.lastResult = { ok: false, error: errBuf.trim() || `采集进程提前退出 (${code})`, outDir };
        if (!resolved) {
          clearTimeout(timer);
          resolved = true;
          this.activeProc = null;
          resolve({ ok: false, error: errBuf.trim() || `采集进程提前退出 (${code})` });
        }
      });
    });
  }

  async togglePause(): Promise<Record<string, unknown>> {
    const proc = this.activeProc;
    if (!proc || this.stopPromise || this.controlPending) return { ok: false, error: "当前无法暂停或继续" };
    if (process.platform !== "darwin") return { ok: false, error: "当前平台尚不支持暂停" };
    this.controlPending = true;
    const pause = !this.pausedAt;
    return new Promise((resolve) => {
      let buffer = "";
      const finish = (result: Record<string, unknown>) => {
        clearTimeout(timer); proc.stdout.off("data", onData); this.controlPending = false;
        if (result.ok) {
          if (pause) this.pausedAt = Date.now();
          else { this.pausedMs += Date.now() - this.pausedAt; this.pausedAt = 0; }
          this.activeStartedAt = (this.pausedAt || Date.now()) - this.pausedMs - Number(result.elapsedMs || 0);
        }
        resolve(result);
      };
      const onData = (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        const lines = buffer.split("\n"); buffer = lines.pop() || "";
        for (const line of lines) {
          try { const msg = JSON.parse(line); if (msg.status === (pause ? "paused" : "recording") || msg.ok === false) finish(msg); } catch {}
        }
      };
      const timer = setTimeout(() => finish({ ok: false, error: "暂停状态确认超时" }), 5000);
      proc.stdout.on("data", onData);
      proc.stdin.write(pause ? "PAUSE\n" : "RESUME\n");
    });
  }

  stop(): Promise<Record<string, unknown>> {
    if (!this.stopPromise) this.stopPromise = this.stopInternal();
    return this.stopPromise;
  }

  private async stopInternal(): Promise<Record<string, unknown>> {
    const proc = this.activeProc;
    const outDir = this.activeOutDir;
    const opts = this.activeOpts;
    if (!outDir || (!proc && !this.lastResult)) {
      return { ok: false, error: "当前没有进行中的录制" };
    }

    const result: Record<string, unknown> = this.lastResult || await new Promise((resolve) => {
      let resolved = false;
      let buf = "";
      const finishTimeout = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          try { proc?.kill("SIGTERM"); } catch {}
          resolve({ ok: false, error: "写盘超过 60 秒，临时文件已保留", outDir });
        }
      }, 60000);

      const handleLine = (trimmed: string) => {
        if (!trimmed.startsWith("{")) return;
        try {
          const msg = JSON.parse(trimmed);
          if (msg.status === "finalizing") {
            this.phase = "finalizing";
          }
          if (msg.status === "stopped" || msg.ok === false) {
            if (resolved) return;
            clearTimeout(finishTimeout);
            resolved = true;
            resolve(msg);
          }
        } catch {
          // ignore
        }
      };

      proc!.stdout.on("data", (chunk: Buffer) => {
        buf += chunk.toString("utf8");
        const lines = buf.split("\n");
        buf = lines.pop() || "";
        for (const ln of lines) handleLine(ln.trim());
      });

      proc!.on("close", () => {
        if (!resolved) {
          clearTimeout(finishTimeout);
          handleLine(buf.trim());
          if (!resolved) { resolved = true; resolve(this.lastResult || { ok: false, error: "录制进程未返回结果", outDir }); }
        }
      });

      try {
        proc!.stdin.write("STOP\n");
      } catch {
        try { proc!.kill("SIGINT"); } catch {}
      }
    });

    this.activeProc = null;

    return {
      ...result,
      outDir,
      projectId: opts?.projectId || null,
      teleprompterText: opts?.teleprompterText || "",
    };
  }

  release(discard: boolean): void {
    if (discard && this.activeOutDir) fs.rmSync(this.activeOutDir, { recursive: true, force: true });
    this.activeOutDir = null; this.activeOpts = null; this.stopPromise = null; this.lastResult = null;
    this.preview = ""; this.activeStartedAt = 0; this.pausedAt = 0; this.pausedMs = 0;
    this.micLevel = 0; this.levelAt = 0; this.phase = "idle";
  }

}
