import React, { useState } from "react";
import { CheckCircle2, Download, FolderOpen, X } from "lucide-react";
import { findActiveClipAt, renderStudioFrame } from "../engine/compositor";
import { useStudioStore } from "../store/useStudioStore";
import type { ExportFormat, ExportQuality, VideoCodec } from "../types/project";
import { IonBadge } from "./IonBadge";

async function seekVideoTo(video: HTMLVideoElement | null, sec: number): Promise<void> {
  if (!video || !video.src) return;
  if (Math.abs(video.currentTime - sec) < 0.004 && video.readyState >= 2) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      video.removeEventListener("seeked", done);
      clearTimeout(tm);
      resolve();
    };
    const tm = setTimeout(done, 350);
    video.addEventListener("seeked", done, { once: true });
    video.currentTime = sec;
  });
}

export const ExportModal: React.FC = () => {
  const {
    project,
    enginePort,
    showExportModal,
    setShowExportModal,
    updateExportSettings,
    setToast,
  } = useStudioStore();

  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [exportedPath, setExportedPath] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!showExportModal || !project) return null;
  const exp = project.exportSettings;

  const startWysiwygExport = async () => {
    setExporting(true);
    setProgress(0);
    setErrorMsg(null);
    setExportedPath(null);

    try {
      const ext = exp.format;
      const savePath = window.aliangAPI
        ? await window.aliangAPI.pickSavePath(`${project.name}.${ext}`, [
            { name: ext.toUpperCase(), extensions: [ext] },
          ])
        : undefined;
      if (window.aliangAPI && savePath === null) {
        setExporting(false);
        return;
      }

      const beginRes = await fetch(`http://127.0.0.1:${enginePort}/api/export/begin`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ project, outPath: savePath || undefined }),
      }).then((r) => r.json());
      if (!beginRes.ok) throw new Error(beginRes.error || "初始化导出失败");

      const { sessionId, width, height, fps, totalMs } = beginRes as {
        sessionId: string;
        width: number;
        height: number;
        fps: number;
        totalMs: number;
      };

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d")!;

      const screenVid = document.createElement("video");
      const cameraVid = document.createElement("video");
      screenVid.muted = true;
      cameraVid.muted = true;
      screenVid.preload = "auto";
      cameraVid.preload = "auto";
      screenVid.crossOrigin = "anonymous";
      cameraVid.crossOrigin = "anonymous";
      screenVid.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:64px;height:64px;opacity:0.01;pointer-events:none;";
      cameraVid.style.cssText = "position:fixed;left:-9999px;top:-9999px;width:64px;height:64px;opacity:0.01;pointer-events:none;";
      document.body.appendChild(screenVid);
      document.body.appendChild(cameraVid);

      try {
        let curScrUrl = "";
        let curCamUrl = "";
        const totalFrames = Math.max(1, Math.ceil((totalMs / 1000) * fps));
        let pendingUpload: Promise<void> | null = null;

        for (let f = 0; f < totalFrames; f++) {
          const outMs = (f / fps) * 1000;
          const active = findActiveClipAt(project.clips, outMs);
          if (active) {
            const { clip, sourceMs } = active;
            const scrUrl = clip.screenUrl
              ? `http://127.0.0.1:${enginePort}/api/media/${encodeURIComponent(project.id)}/${clip.screenUrl}`
              : "";
            const camUrl = clip.cameraUrl
              ? `http://127.0.0.1:${enginePort}/api/media/${encodeURIComponent(project.id)}/${clip.cameraUrl}`
              : "";
            if (scrUrl && scrUrl !== curScrUrl) {
              curScrUrl = scrUrl;
              screenVid.src = scrUrl;
              await new Promise<void>((r) => {
                if (screenVid.readyState >= 2) r();
                else screenVid.addEventListener("loadeddata", () => r(), { once: true });
              });
            }
            if (camUrl && camUrl !== curCamUrl) {
              curCamUrl = camUrl;
              cameraVid.src = camUrl;
              await new Promise<void>((r) => {
                if (cameraVid.readyState >= 2) r();
                else cameraVid.addEventListener("loadeddata", () => r(), { once: true });
              });
            }
            const safeSec = Math.max(0.02, sourceMs / 1000);
            await Promise.all([
              scrUrl ? seekVideoTo(screenVid, safeSec) : Promise.resolve(),
              camUrl ? seekVideoTo(cameraVid, safeSec) : Promise.resolve(),
            ]);
          }

          renderStudioFrame(ctx, width, height, outMs, project, {
            screen: curScrUrl && screenVid.readyState >= 2 ? screenVid : null,
            camera: curCamUrl && cameraVid.readyState >= 2 ? cameraVid : null,
          });

          const blob = await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("编码帧失败"))), "image/jpeg", 0.95);
          });
          if (pendingUpload) await pendingUpload;
          pendingUpload = fetch(
            `http://127.0.0.1:${enginePort}/api/export/frame?sessionId=${encodeURIComponent(sessionId)}`,
            {
              method: "POST",
              headers: { "Content-Type": "application/octet-stream" },
              body: blob,
            },
          ).then((r) => {
            if (!r.ok) throw new Error("帧传输失败");
          });

          if (f % 5 === 0 || f === totalFrames - 1) {
            setProgress(Math.round(((f + 1) / totalFrames) * 100));
          }
        }
        if (pendingUpload) await pendingUpload;
      } finally {
        screenVid.remove();
        cameraVid.remove();
      }

      const fin = await fetch(`http://127.0.0.1:${enginePort}/api/export/finish`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionId }),
      }).then((r) => r.json());
      if (!fin.ok) throw new Error(fin.error || "封装失败");

      setExportedPath(fin.path);
      setToast("无水印成片已导出完成！");
    } catch (e) {
      setErrorMsg(String(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={() => !exporting && setShowExportModal(false)}>
      <div className="modal-card al-floating al-on-glass" onClick={(e) => e.stopPropagation()} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="ctrl-row">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <IonBadge id="paper-plane" variant="soft" />
            <strong style={{ fontSize: 15 }}>导出无水印成片（开源免费本地硬件编码）</strong>
          </div>
          <button className="btn-ghost" disabled={exporting} style={{ width: 28, height: 28, padding: 0 }} onClick={() => setShowExportModal(false)}>
            <X size={14} />
          </button>
        </div>

        <div className="seg-group">
          {([["mp4", "MP4 视频"], ["gif", "GIF 动图"]] as [ExportFormat, string][]).map(([id, lbl]) => (
            <button key={id} className={`seg-btn ${exp.format === id ? "active" : ""}`} onClick={() => updateExportSettings({ format: id })}>
              {lbl}
            </button>
          ))}
        </div>

        {exp.format === "mp4" ? (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>分辨率</div>
                <select className="studio-select" style={{ width: "100%" }} value={exp.resolution} onChange={(e) => updateExportSettings({ resolution: Number(e.target.value) as typeof exp.resolution })}>
                  <option value={720}>720p</option>
                  <option value={1080}>1080p 高清</option>
                  <option value={1440}>1440p 2K</option>
                  <option value={2160}>2160p 4K</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>帧率</div>
                <select className="studio-select" style={{ width: "100%" }} value={exp.fps} onChange={(e) => updateExportSettings({ fps: Number(e.target.value) as 30 | 60 })}>
                  <option value={30}>30 fps</option>
                  <option value={60}>60 fps</option>
                </select>
              </div>
              <div>
                <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>编码器</div>
                <select className="studio-select" style={{ width: "100%" }} value={exp.videoCodec} onChange={(e) => updateExportSettings({ videoCodec: e.target.value as VideoCodec })}>
                  <option value="h264">H.264（通用）</option>
                  <option value="hevc">HEVC（高画质小体积）</option>
                  <option value="av1">AV1（极限压缩）</option>
                </select>
              </div>
            </div>

            <div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>导出质量</div>
              <div className="seg-group">
                {([
                  ["minimal", "极小"],
                  ["compact", "紧凑"],
                  ["standard", "标准"],
                  ["high", "最高"],
                ] as [ExportQuality, string][]).map(([id, lbl]) => (
                  <button key={id} className={`seg-btn ${exp.quality === id ? "active" : ""}`} onClick={() => updateExportSettings({ quality: id })}>
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="al-settings-row">
              <IonBadge id="document-text" variant="soft" />
              <div className="al-settings-copy">
                <strong>同时导出 SRT 字幕文件</strong>
                <small>与视频同目录生成标准外挂字幕</small>
              </div>
              <button role="switch" aria-checked={exp.exportSrt} className={`pill-toggle ${exp.exportSrt ? "on" : ""}`} onClick={() => updateExportSettings({ exportSrt: !exp.exportSrt })} />
            </div>
          </>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>动图宽度</div>
              <select className="studio-select" style={{ width: "100%" }} value={exp.gifWidth} onChange={(e) => updateExportSettings({ gifWidth: Number(e.target.value) as 480 | 640 | 800 })}>
                <option value={480}>480 px</option>
                <option value={640}>640 px</option>
                <option value={800}>800 px</option>
              </select>
            </div>
            <div>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 4 }}>动图帧率</div>
              <select className="studio-select" style={{ width: "100%" }} value={exp.gifFps} onChange={(e) => updateExportSettings({ gifFps: Number(e.target.value) as 10 | 15 | 24 })}>
                <option value={10}>10 fps</option>
                <option value={15}>15 fps</option>
                <option value={24}>24 fps</option>
              </select>
            </div>
          </div>
        )}

        {exporting && (
          <div style={{ background: "var(--bg-elevated)", borderRadius: "var(--al-r-control)", padding: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, marginBottom: 4 }}>
              <span>正在按预览逐帧渲染合成…</span>
              <span className="tabular-nums">{progress}%</span>
            </div>
            <div style={{ height: 6, borderRadius: "var(--al-r-control)", background: "var(--bg-control)", overflow: "hidden" }}>
              <div style={{ width: "100%", height: "100%", background: "var(--accent)", transform: `scaleX(${progress / 100})`, transformOrigin: "left", transition: "transform 0.15s ease" }} />
            </div>
          </div>
        )}

        {errorMsg && <div style={{ color: "#f87171", fontSize: 12 }}>{errorMsg}</div>}

        {exportedPath && (
          <div style={{ background: "rgba(34,197,94,0.12)", border: "1px solid rgba(34,197,94,0.35)", borderRadius: "var(--al-r-control)", padding: 10, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
              <CheckCircle2 size={16} color="#22c55e" />
              <span style={{ fontSize: 12, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{exportedPath}</span>
            </div>
            {window.aliangAPI && (
              <button className="btn-ghost" onClick={() => window.aliangAPI?.revealPath(exportedPath)}>
                <FolderOpen size={13} /> 打开位置
              </button>
            )}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn-ghost" disabled={exporting} onClick={() => setShowExportModal(false)}>关闭</button>
          <button className="btn-primary" disabled={exporting} onClick={startWysiwygExport}>
            <Download size={14} />
            <span>{exporting ? "导出中…" : "开始免费无水印导出"}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
