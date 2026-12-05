export type AspectRatio = '16:9' | '9:16';

export type VisualThemeId = 'aqua' | 'obsidian' | 'solar' | 'swiss' | 'emerald';

export type PacingId = 'snappy' | 'energetic' | 'cinematic';

export type SoundtrackId = 'pulse' | 'ambient' | 'minimal' | 'muted';

export type SceneTemplate =
  | 'hook'
  | 'problem'
  | 'showcase'
  | 'feature_list'
  | 'metrics'
  | 'cta';

export type TransitionType = 'fade' | 'slide_up' | 'wipe' | 'zoom';

export type ExportQuality = '720p' | '1080p';

export interface SceneMetric {
  value: string;
  label: string;
}

export interface SceneUiRow {
  label: string;
  meta: string;
  status: string;
}

export interface SceneUiCard {
  title: string;
  primaryLabel: string;
  primaryValue: string;
  progress: number; // 0 to 100
  rows: SceneUiRow[];
}

export interface Scene {
  id: string;
  template: SceneTemplate;
  duration: number; // seconds
  kicker: string;
  headline: string;
  subline: string;
  scriptLine: string;
  transition: TransitionType;
  bullets?: string[];
  metrics?: SceneMetric[];
  uiCard?: SceneUiCard;
}

export interface StudioProject {
  productName: string;
  ctaUrl: string;
  pitch: string;
  script: string;
  aspectRatio: AspectRatio;
  themeId: VisualThemeId;
  pacing: PacingId;
  soundtrack: SoundtrackId;
  showCaptions: boolean;
  showProgressBar: boolean;
  logoDataUrl: string | null;
  screenshotDataUrl: string | null;
  scenes: Scene[];
}

export interface BriefPreset {
  id: string;
  label: string;
  tag: string;
  productName: string;
  ctaUrl: string;
  themeId: VisualThemeId;
  recommendedRatio: AspectRatio;
  pitch: string;
  script: string;
  scenes: Scene[];
}

export interface ExportedClip {
  id: string;
  title: string;
  aspectRatio: AspectRatio;
  resolution: string;
  duration: number;
  sizeBytes: number;
  mimeType: string;
  fileName: string;
  url: string;
  createdAt: string;
  themeId: VisualThemeId;
  sceneCount: number;
}
