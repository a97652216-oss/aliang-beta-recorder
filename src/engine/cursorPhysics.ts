import type { CursorSettings, PointerEventItem } from "../types/project";

export interface CursorSample {
  u: number;
  v: number;
  opacity: number;
  tiltRad: number;
  speedNorm: number;
  ripples: { u: number; v: number; progress: number }[];
}

/** Sample deterministic spring-smoothed pointer position, velocity tilt & click ripples at sourceMs. */
export function sampleCursorAt(
  events: PointerEventItem[] | undefined,
  sourceMs: number,
  settings: CursorSettings,
): CursorSample {
  if (settings.hidden || !events || !events.length) {
    return { u: 0.5, v: 0.5, opacity: 0, tiltRad: 0, speedNorm: 0, ripples: [] };
  }

  // Filter moves/clicks up to sourceMs
  const moves = events.filter((e) => e.type === "move" || e.type === "click" || e.type === "rightClick");
  if (!moves.length) {
    return { u: 0.5, v: 0.5, opacity: 0, tiltRad: 0, speedNorm: 0, ripples: [] };
  }

  // Idle hiding check
  let lastActiveMs = 0;
  for (let i = 0; i < moves.length; i++) {
    if (moves[i].tMs <= sourceMs) lastActiveMs = moves[i].tMs;
    else break;
  }
  let opacity = 1;
  if (settings.idleHideMs && sourceMs - lastActiveMs > settings.idleHideMs) {
    const fade = Math.max(0, 1 - (sourceMs - lastActiveMs - settings.idleHideMs) / 400);
    opacity = fade;
  }

  const getRawAt = (t: number): { u: number; v: number } => {
    if (t <= moves[0].tMs) return { u: moves[0].u, v: moves[0].v };
    for (let i = 0; i < moves.length - 1; i++) {
      const a = moves[i];
      const b = moves[i + 1];
      if (t >= a.tMs && t <= b.tMs) {
        const dt = Math.max(1, b.tMs - a.tMs);
        const ratio = (t - a.tMs) / dt;
        return { u: a.u + (b.u - a.u) * ratio, v: a.v + (b.v - a.v) * ratio };
      }
    }
    const last = moves[moves.length - 1];
    return { u: last.u, v: last.v };
  };

  let u = 0.5;
  let v = 0.5;
  if (settings.springEnabled) {
    // Exponential moving spring window over past 90ms for deterministic scrubbable smoothness
    let wSum = 0;
    let uSum = 0;
    let vSum = 0;
    for (let k = 0; k <= 6; k++) {
      const sampleT = Math.max(0, sourceMs - k * 15);
      const w = Math.exp(-k * 0.45);
      const p = getRawAt(sampleT);
      uSum += p.u * w;
      vSum += p.v * w;
      wSum += w;
    }
    u = uSum / wSum;
    v = vSum / wSum;
  } else {
    const p = getRawAt(sourceMs);
    u = p.u;
    v = p.v;
  }

  const prev = getRawAt(Math.max(0, sourceMs - 32));
  const vx = (u - prev.u) / 0.032;
  const vy = (v - prev.v) / 0.032;
  const speedNorm = Math.min(1, Math.hypot(vx, vy) / 1.8);
  const tiltRad = settings.velocityRotation
    ? Math.max(-0.32, Math.min(0.32, vx * 0.16))
    : 0;

  const ripples: { u: number; v: number; progress: number }[] = [];
  if (settings.clickVisible) {
    for (const ev of events) {
      if ((ev.type === "click" || ev.type === "rightClick") && sourceMs >= ev.tMs && sourceMs <= ev.tMs + 520) {
        ripples.push({
          u: ev.u,
          v: ev.v,
          progress: (sourceMs - ev.tMs) / 520,
        });
      }
    }
  }

  return { u, v, opacity, tiltRad, speedNorm, ripples };
}
