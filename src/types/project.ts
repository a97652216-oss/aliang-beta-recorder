export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:3' | '4:5';
export type BackdropMode = 'none' | 'color' | 'gradient' | 'wallpaper' | 'image';
export type CameraAspect = 'square' | 'wide' | 'portrait' | 'original';
export type LayoutType = 'both' | 'screen' | 'camera' | 'side-by-side';
export type SubtitleStyleId = 'classic' | 'outline' | 'card';
export type SubtitleLanguageMode = 'zh' | 'en' | 'bilingual';
export type ExportFormat = 'mp4' | 'gif';
export type ExportQuality = 'minimal' | 'compact' | 'standard' | 'high';
export type VideoCodec = 'h264' | 'hevc' | 'av1';
export type TransitionStyle = 'none' | 'dissolve' | 'softPush';
export type RedactionStyle = 'pixelate' | 'blur' | 'fill';
export type InspectorTab = 'screen' | 'cursor' | 'camera' | 'audio' | 'subtitles' | 'ai' | 'appearance';

export interface GradientStop {
  at: number;
  color: string;
}

export interface GradientConfig {
  start: { x: number; y: number };
  end: { x: number; y: number };
  stops: GradientStop[];
}

export interface NormalizedRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PointerEventItem {
  tMs: number;
  type: 'move' | 'click' | 'rightClick' | 'wheel' | 'key';
  /** Normalized 0..1 inside the recorded screen/window */
  u: number;
  v: number;
  button?: 'left' | 'right';
  key?: string;
}

export interface FaceTrackSample {
  tMs: number;
  /** Normalized face center (0..1) inside raw camera frame */
  cx: number;
  cy: number;
  width: number;
  height: number;
  confidence: number;
}

export interface MediaClip {
  id: string;
  label: string;
  /** Source media URL or relative project file */
  screenUrl: string;
  cameraUrl?: string;
  micAudioUrl?: string;
  sysAudioUrl?: string;
  /** Source interval in ms */
  sourceStartMs: number;
  sourceEndMs: number;
  /** Output timeline start in ms */
  outputStartMs: number;
  speed: number;
  width: number;
  height: number;
  cameraWidth?: number;
  cameraHeight?: number;
  waveform?: number[];
  thumbnails?: string[];
  events?: PointerEventItem[];
  faceTrack?: FaceTrackSample[];
  speechRangesMs?: [number, number][];
}

export interface ZoomSegment {
  id: string;
  startMs: number;
  endMs: number;
  level: number; // 1.0 - 3.0
  mode: 'auto' | 'manual';
  target: { x: number; y: number };
  transition: 'smooth' | 'instant';
  origin: 'recorded' | 'ai' | 'user';
  reason?: string;
}

export interface LayoutSegment {
  id: string;
  startMs: number;
  endMs: number;
  type: LayoutType;
  transitionSec: number; // 0.3 | 0.5 | 0.8
  reason?: string;
}

export interface OverlayItem {
  id: string;
  kind: 'text' | 'image';
  layer: 'float' | 'screen';
  startMs: number;
  endMs: number;
  text?: string;
  template?: 'title' | 'label';
  imageUrl?: string;
  frame: { x: number; y: number; width?: number; fontSize?: number };
  opacity: number;
  enterStyle: 'none' | 'fade' | 'pop' | 'rise' | 'dissolve';
  exitStyle: 'none' | 'fade' | 'pop' | 'rise' | 'dissolve';
}

export interface RedactionItem {
  id: string;
  startMs: number;
  endMs: number;
  region: NormalizedRect;
  style: RedactionStyle;
  reason?: string;
}

export interface SubtitleCue {
  id: string;
  startMs: number;
  endMs: number;
  text: string;
  textEn?: string;
  confidence?: number;
  warnings?: string[];
}

export interface ChapterItem {
  id: string;
  startMs: number;
  title: string;
}

export interface ScreenSettings {
  presetId: string;
  canvasAspect: AspectRatio;
  screenFraming: 'fit' | '4:3' | '1:1' | '4:5';
  screenFramingFollow: boolean;
  screenFramingOffset: number; // -1..1
  backdropMode: BackdropMode;
  backdropColor: string;
  wallpaperId: string;
  backdropGradient: GradientConfig;
  backdropImageUrl?: string;
  backdropBlur: number; // 0..40
  canvasPadding: number; // 0..0.24
  screenRadius: number; // 0..48 px
  shadowOpacity: number; // 0..1
  shadowAngleDeg: number; // 0..360
  shadowOffset: number; // 0..60
  shadowSoftness: number; // 0..80
  blurStrength: number; // 0..1
  panBlurStrength: number; // 0..1
  zoomBlurStrength: number; // 0..1
  crop: NormalizedRect;
  transitionStyle: TransitionStyle;
  transitionMs: number;
  watermarkEnabled: boolean;
  watermarkText: string;
  watermarkStyle: 'translucent' | 'dark' | 'light' | 'minimal';
  watermarkPosition: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  watermarkOpacity: number;
  watermarkScale: number;
}

export interface CursorSettings {
  hidden: boolean;
  scale: number; // 0.5..3
  angleDeg: number;
  velocityRotation: boolean;
  springEnabled: boolean;
  forceArrow: boolean;
  normalizeTypes: boolean;
  clickVisible: boolean;
  idleHideMs: number | null; // null = never hide
  blurStrength: number; // 0..1
  defaultZoomLevel: number; // 1.0..2.5
}

export interface CameraSettings {
  enabled: boolean;
  mirrored: boolean;
  /** 3x3 preset anchor or 'custom' */
  anchor:
    | 'top-left'
    | 'top-center'
    | 'top-right'
    | 'mid-left'
    | 'center'
    | 'mid-right'
    | 'bottom-left'
    | 'bottom-center'
    | 'bottom-right'
    | 'custom';
  /** Normalized center inside canvas (0..1) */
  center: { x: number; y: number };
  aspect: CameraAspect;
  sizePercent: number; // 10..60
  roundnessPercent: number; // 0..50
  zoomScalePercent: number; // 30..100
  defaultLayout: LayoutType;
  hideOnClickOverlap: boolean;
  hideDuringPauses: boolean;
  pauseThresholdMs: number; // default 1500
  centerFace: boolean;
  beautyEnabled: boolean;
  beautySmoothing: number; // 0..100
  beautyBrighten: number; // 0..100
  beautyWarmth: number; // -50..50
  beautySlimming: number; // 0..100
  beautyClarity: number; // 0..100
  avatarEnabled: boolean;
  avatarId: string | null;
  avatarSize: number; // 1.0..2.4
}

export interface AudioSettings {
  masterGain: number; // 0..2
  micMuted: boolean;
  systemMuted: boolean;
  voiceEnhance: boolean;
  voiceStrength: number; // 0..100
  normalizeLoudness: boolean;
  musicEnabled: boolean;
  musicSource: 'builtin' | 'file';
  musicId: string;
  musicFileUrl?: string;
  musicVolume: number; // 0..1
  musicDucking: boolean;
  musicDuckLevel: number; // 0.1..0.8
  musicFadeInMs: number;
  musicFadeOutMs: number;
}

export interface SubtitleSettings {
  enabled: boolean;
  locale: 'zh-CN' | 'en-US';
  styleId: SubtitleStyleId;
  position: 'bottom' | 'top';
  burnLanguage: SubtitleLanguageMode;
  fontScale: number; // 0.8..1.5
  boxOpacity: number; // 0..0.85
  chapterProgressEnabled: boolean;
  chapterProgressPosition: 'bottom' | 'top';
}

export interface ExportSettings {
  format: ExportFormat;
  quality: ExportQuality;
  videoCodec: VideoCodec;
  resolution: 720 | 1080 | 1440 | 2160;
  fps: 30 | 60;
  burnSubtitles: boolean;
  exportSrt: boolean;
  gifWidth: 480 | 640 | 800;
  gifFps: 10 | 15 | 24;
}

export interface TeleprompterSettings {
  text: string;
  mode?: "outline" | "scroll";
  fontSize: number;
  opacity: number;
  scrollSpeed: number; // px/sec
  mirrorHorizontal: boolean;
  voiceFollow: boolean;
  playing: boolean;
}

export interface StudioProject {
  schemaVersion: 1;
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  saved: boolean;
  clips: MediaClip[];
  zooms: ZoomSegment[];
  layouts: LayoutSegment[];
  overlays: OverlayItem[];
  redactions: RedactionItem[];
  subtitles: SubtitleCue[];
  chapters: ChapterItem[];
  screen: ScreenSettings;
  cursor: CursorSettings;
  camera: CameraSettings;
  audio: AudioSettings;
  subtitleSettings: SubtitleSettings;
  exportSettings: ExportSettings;
  teleprompter: TeleprompterSettings;
  kodaLink?: {
    worksRoot?: string;
    workbenchUrl?: string;
    episodeTitle?: string;
  };
}
