import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Repeat,
  Volume2,
  VolumeX,
  Grid,
  Download,
} from 'lucide-react';
import { AttachedAppView } from './components/AttachedAppView';
import { BriefInspector } from './components/BriefInspector';
import { ExportModal } from './components/ExportModal';
import { ExportsView } from './components/ExportsView';
import { SceneTimeline } from './components/SceneTimeline';
import { StoryboardView } from './components/StoryboardView';
import {
  BRIEF_PRESETS,
  buildLocalDraftScenes,
  formatTimecode,
  getSceneBounds,
  getTotalDuration,
} from './data/presets';
import { VISUAL_THEMES } from './data/themes';
import { TeaserAudioEngine } from './engine/audioEngine';
import { renderFrame } from './engine/canvasRenderer';
import { exportTeaserVideo } from './engine/videoExporter';
import type {
  AspectRatio,
  BriefPreset,
  ExportedClip,
  ExportQuality,
  Scene,
  SceneTemplate,
  StudioProject,
  TransitionType,
  VisualThemeId,
} from './types';

type ActiveView = 'studio' | 'storyboard' | 'attached' | 'exports';

function createInitialProject(): StudioProject {
  const starter = BRIEF_PRESETS[0];
  return {
    productName: starter.productName,
    ctaUrl: starter.ctaUrl,
    pitch: starter.pitch,
    script: starter.script,
    aspectRatio: starter.recommendedRatio,
    themeId: starter.themeId,
    pacing: 'energetic',
    soundtrack: 'pulse',
    showCaptions: true,
    showProgressBar: true,
    logoDataUrl: null,
    screenshotDataUrl: null,
    scenes: starter.scenes.map((s) => ({ ...s })),
  };
}

function usePreloadedImage(dataUrl: string | null): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!dataUrl) {
      setImg(null);
      return;
    }
    const image = new Image();
    image.onload = () => setImg(image);
    image.onerror = () => setImg(null);
    image.src = dataUrl;
  }, [dataUrl]);
  return img;
}

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('studio');
  const [project, setProject] = useState<StudioProject>(createInitialProject);
  const [selectedSceneId, setSelectedSceneId] = useState<string>(BRIEF_PRESETS[0].scenes[0].id);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [loopEnabled, setLoopEnabled] = useState(true);
  const [previewAudioEnabled, setPreviewAudioEnabled] = useState(true);
  const [showSafeZones, setShowSafeZones] = useState(false);
  const [currentTime, setCurrentTime] = useState(0.8);

  // AI Direction state
  const [isDirecting, setIsDirecting] = useState(false);
  const [directionError, setDirectionError] = useState<string | null>(null);
  const [directionNote, setDirectionNote] = useState<string | null>(null);

  // Export state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportElapsed, setExportElapsed] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [latestClip, setLatestClip] = useState<ExportedClip | null>(null);
  const [clips, setClips] = useState<ExportedClip[]>([]);

  const stageCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioRef = useRef<TeaserAudioEngine | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const timeRef = useRef(currentTime);
  timeRef.current = currentTime;

  const logoImage = usePreloadedImage(project.logoDataUrl);
  const screenshotImage = usePreloadedImage(project.screenshotDataUrl);

  const totalDuration = useMemo(() => getTotalDuration(project.scenes), [project.scenes]);
  const sceneBounds = useMemo(() => getSceneBounds(project.scenes), [project.scenes]);

  const canvasDims = useMemo(
    () =>
      project.aspectRatio === '9:16'
        ? { width: 720, height: 1280 }
        : { width: 1280, height: 720 },
    [project.aspectRatio]
  );

  // Draw current frame whenever state/time changes
  const drawCurrent = useCallback(
    (t: number) => {
      const canvas = stageCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderFrame(ctx, canvas.width, canvas.height, project, t, {
        showSafeZones,
        logoImage,
        screenshotImage,
      });
    },
    [project, showSafeZones, logoImage, screenshotImage]
  );

  useEffect(() => {
    if (activeView !== 'studio') return;
    drawCurrent(currentTime);
  }, [activeView, currentTime, drawCurrent]);

  // Redraw once Google Fonts finish loading
  useEffect(() => {
    if (document.fonts && document.fonts.ready) {
      void document.fonts.ready.then(() => {
        if (activeView === 'studio') drawCurrent(timeRef.current);
      });
    }
  }, [activeView, drawCurrent]);

  // Manage audio engine lifecycle
  useEffect(() => {
    return () => {
      audioRef.current?.dispose();
    };
  }, []);

  // Playback loop
  useEffect(() => {
    if (!isPlaying || activeView !== 'studio') {
      audioRef.current?.stop();
      return;
    }

    if (previewAudioEnabled && project.soundtrack !== 'muted') {
      if (!audioRef.current) audioRef.current = new TeaserAudioEngine();
      audioRef.current.start(project.soundtrack);
    } else {
      audioRef.current?.stop();
    }

    let rafId = 0;
    let lastPerf = performance.now();

    const step = (now: number) => {
      const dt = (now - lastPerf) / 1000;
      lastPerf = now;
      let next = timeRef.current + dt;

      if (next >= totalDuration) {
        if (loopEnabled) {
          next = next % totalDuration;
        } else {
          setCurrentTime(totalDuration);
          setIsPlaying(false);
          return;
        }
      }

      timeRef.current = next;
      setCurrentTime(next);
      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(rafId);
      audioRef.current?.stop();
    };
  }, [isPlaying, activeView, loopEnabled, previewAudioEnabled, project.soundtrack, totalDuration]);

  // Keep selected scene highlight synced while playing
  useEffect(() => {
    const active = sceneBounds.find((b) => currentTime >= b.start && currentTime < b.end);
    if (active && isPlaying && active.scene.id !== selectedSceneId) {
      setSelectedSceneId(active.scene.id);
    }
  }, [currentTime, isPlaying, sceneBounds, selectedSceneId]);

  // Spacebar toggles playback when not typing inside an input/textarea
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (activeView !== 'studio' || exportModalOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, exportModalOpen]);

  const updateProject = (patch: Partial<StudioProject>) => {
    setProject((prev) => ({ ...prev, ...patch }));
  };

  const handleApplyPreset = (preset: BriefPreset, ratioOverride?: AspectRatio) => {
    setIsPlaying(false);
    setDirectionError(null);
    setDirectionNote(null);
    const clonedScenes = preset.scenes.map((s) => ({
      ...s,
      bullets: s.bullets ? [...s.bullets] : undefined,
      metrics: s.metrics ? s.metrics.map((m) => ({ ...m })) : undefined,
      uiCard: s.uiCard
        ? { ...s.uiCard, rows: s.uiCard.rows.map((r) => ({ ...r })) }
        : undefined,
    }));
    setProject((prev) => ({
      ...prev,
      productName: preset.productName,
      ctaUrl: preset.ctaUrl,
      pitch: preset.pitch,
      script: preset.script,
      themeId: preset.themeId,
      aspectRatio: ratioOverride ?? preset.recommendedRatio,
      scenes: clonedScenes,
    }));
    setSelectedSceneId(clonedScenes[0].id);
    setCurrentTime(0.8);
  };

  const handleBuildLocalDraft = () => {
    setIsPlaying(false);
    setDirectionError(null);
    const nextScenes = buildLocalDraftScenes({
      productName: project.productName,
      pitch: project.pitch,
      script: project.script,
      pacing: project.pacing,
    });
    setProject((prev) => ({ ...prev, scenes: nextScenes }));
    setSelectedSceneId(nextScenes[0].id);
    setCurrentTime(0.7);
    setDirectionNote(`Built ${nextScenes.length}-scene instant draft from your script.`);
  };

  const handleDirectWithAI = async () => {
    if (!project.pitch.trim()) return;
    setIsDirecting(true);
    setDirectionError(null);
    setDirectionNote(null);
    setIsPlaying(false);

    try {
      const res = await fetch('/api/direct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productName: project.productName,
          pitch: project.pitch,
          script: project.script,
          aspectRatio: project.aspectRatio,
          pacing: project.pacing,
          ctaUrl: project.ctaUrl,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `Server error (${res.status})`);
      }

      const validTemplates: SceneTemplate[] = [
        'hook',
        'problem',
        'showcase',
        'feature_list',
        'metrics',
        'cta',
      ];
      const validTransitions: TransitionType[] = ['fade', 'slide_up', 'wipe', 'zoom'];

      const mappedScenes: Scene[] = Array.isArray(data.scenes)
        ? data.scenes.map((raw: Partial<Scene>, idx: number) => ({
            id: `ai_${Date.now()}_${idx}`,
            template: validTemplates.includes(raw.template as SceneTemplate)
              ? (raw.template as SceneTemplate)
              : 'hook',
            duration: Math.max(1.8, Math.min(6.0, Number(raw.duration) || 3.2)),
            kicker: String(raw.kicker || 'Highlight').slice(0, 32),
            headline: String(raw.headline || project.productName || 'Launch').slice(0, 90),
            subline: String(raw.subline || '').slice(0, 140),
            scriptLine: String(raw.scriptLine || raw.headline || '').slice(0, 180),
            transition: validTransitions.includes(raw.transition as TransitionType)
              ? (raw.transition as TransitionType)
              : 'fade',
            bullets: Array.isArray(raw.bullets)
              ? raw.bullets.slice(0, 3).map((b) => String(b))
              : undefined,
            metrics: Array.isArray(raw.metrics)
              ? raw.metrics.slice(0, 3).map((m) => ({
                  value: String(m.value || ''),
                  label: String(m.label || ''),
                }))
              : undefined,
            uiCard: raw.uiCard
              ? {
                  title: String(raw.uiCard.title || project.productName || 'App'),
                  primaryLabel: String(raw.uiCard.primaryLabel || 'Overview'),
                  primaryValue: String(raw.uiCard.primaryValue || 'Active'),
                  progress: Math.max(10, Math.min(100, Number(raw.uiCard.progress) || 82)),
                  rows: Array.isArray(raw.uiCard.rows)
                    ? raw.uiCard.rows.slice(0, 3).map((r) => ({
                        label: String(r.label || ''),
                        meta: String(r.meta || ''),
                        status: String(r.status || 'Active'),
                      }))
                    : [],
                }
              : undefined,
          }))
        : [];

      if (mappedScenes.length === 0) {
        throw new Error('No scenes were returned. Try refining your pitch or using Instant Draft.');
      }

      const nextTheme: VisualThemeId =
        data.suggestedTheme && data.suggestedTheme in VISUAL_THEMES
          ? (data.suggestedTheme as VisualThemeId)
          : project.themeId;

      setProject((prev) => ({
        ...prev,
        themeId: nextTheme,
        scenes: mappedScenes,
      }));
      setSelectedSceneId(mappedScenes[0].id);
      setCurrentTime(0.0);
      setIsPlaying(true);
      setDirectionNote(
        data.hookSummary
          ? `Directed ${mappedScenes.length} scenes: ${data.hookSummary}`
          : `Directed ${mappedScenes.length} scenes.`
      );
    } catch (err: unknown) {
      setDirectionError(
        err instanceof Error ? err.message : 'Unable to direct scenes right now.'
      );
    } finally {
      setIsDirecting(false);
    }
  };

  const handleUploadImage = (field: 'logoDataUrl' | 'screenshotDataUrl', file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        updateProject({ [field]: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  // Scene mutations
  const handleUpdateScene = (id: string, patch: Partial<Scene>) => {
    setProject((prev) => ({
      ...prev,
      scenes: prev.scenes.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const handleAddScene = () => {
    const newScene: Scene = {
      id: `scene_${Date.now()}`,
      template: 'feature_list',
      duration: 3.2,
      kicker: 'New beat',
      headline: 'Highlight another key benefit.',
      subline: 'Edit this line in the timeline inspector below.',
      scriptLine: 'Highlight another key benefit built for your customers.',
      transition: 'slide_up',
      bullets: ['Fast daily workflow', 'Zero manual rework', 'Ready to share'],
    };
    setProject((prev) => ({ ...prev, scenes: [...prev.scenes, newScene] }));
    setSelectedSceneId(newScene.id);
    setCurrentTime(totalDuration + 0.6);
  };

  const handleDuplicateScene = (id: string) => {
    const idx = project.scenes.findIndex((s) => s.id === id);
    if (idx === -1) return;
    const orig = project.scenes[idx];
    const copy: Scene = {
      ...orig,
      id: `scene_${Date.now()}`,
      bullets: orig.bullets ? [...orig.bullets] : undefined,
      metrics: orig.metrics ? orig.metrics.map((m) => ({ ...m })) : undefined,
      uiCard: orig.uiCard
        ? { ...orig.uiCard, rows: orig.uiCard.rows.map((r) => ({ ...r })) }
        : undefined,
    };
    const next = [...project.scenes];
    next.splice(idx + 1, 0, copy);
    setProject((prev) => ({ ...prev, scenes: next }));
    setSelectedSceneId(copy.id);
  };

  const handleDeleteScene = (id: string) => {
    if (project.scenes.length <= 1) return;
    const next = project.scenes.filter((s) => s.id !== id);
    setProject((prev) => ({ ...prev, scenes: next }));
    if (selectedSceneId === id) {
      setSelectedSceneId(next[0].id);
      setCurrentTime(0.5);
    }
  };

  const handleMoveScene = (id: string, direction: -1 | 1) => {
    const idx = project.scenes.findIndex((s) => s.id === id);
    const target = idx + direction;
    if (idx === -1 || target < 0 || target >= project.scenes.length) return;
    const next = [...project.scenes];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    setProject((prev) => ({ ...prev, scenes: next }));
  };

  const handleSelectScene = (id: string, seekToStart = false) => {
    setSelectedSceneId(id);
    if (seekToStart) {
      const bound = sceneBounds.find((b) => b.scene.id === id);
      if (bound) {
        setIsPlaying(false);
        setCurrentTime(bound.start + Math.min(0.9, (bound.end - bound.start) * 0.45));
      }
    }
  };

  // Video export handlers
  const openExportModal = () => {
    setIsPlaying(false);
    setExportError(null);
    setLatestClip(null);
    setExportProgress(0);
    setExportElapsed(0);
    setExportModalOpen(true);
  };

  const handleStartExport = async (quality: ExportQuality) => {
    setIsExporting(true);
    setExportError(null);
    setLatestClip(null);
    setExportProgress(0);
    setExportElapsed(0);

    const controller = new AbortController();
    exportAbortRef.current = controller;

    try {
      const clip = await exportTeaserVideo({
        project,
        quality,
        logoImage,
        screenshotImage,
        signal: controller.signal,
        onProgress: (pct, elapsed) => {
          setExportProgress(pct);
          setExportElapsed(elapsed);
        },
      });
      setLatestClip(clip);
      setClips((prev) => [clip, ...prev]);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      if (msg !== 'Export cancelled.') {
        setExportError(msg);
      }
    } finally {
      setIsExporting(false);
      exportAbortRef.current = null;
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  const handleDeleteClip = (id: string) => {
    setClips((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
  };

  const navItems: Array<{ id: ActiveView; label: string }> = [
    { id: 'studio', label: 'Studio' },
    { id: 'storyboard', label: 'Storyboard' },
    { id: 'attached', label: 'Attached App' },
    { id: 'exports', label: clips.length > 0 ? `Exports (${clips.length})` : 'Exports' },
  ];

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F3F5F8] flex flex-col">
      {/* Clean 3-Zone Top Bar */}
      <header className="h-[57px] px-4 sm:px-6 border-b border-white/8 bg-[#0E1116] flex items-center justify-between gap-8 sticky top-0 z-30">
        <a
          href="#studio"
          onClick={(e) => {
            e.preventDefault();
            setActiveView('studio');
          }}
          className="font-display font-bold text-base sm:text-lg tracking-tight text-[#F3F5F8] whitespace-nowrap shrink-0"
        >
          ReelCut Studio
        </a>

        <nav className="flex items-center gap-5 sm:gap-7 overflow-x-auto" aria-label="Workspace views">
          {navItems.map((item) => {
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id !== 'studio') setIsPlaying(false);
                  setActiveView(item.id);
                }}
                className={`relative py-4 text-xs sm:text-sm font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active ? 'text-[#F3F5F8]' : 'text-[#8E97A6] hover:text-[#DCE1E8]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute left-0 right-0 bottom-0 h-[2px] bg-sky-400" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={openExportModal}
            className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] font-semibold text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 shrink-0" />
            <span>Export Video</span>
          </button>
        </div>
      </header>

      {/* Main View Content */}
      {activeView === 'studio' && (
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          <BriefInspector
            project={project}
            onChange={updateProject}
            onApplyPreset={(p) => handleApplyPreset(p)}
            onDirectWithAI={handleDirectWithAI}
            onBuildLocalDraft={handleBuildLocalDraft}
            isDirecting={isDirecting}
            directionError={directionError}
            directionNote={directionNote}
            onUploadImage={handleUploadImage}
          />

          <div className="flex-1 min-w-0 flex flex-col lg:h-[calc(100vh-57px)] lg:overflow-y-auto">
            {/* Stage Viewport */}
            <main className="flex-1 min-h-[380px] flex flex-col items-center justify-center px-4 sm:px-8 py-6 bg-[#080A0D]">
              {/* Subtle metadata header above canvas */}
              <div className="w-full max-w-[920px] flex items-center justify-between gap-4 mb-3 text-xs text-[#7C8696]">
                <span className="truncate font-medium text-[#C5CCD6]">
                  {project.productName || 'Untitled Teaser'}
                </span>
                <span className="font-mono tabular-nums whitespace-nowrap shrink-0">
                  {project.aspectRatio} · {canvasDims.width}×{canvasDims.height} · 30 fps ·{' '}
                  {VISUAL_THEMES[project.themeId].name}
                </span>
              </div>

              {/* Aspect-ratio preview monitor */}
              <div className="w-full flex items-center justify-center flex-1 min-h-0">
                <canvas
                  ref={stageCanvasRef}
                  width={canvasDims.width}
                  height={canvasDims.height}
                  onClick={() => setIsPlaying((p) => !p)}
                  className={`rounded-lg border border-white/12 shadow-[0_24px_80px_rgba(0,0,0,0.65)] cursor-pointer bg-[#071B26] ${
                    project.aspectRatio === '9:16'
                      ? 'h-[50vh] max-h-[540px] min-h-[320px] w-auto aspect-[9/16]'
                      : 'w-full max-w-[920px] max-h-[52vh] aspect-video object-contain'
                  }`}
                />
              </div>

              {/* Clean Transport Bar */}
              <div className="w-full max-w-[920px] mt-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (currentTime >= totalDuration - 0.05) {
                        setCurrentTime(0);
                      }
                      setIsPlaying((p) => !p);
                    }}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1A202B] hover:bg-[#242C3B] text-[#F3F5F8] border border-white/10 text-xs font-semibold transition-colors whitespace-nowrap"
                  >
                    {isPlaying ? (
                      <>
                        <Pause className="w-3.5 h-3.5 text-sky-400" />
                        <span>Pause</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 text-sky-400" />
                        <span>Play</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    title="Restart from 00:00.0"
                    onClick={() => {
                      setCurrentTime(0);
                      setIsPlaying(true);
                    }}
                    className="p-2 rounded-lg bg-[#12161D] hover:bg-[#1C222D] text-[#A9B2C0] hover:text-white border border-white/8 transition-colors"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>

                  <span className="ml-2 text-xs font-mono tabular-nums text-[#C5CCD6] whitespace-nowrap">
                    {formatTimecode(currentTime)}{' '}
                    <span className="text-[#667080]">/ {formatTimecode(totalDuration)}</span>
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    title="Toggle loop"
                    onClick={() => setLoopEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      loopEnabled
                        ? 'bg-[#192230] text-sky-300 border-sky-400/35'
                        : 'bg-[#12161D] text-[#8E97A6] border-white/8 hover:text-white'
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>Loop</span>
                  </button>

                  <button
                    type="button"
                    title="Toggle preview soundtrack"
                    onClick={() => setPreviewAudioEnabled((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      previewAudioEnabled && project.soundtrack !== 'muted'
                        ? 'bg-[#192230] text-sky-300 border-sky-400/35'
                        : 'bg-[#12161D] text-[#8E97A6] border-white/8 hover:text-white'
                    }`}
                  >
                    {previewAudioEnabled && project.soundtrack !== 'muted' ? (
                      <Volume2 className="w-3.5 h-3.5" />
                    ) : (
                      <VolumeX className="w-3.5 h-3.5" />
                    )}
                    <span>Audio</span>
                  </button>

                  <button
                    type="button"
                    title="Toggle social/web safe-area guides (preview only)"
                    onClick={() => setShowSafeZones((v) => !v)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors whitespace-nowrap ${
                      showSafeZones
                        ? 'bg-[#192230] text-sky-300 border-sky-400/35'
                        : 'bg-[#12161D] text-[#8E97A6] border-white/8 hover:text-white'
                    }`}
                  >
                    <Grid className="w-3.5 h-3.5" />
                    <span>Safe Zone</span>
                  </button>
                </div>
              </div>
            </main>

            {/* Bottom Timeline + Inline Scene Inspector */}
            <SceneTimeline
              scenes={project.scenes}
              currentTime={currentTime}
              selectedSceneId={selectedSceneId}
              onSeek={(t) => {
                setIsPlaying(false);
                setCurrentTime(t);
              }}
              onSelectScene={handleSelectScene}
              onUpdateScene={handleUpdateScene}
              onAddScene={handleAddScene}
              onDuplicateScene={handleDuplicateScene}
              onDeleteScene={handleDeleteScene}
              onMoveScene={handleMoveScene}
            />
          </div>
        </div>
      )}

      {activeView === 'storyboard' && (
        <StoryboardView
          project={project}
          logoImage={logoImage}
          screenshotImage={screenshotImage}
          onUpdateScene={handleUpdateScene}
          onAddScene={handleAddScene}
          onDeleteScene={handleDeleteScene}
          onMoveScene={handleMoveScene}
          onOpenInStudio={(sceneId) => {
            handleSelectScene(sceneId, true);
            setActiveView('studio');
          }}
        />
      )}

      {activeView === 'attached' && (
        <AttachedAppView
          onLoadAttachedBrief={(ratio) => {
            handleApplyPreset(BRIEF_PRESETS[0], ratio);
            setActiveView('studio');
          }}
        />
      )}

      {activeView === 'exports' && (
        <ExportsView
          project={project}
          clips={clips}
          onDeleteClip={handleDeleteClip}
          onOpenExportModal={openExportModal}
        />
      )}

      <ExportModal
        open={exportModalOpen}
        project={project}
        isExporting={isExporting}
        progress={exportProgress}
        elapsedSec={exportElapsed}
        error={exportError}
        latestClip={latestClip}
        onClose={() => setExportModalOpen(false)}
        onStartExport={handleStartExport}
        onCancelExport={handleCancelExport}
        onViewLibrary={() => {
          setExportModalOpen(false);
          setActiveView('exports');
        }}
      />
    </div>
  );
}
