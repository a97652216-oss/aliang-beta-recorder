export interface DisplayWorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TeleprompterBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const DEFAULT_TELEPROMPTER_WIDTH = 620;
export const DEFAULT_TELEPROMPTER_HEIGHT = 276;
export const CAMERA_TOP_MARGIN = 6;

/**
 * Computes window bounds centered horizontally right below the top menu bar /
 * MacBook camera notch so the speaker's gaze stays anchored near the lens.
 */
export function computeCameraDockBounds(
  workArea: DisplayWorkArea,
  desiredWidth = DEFAULT_TELEPROMPTER_WIDTH,
  desiredHeight = DEFAULT_TELEPROMPTER_HEIGHT,
  topMargin = CAMERA_TOP_MARGIN,
): TeleprompterBounds {
  const safeWorkWidth = Math.max(360, Math.round(workArea.width));
  const safeWorkHeight = Math.max(200, Math.round(workArea.height));
  const width = Math.min(Math.max(360, Math.round(desiredWidth)), safeWorkWidth - 24);
  const height = Math.min(Math.max(160, Math.round(desiredHeight)), safeWorkHeight - 24);
  const x = Math.round(workArea.x + (workArea.width - width) / 2);
  const y = Math.round(workArea.y + Math.max(0, topMargin));
  return { x, y, width, height };
}
