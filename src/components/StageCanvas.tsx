import React, { useEffect, useRef, useState } from "react";
import { Play, Radio, Sparkles, Upload } from "lucide-react";
import { StudioMark } from "./StudioMark";
import { findActiveClipAt, renderStudioFrame } from "../engine/compositor";
import { getProjectDurationMs, useStudioStore } from "../store/useStudioStore";

const ASPECT_RATIO_VALS: Record<string, [number, number]> = {
  "16:9": [16, 9],
  "9:16": [9, 16],
  "1:1": [1, 1],
  "4:3": [4, 3],
  "4:5": [4, 5],
};

export const StageCanvas: React.FC = () => {
  const {
    project,
    enginePort,
    currentMs,
    playing,
    playbackRate,
    previewFit,
    previewQuality,
    setPreviewFit,
    setPreviewQuality,
    setCurrentMs,
    setPlaying,
    updateCamera,
    setShowRecorderModal,
    loadProjectState,
    setToast,
  } = useStudioStore();

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const screenVidRef = useRef<HTMLVideoElement | null>(null);
  const cameraVidRef = useRef<HTMLVideoElement | null>(null);
  const micAudRef = useRef<HTMLAudioElement | null>(null);
  const sysAudRef = useRef<HTMLAudioElement | null>(null);
  const camRectRef = useRef<{ x: number; y: number; w: number; h: number } | null>(null);
  const draggingCamRef = useRef<{ startX: number; startY: number; origCx: number; origCy: number } | null>(null);
  const [hoverCam, setHoverCam] = useState(false);
  const [snapGuide, setSnapGuide] = useState<{ x?: number; y?: number } | null>(null);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const active = project ? findActiveClipAt(project.clips, currentMs) : null;
  const activeClip = active?.clip;
  const screenSrc =
    project && activeClip?.screenUrl
      ? `http://127.0.0.1:${enginePort}/api/media/${encodeURIComponent(project.id)}/${activeClip.screenUrl}`
      : "";
  const cameraSrc =
    project && activeClip?.cameraUrl
      ? `http://127.0.0.1:${enginePort}/api/media/${encodeURIComponent(project.id)}/${activeClip.cameraUrl}`
      : "";
  const micSrc =
    project && activeClip?.micAudioUrl
      ? `http://127.0.0.1:${enginePort}/api/media/${encodeURIComponent(project.id)}/${activeClip.micAudioUrl}`
      : "";
  const sysSrc =
    project && activeClip?.sysAudioUrl
      ? `http://127.0.0.1:${enginePort}/api/media/${encodeURIComponent(project.id)}/${activeClip.sysAudioUrl}`
      : "";

  // Sync playback clock
  useEffect(() => {
    if (!playing || !project) return;
    let raf = 0;
    let last = performance.now();
    const total = getProjectDurationMs(project);

    const step = (now: number) => {
      const dt = (now - last) * playbackRate;
      last = now;
      const cur = useStudioStore.getState().currentMs + dt;
      if (cur >= total) {
        setCurrentMs(0);
        setPlaying(false);
        return;
      }
      setCurrentMs(cur);
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, playbackRate, project?.id, setCurrentMs, setPlaying]);

  // Sync hidden video/audio media elements with currentMs
  useEffect(() => {
    const syncMedia = (el: HTMLMediaElement | null, targetSec: number, muted: boolean, volume = 1) => {
      if (!el || !el.src) return;
      el.muted = muted;
      el.volume = Math.min(1, Math.max(0, volume));
      el.playbackRate = playbackRate;
      const safeTarget = Math.max(0.02, targetSec);
      if (playing) {
        if (Math.abs(el.currentTime - safeTarget) > 0.28) el.currentTime = safeTarget;
        if (el.paused) void el.play().catch(() => {});
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - safeTarget) > 0.04 || el.currentTime === 0) el.currentTime = safeTarget;
      }
    };
    const targetSec = (active?.sourceMs || 0) / 1000;
    const masterGain = project?.audio.masterGain ?? 1;
    syncMedia(screenVidRef.current, targetSec, Boolean(sysSrc) || Boolean(project?.audio.systemMuted), masterGain);
    syncMedia(cameraVidRef.current, targetSec, true, 0);
    syncMedia(micAudRef.current, targetSec, Boolean(project?.audio.micMuted), masterGain);
    syncMedia(sysAudRef.current, targetSec, Boolean(project?.audio.systemMuted), masterGain);
  }, [active?.sourceMs, playing, playbackRate, project?.audio.masterGain, project?.audio.micMuted, project?.audio.systemMuted, screenSrc, cameraSrc, micSrc, sysSrc]);

  // Render studio frame loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !project) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const [rx, ry] = ASPECT_RATIO_VALS[project.screen.canvasAspect] || [16, 9];
    const baseH = previewQuality === "high" ? 900 : 540;
    const baseW = Math.round((baseH * rx) / ry);
    if (canvas.width !== baseW || canvas.height !== baseH) {
      canvas.width = baseW;
      canvas.height = baseH;
    }

    let raf = 0;
    const draw = () => {
      const state = useStudioStore.getState();
      if (!state.project) return;
      const res = renderStudioFrame(ctx, canvas.width, canvas.height, state.currentMs, state.project, {
        screen: screenVidRef.current && screenVidRef.current.readyState >= 2 ? screenVidRef.current : null,
        camera: cameraVidRef.current && cameraVidRef.current.readyState >= 2 ? cameraVidRef.current : null,
      });
      camRectRef.current = res.cameraRect;
      if (state.playing) {
        raf = requestAnimationFrame(draw);
      }
    };
    draw();
    if (playing) raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [project, currentMs, playing, previewQuality, screenSrc, cameraSrc]);

  // Also re-draw when hidden video elements finish loading or seeking
  useEffect(() => {
    const redraw = () => {
      const canvas = canvasRef.current;
      const st = useStudioStore.getState();
      if (!canvas || !st.project) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const res = renderStudioFrame(ctx, canvas.width, canvas.height, st.currentMs, st.project, {
        screen: screenVidRef.current && screenVidRef.current.readyState >= 2 ? screenVidRef.current : null,
        camera: cameraVidRef.current && cameraVidRef.current.readyState >= 2 ? cameraVidRef.current : null,
      });
      camRectRef.current = res.cameraRect;
    };
    const onLoaded = (ev: Event) => {
      const v = ev.currentTarget as HTMLVideoElement;
      if (v.currentTime === 0) v.currentTime = Math.max(0.02, (useStudioStore.getState().currentMs || 0) / 1000);
      redraw();
    };
    const sv = screenVidRef.current;
    const cv = cameraVidRef.current;
    sv?.addEventListener("seeked", redraw);
    sv?.addEventListener("loadeddata", onLoaded);
    sv?.addEventListener("canplay", redraw);
    cv?.addEventListener("seeked", redraw);
    cv?.addEventListener("loadeddata", onLoaded);
    cv?.addEventListener("canplay", redraw);
    return () => {
      sv?.removeEventListener("seeked", redraw);
      sv?.removeEventListener("loadeddata", onLoaded);
      sv?.removeEventListener("canplay", redraw);
      cv?.removeEventListener("seeked", redraw);
      cv?.removeEventListener("loadeddata", onLoaded);
      cv?.removeEventListener("canplay", redraw);
    };
  }, [project?.id, screenSrc, cameraSrc]);

  const canvasPointerToNorm = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    const u = (e.clientX - rect.left) / Math.max(1, rect.width);
    const v = (e.clientY - rect.top) / Math.max(1, rect.height);
    return {
      u,
      v,
      cx: u * canvas.width,
      cy: v * canvas.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!project || !camRectRef.current) return;
    const pt = canvasPointerToNorm(e);
    const r = camRectRef.current;
    if (pt.cx >= r.x && pt.cx <= r.x + r.w && pt.cy >= r.y && pt.cy <= r.y + r.h) {
      e.currentTarget.setPointerCapture(e.pointerId);
      draggingCamRef.current = {
        startX: pt.u,
        startY: pt.v,
        origCx: project.camera.center.x,
        origCy: project.camera.center.y,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = canvasPointerToNorm(e);
    const r = camRectRef.current;
    if (draggingCamRef.current && project) {
      const dx = pt.u - draggingCamRef.current.startX;
      const dy = pt.v - draggingCamRef.current.startY;
      let nx = Math.max(0.08, Math.min(0.92, draggingCamRef.current.origCx + dx));
      let ny = Math.max(0.1, Math.min(0.9, draggingCamRef.current.origCy + dy));
      const guides: { x?: number; y?: number } = {};
      if (Math.abs(nx - 0.5) < 0.025) { nx = 0.5; guides.x = 0.5; }
      if (Math.abs(ny - 0.5) < 0.025) { ny = 0.5; guides.y = 0.5; }
      setSnapGuide(guides.x || guides.y ? guides : null);
      updateCamera({ anchor: "custom", center: { x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) } });
      return;
    }
    if (r) {
      setHoverCam(pt.cx >= r.x && pt.cx <= r.x + r.w && pt.cy >= r.y && pt.cy <= r.y + r.h);
    }
  };

  const handlePointerUp = () => {
    draggingCamRef.current = null;
    setSnapGuide(null);
  };

  const handleLoadDemo = async () => {
    setLoadingDemo(true);
    try {
      const res = await fetch(`http://127.0.0.1:${enginePort}/api/projects/demo`, { method: "POST" }).then((r) => r.json());
      if (res.ok && res.project) {
        loadProjectState(res.project);
        setToast("已加载内置示例工程");
      } else {
        setToast(res.error || "示例工程生成失败");
      }
    } catch (e) {
      setToast("连接本地引擎失败：" + String(e));
    } finally {
      setLoadingDemo(false);
    }
  };

  const handleImportVideo = async () => {
    if (!window.aliangAPI) return;
    const file = await window.aliangAPI.pickOpenFile([{ name: "视频文件", extensions: ["mp4", "mov", "m4v"] }]);
    if (!file) return;
    const res = await fetch(`http://127.0.0.1:${enginePort}/api/projects/import-video`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ videoPath: file }),
    }).then((r) => r.json());
    if (res.ok) {
      loadProjectState(res.project);
      setToast("视频导入成功");
    }
  };

  if (!project) {
    return (
      <div
        className="stage-empty"
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 16,
          background: "var(--bg-app)",
          padding: 32,
        }}
      >
        <StudioMark size={96} />
        <div style={{ textAlign: "center", maxWidth: 460 }}>
          <h1 style={{ fontSize: 20, fontWeight: 600, marginBottom: 4 }}>阿良Beta-1 · 开源跨平台录屏精剪台</h1>
          <p style={{ color: "var(--text-secondary)", lineHeight: 1.6, fontSize: 12 }}>
            Mac & Windows 通用 · 无光标录制 · 防穿帮悬浮提词器 · 摄像头多布局与九宫格拖动 · 提词强对齐字幕 · 无水印导出 & 联动 Koda
          </p>
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center" }}>
          <button className="btn-primary" style={{ height: 36, padding: "0 16px" }} onClick={() => setShowRecorderModal(true)}>
            <Radio size={15} color="var(--danger)" />
            <span>开始录屏演示</span>
          </button>
          <button className="btn-ghost" style={{ height: 36, padding: "0 16px" }} onClick={handleImportVideo}>
            <Upload size={14} />
            <span>导入 MP4 / MOV</span>
          </button>
          <button className="btn-ghost" style={{ height: 36, padding: "0 16px" }} onClick={handleLoadDemo} disabled={loadingDemo}>
            <Sparkles size={14} color="var(--success)" />
            <span>{loadingDemo ? "正在生成示例…" : "加载示例工程体验全部功能"}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      className="stage-workspace"
      style={{
        position: "relative",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "var(--bg-app)",
        overflow: "hidden",
        padding: "50px 24px 24px",
      }}
    >
      <div className="stage-heading"><span>预览画面</span><span className="tabular-nums">{project.screen.canvasAspect} · {project.clips.length} 段素材</span></div>
      {/* Offscreen active media elements (kept in DOM with tiny opacity so Chromium decodes frame textures) */}
      <video
        ref={screenVidRef}
        src={screenSrc || undefined}
        muted
        preload="auto"
        playsInline
        crossOrigin="anonymous"
        style={{ position: "fixed", left: -9999, top: -9999, width: 64, height: 64, opacity: 0.01, pointerEvents: "none" }}
      />
      <video
        ref={cameraVidRef}
        src={cameraSrc || undefined}
        muted
        preload="auto"
        playsInline
        crossOrigin="anonymous"
        style={{ position: "fixed", left: -9999, top: -9999, width: 64, height: 64, opacity: 0.01, pointerEvents: "none" }}
      />
      <audio ref={micAudRef} src={micSrc || undefined} preload="auto" crossOrigin="anonymous" style={{ display: "none" }} />
      <audio ref={sysAudRef} src={sysSrc || undefined} preload="auto" crossOrigin="anonymous" style={{ display: "none" }} />

      {/* Top-right viewport controls studio controls */}
      <div
        style={{
          position: "absolute",
          top: 12,
          right: 16,
          display: "flex",
          gap: 4,
          zIndex: 10,
        }}
      >
        <button
          className="btn-ghost"
          style={{ height: 26, fontSize: 12, background: "var(--bg-surface)" }}
          onClick={() => setPreviewFit(previewFit === "fit" ? "fill" : "fit")}
        >
          {previewFit === "fit" ? "适应 ⌄" : "铺满 ⌄"}
        </button>
        <button
          className="btn-ghost"
          style={{ height: 26, fontSize: 12, background: "var(--bg-surface)" }}
          onClick={() => setPreviewQuality(previewQuality === "high" ? "fast" : "high")}
        >
          {previewQuality === "high" ? "最高 ⌄" : "流畅 ⌄"}
        </button>
      </div>

      {/* Stage Canvas */}
      <div
        style={{
          position: "relative",
          maxWidth: "100%",
          maxHeight: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onDoubleClick={() => setPlaying(!playing)}
          style={{
            maxWidth: "100%",
            maxHeight: "calc(100vh - 306px)",
            objectFit: previewFit === "fit" ? "contain" : "cover",
            borderRadius: "var(--al-r-control)",
            boxShadow: "0 14px 44px rgba(0,0,0,0.65)",
            cursor: draggingCamRef.current ? "grabbing" : hoverCam ? "grab" : "default",
          }}
        />
        {snapGuide?.x !== undefined && (
          <div style={{ position: "absolute", top: 0, bottom: 0, left: `${snapGuide.x * 100}%`, width: 1, background: "var(--accent)", pointerEvents: "none" }} />
        )}
        {snapGuide?.y !== undefined && (
          <div style={{ position: "absolute", left: 0, right: 0, top: `${snapGuide.y * 100}%`, height: 1, background: "var(--accent)", pointerEvents: "none" }} />
        )}
        {!playing && project.clips.length > 0 && hoverCam && (
          <div
            style={{
              position: "absolute",
              bottom: 10,
              left: "50%",
              transform: "translateX(-50%)",
              padding: "4px 8px",
              borderRadius: "var(--al-r-control)",
              background: "var(--bg-surface)",
              border: "1px solid var(--border-subtle)",
              fontSize: 12,
              color: "var(--text-secondary)",
              pointerEvents: "none",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            <Play size={10} /> 拖动摄像头微调位置（仅画中画模式生效）
          </div>
        )}
      </div>
    </div>
  );
};
