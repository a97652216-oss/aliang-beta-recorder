import type {
  CameraSettings,
  LayoutType,
  MediaClip,
  StudioProject,
  ZoomSegment,
} from "../types/project";
import { sampleCursorAt } from "./cursorPhysics";

export interface MediaSourcePair {
  screen?: CanvasImageSource | null;
  camera?: CanvasImageSource | null;
  overlayImages?: Record<string, CanvasImageSource>;
}

export interface RenderResult {
  cameraRect: { x: number; y: number; w: number; h: number } | null;
}

const WALLPAPERS: Record<string, [string, string, string]> = {
  "aurora-night": ["#090d1a", "#1d1b4b", "#0f3460"],
  "cobalt-mist": ["#0a1628", "#1d4ed8", "#0f172a"],
  "obsidian-gold": ["#0d0d10", "#27272a", "#451a03"],
  "emerald-studio": ["#071312", "#064e3b", "#0f172a"],
  "sunset-amber": ["#1c0f13", "#7c2d12", "#31102f"],
};

const ANCHOR_COORDS: Record<Exclude<CameraSettings["anchor"], "custom">, { x: number; y: number }> = {
  "top-left": { x: 0.14, y: 0.18 },
  "top-center": { x: 0.5, y: 0.18 },
  "top-right": { x: 0.86, y: 0.18 },
  "mid-left": { x: 0.14, y: 0.5 },
  center: { x: 0.5, y: 0.5 },
  "mid-right": { x: 0.86, y: 0.5 },
  "bottom-left": { x: 0.14, y: 0.82 },
  "bottom-center": { x: 0.5, y: 0.85 },
  "bottom-right": { x: 0.86, y: 0.82 },
};

function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

function drawRoundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rad = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, rad);
}

export function findActiveClipAt(clips: MediaClip[], outputMs: number): { clip: MediaClip; sourceMs: number } | null {
  for (const c of clips) {
    const spd = Math.max(0.25, c.speed || 1);
    const durOut = (c.sourceEndMs - c.sourceStartMs) / spd;
    if (outputMs >= c.outputStartMs && outputMs <= c.outputStartMs + durOut + 1) {
      const localOut = Math.max(0, Math.min(durOut, outputMs - c.outputStartMs));
      return { clip: c, sourceMs: c.sourceStartMs + localOut * spd };
    }
  }
  return clips.length ? { clip: clips[0], sourceMs: clips[0].sourceStartMs } : null;
}

function computeZoomState(
  zooms: ZoomSegment[],
  outputMs: number,
  cursorU: number,
  cursorV: number,
): { level: number; targetX: number; targetY: number; transitionAlpha: number } {
  const rampMs = 360;
  for (const z of zooms) {
    if (outputMs >= z.startMs && outputMs <= z.endMs) {
      let t = 1;
      if (z.transition !== "instant") {
        if (outputMs < z.startMs + rampMs) {
          t = easeInOutCubic((outputMs - z.startMs) / rampMs);
        } else if (outputMs > z.endMs - rampMs) {
          t = easeInOutCubic((z.endMs - outputMs) / rampMs);
        }
      }
      const level = 1 + (z.level - 1) * t;
      const tx = z.mode === "auto" ? z.target.x * 0.7 + cursorU * 0.3 : z.target.x;
      const ty = z.mode === "auto" ? z.target.y * 0.7 + cursorV * 0.3 : z.target.y;
      return { level, targetX: tx, targetY: ty, transitionAlpha: Math.sin(t * Math.PI) };
    }
  }
  return { level: 1, targetX: 0.5, targetY: 0.5, transitionAlpha: 0 };
}

function resolveLayoutAt(project: StudioProject, outputMs: number): LayoutType {
  for (const l of project.layouts) {
    if (outputMs >= l.startMs && outputMs <= l.endMs) {
      return l.type;
    }
  }
  return project.camera.defaultLayout;
}

function resolveFaceCenter(clip: MediaClip, sourceMs: number): { cx: number; cy: number } {
  const ft = clip.faceTrack;
  if (!ft || !ft.length) return { cx: 0.5, cy: 0.45 };
  if (sourceMs <= ft[0].tMs) return { cx: ft[0].cx, cy: ft[0].cy };
  for (let i = 0; i < ft.length - 1; i++) {
    const a = ft[i];
    const b = ft[i + 1];
    if (sourceMs >= a.tMs && sourceMs <= b.tMs) {
      const r = (sourceMs - a.tMs) / Math.max(1, b.tMs - a.tMs);
      return { cx: a.cx + (b.cx - a.cx) * r, cy: a.cy + (b.cy - a.cy) * r };
    }
  }
  const last = ft[ft.length - 1];
  return { cx: last.cx, cy: last.cy };
}

function computeCameraSpeechOpacity(clip: MediaClip, sourceMs: number, thresholdMs: number): number {
  const ranges = clip.speechRangesMs;
  if (!ranges || !ranges.length) return 1;
  // Check if currently inside speech or within lead-in/out margin
  const padPre = 250;
  const padPost = Math.max(400, thresholdMs * 0.45);
  for (const [s, e] of ranges) {
    if (sourceMs >= s - padPre && sourceMs <= e + padPost) {
      if (sourceMs < s) return easeInOutCubic((sourceMs - (s - padPre)) / padPre);
      if (sourceMs > e) return 1 - easeInOutCubic((sourceMs - e) / padPost);
      return 1;
    }
  }
  return 0.08;
}

function drawBackground(ctx: CanvasRenderingContext2D, w: number, h: number, project: StudioProject): void {
  const s = project.screen;
  if (s.backdropMode === "none") {
    ctx.fillStyle = "#000000";
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (s.backdropMode === "color") {
    ctx.fillStyle = s.backdropColor || "#0f172a";
    ctx.fillRect(0, 0, w, h);
    return;
  }
  if (s.backdropMode === "wallpaper") {
    const cols = WALLPAPERS[s.wallpaperId] || WALLPAPERS["aurora-night"];
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, cols[0]);
    grad.addColorStop(0.5, cols[1]);
    grad.addColorStop(1, cols[2]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    // Soft ambient radial glow
    const rad = ctx.createRadialGradient(w * 0.72, h * 0.25, 0, w * 0.72, h * 0.25, w * 0.65);
    rad.addColorStop(0, "rgba(255,255,255,0.12)");
    rad.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, w, h);
    return;
  }
  const g = s.backdropGradient;
  const grad = ctx.createLinearGradient(g.start.x * w, g.start.y * h, g.end.x * w, g.end.y * h);
  for (const stop of g.stops) {
    grad.addColorStop(Math.max(0, Math.min(1, stop.at)), stop.color);
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawCursorVector(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  angleRad: number,
  opacity: number,
): void {
  if (opacity <= 0.01) return;
  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.translate(x, y);
  ctx.rotate(angleRad);
  ctx.scale(scale, scale);

  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 2;

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 22);
  ctx.lineTo(5.8, 17);
  ctx.lineTo(9.8, 25);
  ctx.lineTo(13, 23.4);
  ctx.lineTo(9, 15.5);
  ctx.lineTo(15.8, 15);
  ctx.closePath();

  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#0b0c0f";
  ctx.stroke();
  ctx.restore();
}

export function renderStudioFrame(
  ctx: CanvasRenderingContext2D,
  canvasW: number,
  canvasH: number,
  outputMs: number,
  project: StudioProject,
  media: MediaSourcePair,
): RenderResult {
  ctx.clearRect(0, 0, canvasW, canvasH);
  drawBackground(ctx, canvasW, canvasH, project);

  const active = findActiveClipAt(project.clips, outputMs);
  if (!active) {
    return { cameraRect: null };
  }
  const { clip, sourceMs } = active;
  const scr = project.screen;
  const cam = project.camera;
  const cur = sampleCursorAt(clip.events, sourceMs, project.cursor);
  const zoom = computeZoomState(project.zooms, outputMs, cur.u, cur.v);

  const layout = cam.enabled ? resolveLayoutAt(project, outputMs) : "screen";
  const padX = scr.backdropMode === "none" ? 0 : scr.canvasPadding * canvasW;
  const padY = scr.backdropMode === "none" ? 0 : scr.canvasPadding * canvasH;
  const stageX = padX;
  const stageY = padY;
  const stageW = Math.max(64, canvasW - padX * 2);
  const stageH = Math.max(64, canvasH - padY * 2);

  // Determine screen frame box & camera box according to layout
  let screenBox: { x: number; y: number; w: number; h: number } | null = null;
  let cameraBox: { x: number; y: number; w: number; h: number; radiusPx: number } | null = null;

  const camRatioVal =
    cam.aspect === "square"
      ? 1
      : cam.aspect === "wide"
        ? 16 / 9
        : cam.aspect === "portrait"
          ? 3 / 4
          : (clip.cameraWidth || 1280) / Math.max(1, clip.cameraHeight || 720);

  if (layout === "side-by-side") {
    const gap = Math.round(stageW * 0.022);
    const leftW = Math.round(stageW * 0.62);
    const rightW = stageW - leftW - gap;
    const srcW = Math.max(1, clip.width * scr.crop.width);
    const srcH = Math.max(1, clip.height * scr.crop.height);
    const fitScale = Math.min(leftW / srcW, stageH / srcH);
    const sw = srcW * fitScale;
    const sh = srcH * fitScale;
    screenBox = {
      x: stageX + (leftW - sw) / 2,
      y: stageY + (stageH - sh) / 2,
      w: sw,
      h: sh,
    };

    const cw = rightW;
    const ch = Math.min(stageH * 0.88, cw / camRatioVal);
    const adjW = ch * camRatioVal;
    const maxR = Math.min(adjW, ch) * 0.5;
    cameraBox = {
      x: stageX + leftW + gap + (rightW - adjW) / 2,
      y: stageY + (stageH - ch) / 2,
      w: adjW,
      h: ch,
      radiusPx: (cam.roundnessPercent / 100) * maxR,
    };
  } else if (layout === "camera") {
    const ch = stageH * 0.92;
    const cw = Math.min(stageW * 0.92, ch * camRatioVal);
    const adjH = cw / camRatioVal;
    const maxR = Math.min(cw, adjH) * 0.5;
    cameraBox = {
      x: stageX + (stageW - cw) / 2,
      y: stageY + (stageH - adjH) / 2,
      w: cw,
      h: adjH,
      radiusPx: (cam.roundnessPercent / 100) * maxR,
    };
  } else {
    // "screen" or "both" (PIP)
    const srcW = Math.max(1, clip.width * scr.crop.width);
    const srcH = Math.max(1, clip.height * scr.crop.height);
    const fitScale = Math.min(stageW / srcW, stageH / srcH);
    const sw = srcW * fitScale;
    const sh = srcH * fitScale;
    screenBox = {
      x: stageX + (stageW - sw) / 2,
      y: stageY + (stageH - sh) / 2,
      w: sw,
      h: sh,
    };

    if (layout === "both") {
      const zoomShrink = zoom.level > 1.05 ? cam.zoomScalePercent / 100 : 1;
      const pipW = canvasW * (cam.sizePercent / 100) * zoomShrink;
      const pipH = pipW / camRatioVal;
      const anchorPos =
        cam.anchor !== "custom" ? ANCHOR_COORDS[cam.anchor] : cam.center;
      const cx = Math.max(pipW / 2 + 12, Math.min(canvasW - pipW / 2 - 12, anchorPos.x * canvasW));
      const cy = Math.max(pipH / 2 + 12, Math.min(canvasH - pipH / 2 - 12, anchorPos.y * canvasH));
      const maxR = Math.min(pipW, pipH) * 0.5;
      cameraBox = {
        x: cx - pipW / 2,
        y: cy - pipH / 2,
        w: pipW,
        h: pipH,
        radiusPx: (cam.roundnessPercent / 100) * maxR,
      };
    }
  }

  // 1. Render Screen Box with Zoom, Crop, Shadow, Cursor & Redactions
  if (screenBox && media.screen) {
    const sx = scr.crop.x * clip.width;
    const sy = scr.crop.y * clip.height;
    const sw = scr.crop.width * clip.width;
    const sh = scr.crop.height * clip.height;
    const radPx = (scr.screenRadius / 1080) * canvasH;

    // Directional shadow
    if (scr.backdropMode !== "none" && scr.shadowOpacity > 0.01) {
      ctx.save();
      const ang = (scr.shadowAngleDeg * Math.PI) / 180;
      ctx.shadowColor = `rgba(0, 0, 0, ${scr.shadowOpacity})`;
      ctx.shadowBlur = (scr.shadowSoftness / 1080) * canvasH;
      ctx.shadowOffsetX = Math.cos(ang) * ((scr.shadowOffset / 1080) * canvasH);
      ctx.shadowOffsetY = Math.sin(ang) * ((scr.shadowOffset / 1080) * canvasH);
      drawRoundedPath(ctx, screenBox.x, screenBox.y, screenBox.w, screenBox.h, radPx);
      ctx.fillStyle = "#000000";
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    drawRoundedPath(ctx, screenBox.x, screenBox.y, screenBox.w, screenBox.h, radPx);
    ctx.clip();

    // Compute Zoom Pan inside screenBox
    const zLvl = zoom.level;
    const drawW = screenBox.w * zLvl;
    const drawH = screenBox.h * zLvl;
    const desiredLeft = screenBox.x + screenBox.w * 0.5 - zoom.targetX * drawW;
    const desiredTop = screenBox.y + screenBox.h * 0.5 - zoom.targetY * drawH;
    const clampedLeft = Math.min(screenBox.x, Math.max(screenBox.x + screenBox.w - drawW, desiredLeft));
    const clampedTop = Math.min(screenBox.y, Math.max(screenBox.y + screenBox.h - drawH, desiredTop));

    if (scr.zoomBlurStrength > 0.05 && zoom.transitionAlpha > 0.15) {
      ctx.filter = `blur(${(zoom.transitionAlpha * scr.zoomBlurStrength * 3).toFixed(2)}px)`;
    }
    ctx.drawImage(media.screen, sx, sy, sw, sh, clampedLeft, clampedTop, drawW, drawH);
    ctx.filter = "none";

    // Fixed Redactions
    for (const red of project.redactions) {
      if (outputMs >= red.startMs && outputMs <= red.endMs) {
        const rx = clampedLeft + red.region.x * drawW;
        const ry = clampedTop + red.region.y * drawH;
        const rw = red.region.width * drawW;
        const rh = red.region.height * drawH;
        ctx.save();
        if (red.style === "fill") {
          ctx.fillStyle = "#090a0d";
          ctx.fillRect(rx, ry, rw, rh);
        } else {
          ctx.fillStyle = red.style === "pixelate" ? "rgba(18, 22, 32, 0.92)" : "rgba(30, 41, 59, 0.85)";
          ctx.fillRect(rx, ry, rw, rh);
          if (red.style === "pixelate") {
            ctx.fillStyle = "rgba(255,255,255,0.08)";
            const step = Math.max(8, Math.round(rw / 8));
            for (let px = rx; px < rx + rw; px += step) {
              for (let py = ry; py < ry + rh; py += step) {
                if ((Math.floor(px / step) + Math.floor(py / step)) % 2 === 0) {
                  ctx.fillRect(px, py, Math.min(step, rx + rw - px), Math.min(step, ry + rh - py));
                }
              }
            }
          }
        }
        ctx.restore();
      }
    }

    // Click Ripples & Spring Cursor
    const curX = clampedLeft + cur.u * drawW;
    const curY = clampedTop + cur.v * drawH;
    for (const rp of cur.ripples) {
      const rpx = clampedLeft + rp.u * drawW;
      const rpy = clampedTop + rp.v * drawH;
      const rad = 8 + easeInOutCubic(rp.progress) * 28;
      ctx.save();
      ctx.beginPath();
      ctx.arc(rpx, rpy, rad, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(96, 165, 250, ${(1 - rp.progress) * 0.9})`;
      ctx.lineWidth = 3 * (1 - rp.progress * 0.5);
      ctx.stroke();
      ctx.restore();
    }

    drawCursorVector(
      ctx,
      curX,
      curY,
      project.cursor.scale * (canvasH / 1080),
      (project.cursor.angleDeg * Math.PI) / 180 + cur.tiltRad,
      cur.opacity,
    );

    ctx.restore();
  }

  // 2. Render Camera Box with Automation, Face Centering & Beauty
  let finalCameraRect: RenderResult["cameraRect"] = null;
  if (cameraBox && (media.camera || cam.avatarEnabled)) {
    let camAlpha = 1;
    if (cam.hideDuringPauses) {
      camAlpha *= computeCameraSpeechOpacity(clip, sourceMs, cam.pauseThresholdMs);
    }
    if (cam.hideOnClickOverlap && screenBox && layout === "both") {
      const curCanvasX = screenBox.x + cur.u * screenBox.w;
      const curCanvasY = screenBox.y + cur.v * screenBox.h;
      const nearClick = cur.ripples.length > 0 || project.clips.some((c) =>
        (c.events || []).some(
          (ev) =>
            (ev.type === "click" || ev.type === "rightClick") &&
            Math.abs(ev.tMs - sourceMs) < 900 &&
            screenBox!.x + ev.u * screenBox!.w >= cameraBox!.x - 24 &&
            screenBox!.x + ev.u * screenBox!.w <= cameraBox!.x + cameraBox!.w + 24 &&
            screenBox!.y + ev.v * screenBox!.h >= cameraBox!.y - 24 &&
            screenBox!.y + ev.v * screenBox!.h <= cameraBox!.y + cameraBox!.h + 24,
        ),
      );
      const pointerOver =
        curCanvasX >= cameraBox.x &&
        curCanvasX <= cameraBox.x + cameraBox.w &&
        curCanvasY >= cameraBox.y &&
        curCanvasY <= cameraBox.y + cameraBox.h;
      if (nearClick || (pointerOver && cur.ripples.length > 0)) {
        camAlpha *= 0.12;
      }
    }

    finalCameraRect = { x: cameraBox.x, y: cameraBox.y, w: cameraBox.w, h: cameraBox.h };
    if (camAlpha > 0.02) {
      ctx.save();
      ctx.globalAlpha = camAlpha;

      // Camera drop shadow
      ctx.save();
      ctx.shadowColor = "rgba(0, 0, 0, 0.5)";
      ctx.shadowBlur = 24;
      ctx.shadowOffsetY = 8;
      drawRoundedPath(ctx, cameraBox.x, cameraBox.y, cameraBox.w, cameraBox.h, cameraBox.radiusPx);
      ctx.fillStyle = "#111318";
      ctx.fill();
      ctx.restore();

      drawRoundedPath(ctx, cameraBox.x, cameraBox.y, cameraBox.w, cameraBox.h, cameraBox.radiusPx);
      ctx.clip();

      if (cam.avatarEnabled) {
        // Stylized speech-reactive avatar
        const gr = ctx.createLinearGradient(cameraBox.x, cameraBox.y, cameraBox.x + cameraBox.w, cameraBox.y + cameraBox.h);
        gr.addColorStop(0, "#1e293b");
        gr.addColorStop(1, "#0f172a");
        ctx.fillStyle = gr;
        ctx.fillRect(cameraBox.x, cameraBox.y, cameraBox.w, cameraBox.h);
        const cx = cameraBox.x + cameraBox.w / 2;
        const cy = cameraBox.y + cameraBox.h * 0.44;
        const r = Math.min(cameraBox.w, cameraBox.h) * 0.22 * (cam.avatarSize / 1.4);
        ctx.fillStyle = "#38bdf8";
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#0ea5e9";
        ctx.beginPath();
        ctx.ellipse(cx, cy + r * 1.9, r * 1.35, r * 0.9, 0, Math.PI, Math.PI * 2);
        ctx.fill();
      } else if (media.camera) {
        const rawW = clip.cameraWidth || 1280;
        const rawH = clip.cameraHeight || 720;
        const targetRatio = cameraBox.w / cameraBox.h;
        let cropW = rawW;
        let cropH = rawW / targetRatio;
        if (cropH > rawH) {
          cropH = rawH;
          cropW = rawH * targetRatio;
        }
        const fc = cam.centerFace ? resolveFaceCenter(clip, sourceMs) : { cx: 0.5, cy: 0.5 };
        const cropX = Math.max(0, Math.min(rawW - cropW, fc.cx * rawW - cropW / 2));
        const cropY = Math.max(0, Math.min(rawH - cropH, fc.cy * rawH - cropH / 2));

        const filters: string[] = [];
        if (cam.beautyEnabled) {
          const bright = 100 + cam.beautyBrighten * 0.22;
          const sat = 100 + cam.beautyWarmth * 0.45;
          const con = 100 + cam.beautyClarity * 0.18;
          const blurPx = (cam.beautySmoothing / 100) * 0.65;
          filters.push(`brightness(${bright.toFixed(0)}%)`, `saturate(${sat.toFixed(0)}%)`, `contrast(${con.toFixed(0)}%)`);
          if (blurPx > 0.05) filters.push(`blur(${blurPx.toFixed(2)}px)`);
        }
        ctx.filter = filters.length ? filters.join(" ") : "none";

        if (cam.mirrored) {
          ctx.translate(cameraBox.x + cameraBox.w, cameraBox.y);
          ctx.scale(-1, 1);
          ctx.drawImage(media.camera, cropX, cropY, cropW, cropH, 0, 0, cameraBox.w, cameraBox.h);
        } else {
          ctx.drawImage(media.camera, cropX, cropY, cropW, cropH, cameraBox.x, cameraBox.y, cameraBox.w, cameraBox.h);
        }
        ctx.filter = "none";
      }

      // Subtle inner rim light
      drawRoundedPath(ctx, cameraBox.x, cameraBox.y, cameraBox.w, cameraBox.h, cameraBox.radiusPx);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "rgba(255,255,255,0.16)";
      ctx.stroke();
      ctx.restore();
    }
  }

  // 3. Overlays (Title / Label / Image)
  for (const ov of project.overlays) {
    if (outputMs < ov.startMs || outputMs > ov.endMs) continue;
    let alpha = ov.opacity;
    if (ov.enterStyle !== "none" && outputMs - ov.startMs < 260) {
      alpha *= easeInOutCubic((outputMs - ov.startMs) / 260);
    }
    if (ov.exitStyle !== "none" && ov.endMs - outputMs < 240) {
      alpha *= easeInOutCubic((ov.endMs - outputMs) / 240);
    }
    ctx.save();
    ctx.globalAlpha = alpha;
    if (ov.kind === "text" && ov.text) {
      const fPx = Math.round((ov.frame.fontSize || 0.048) * canvasH);
      ctx.font = `700 ${fPx}px "PingFang SC", "SF Pro Display", sans-serif`;
      const tw = ctx.measureText(ov.text).width;
      const cx = ov.frame.x * canvasW;
      const cy = ov.frame.y * canvasH;
      const boxW = tw + fPx * 1.1;
      const boxH = fPx * 1.7;
      drawRoundedPath(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, boxH * 0.35);
      ctx.fillStyle = ov.template === "label" ? "rgba(59,130,246,0.9)" : "rgba(15, 18, 26, 0.78)";
      ctx.fill();
      ctx.strokeStyle = "rgba(255,255,255,0.18)";
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(ov.text, cx, cy + 1);
    } else if (ov.kind === "image" && ov.imageUrl && media.overlayImages?.[ov.imageUrl]) {
      const img = media.overlayImages[ov.imageUrl];
      if (ov.layer === "screen" && screenBox) {
        ctx.drawImage(img, screenBox.x, screenBox.y, screenBox.w, screenBox.h);
      } else {
        const iw = (ov.frame.width || 0.25) * canvasW;
        const ih = iw * 0.65;
        ctx.drawImage(img, ov.frame.x * canvasW - iw / 2, ov.frame.y * canvasH - ih / 2, iw, ih);
      }
    }
    ctx.restore();
  }

  // 4. Styled Subtitles
  const subCfg = project.subtitleSettings;
  if (subCfg.enabled) {
    const cue = project.subtitles.find((c) => outputMs >= c.startMs && outputMs <= c.endMs);
    if (cue) {
      const text =
        subCfg.burnLanguage === "en" && cue.textEn
          ? cue.textEn
          : subCfg.burnLanguage === "bilingual" && cue.textEn
            ? `${cue.text}\n${cue.textEn}`
            : cue.text;
      const lines = text.split("\n");
      const fontPx = Math.round(34 * subCfg.fontScale * (canvasH / 1080));
      ctx.save();
      ctx.font = `600 ${fontPx}px "PingFang SC", "SF Pro Text", sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lineH = fontPx * 1.32;
      const totalH = lines.length * lineH;
      const baseY =
        subCfg.position === "top"
          ? canvasH * 0.1
          : canvasH * (subCfg.chapterProgressEnabled && subCfg.chapterProgressPosition === "bottom" ? 0.86 : 0.9);
      const maxW = Math.max(...lines.map((ln) => ctx.measureText(ln).width));
      if (subCfg.styleId === "card" && subCfg.boxOpacity > 0.02) {
        const bw = maxW + fontPx * 1.2;
        const bh = totalH + fontPx * 0.55;
        drawRoundedPath(ctx, canvasW / 2 - bw / 2, baseY - bh / 2, bw, bh, 12 * (canvasH / 1080));
        ctx.fillStyle = `rgba(10, 12, 16, ${subCfg.boxOpacity})`;
        ctx.fill();
      }
      lines.forEach((ln, idx) => {
        const y = baseY - ((lines.length - 1) * lineH) / 2 + idx * lineH;
        if (subCfg.styleId === "outline") {
          ctx.lineWidth = Math.max(3, fontPx * 0.14);
          ctx.strokeStyle = "rgba(0,0,0,0.92)";
          ctx.strokeText(ln, canvasW / 2, y);
        } else {
          ctx.shadowColor = "rgba(0,0,0,0.75)";
          ctx.shadowBlur = 8;
        }
        ctx.fillStyle = idx === 1 ? "#cbd5e1" : "#ffffff";
        ctx.fillText(ln, canvasW / 2, y);
      });
      ctx.restore();
    }
  }

  // 5. Chapter Progress Bar
  if (subCfg.chapterProgressEnabled && project.chapters.length > 0) {
    const totalDur = Math.max(
      1000,
      ...project.clips.map((c) => c.outputStartMs + (c.sourceEndMs - c.sourceStartMs) / Math.max(0.25, c.speed || 1)),
    );
    const sortedCh = [...project.chapters].sort((a, b) => a.startMs - b.startMs);
    const barH = Math.max(22, Math.round(28 * (canvasH / 1080)));
    const barY = subCfg.chapterProgressPosition === "top" ? 14 : canvasH - barH - 12;
    const barX = 28;
    const barW = canvasW - 56;
    ctx.save();
    sortedCh.forEach((ch, idx) => {
      const nextStart = sortedCh[idx + 1]?.startMs ?? totalDur;
      const sx = barX + (ch.startMs / totalDur) * barW;
      const sw = Math.max(20, ((nextStart - ch.startMs) / totalDur) * barW - 4);
      const isActive = outputMs >= ch.startMs && outputMs < nextStart;
      drawRoundedPath(ctx, sx, barY, sw, barH, 6);
      ctx.fillStyle = isActive ? "rgba(244,244,246,0.22)" : "rgba(255,255,255,0.08)";
      ctx.fill();
      if (isActive) {
        const prog = Math.min(1, Math.max(0, (outputMs - ch.startMs) / Math.max(1, nextStart - ch.startMs)));
        drawRoundedPath(ctx, sx, barY, Math.max(8, sw * prog), barH, 6);
        ctx.fillStyle = "rgba(59,130,246,0.45)";
        ctx.fill();
      }
      ctx.font = `500 ${Math.round(barH * 0.48)}px "PingFang SC", sans-serif`;
      ctx.fillStyle = isActive ? "#ffffff" : "#94a3b8";
      ctx.textBaseline = "middle";
      ctx.fillText(ch.title, sx + 8, barY + barH / 2, Math.max(10, sw - 14));
    });
    ctx.restore();
  }

  // 6. Optional Corner Watermark
  if (scr.watermarkEnabled && scr.watermarkText) {
    ctx.save();
    ctx.globalAlpha = scr.watermarkOpacity;
    const fontPx = Math.round(22 * scr.watermarkScale * (canvasH / 1080));
    ctx.font = `600 ${fontPx}px "PingFang SC", sans-serif`;
    const pad = 26;
    const isRight = scr.watermarkPosition.includes("right");
    const isBottom = scr.watermarkPosition.includes("bottom");
    ctx.textAlign = isRight ? "right" : "left";
    ctx.textBaseline = isBottom ? "bottom" : "top";
    ctx.fillStyle = scr.watermarkStyle === "dark" ? "#0f172a" : "#ffffff";
    ctx.fillText(
      scr.watermarkText,
      isRight ? canvasW - pad : pad,
      isBottom ? canvasH - pad : pad,
    );
    ctx.restore();
  }

  return { cameraRect: finalCameraRect };
}
