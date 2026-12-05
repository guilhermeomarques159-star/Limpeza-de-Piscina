import React, { useEffect, useRef } from 'react';
import { Plus, Play, Trash2, ArrowLeft, ArrowRight } from 'lucide-react';
import { formatTimecode, getSceneBounds } from '../data/presets';
import { renderSceneThumbnail } from '../engine/canvasRenderer';
import type { Scene, SceneTemplate, StudioProject } from '../types';

interface StoryboardViewProps {
  project: StudioProject;
  logoImage: HTMLImageElement | null;
  screenshotImage: HTMLImageElement | null;
  onUpdateScene: (id: string, patch: Partial<Scene>) => void;
  onAddScene: () => void;
  onDeleteScene: (id: string) => void;
  onMoveScene: (id: string, direction: -1 | 1) => void;
  onOpenInStudio: (sceneId: string) => void;
}

const SceneThumb: React.FC<{
  project: StudioProject;
  sceneIndex: number;
  logoImage: HTMLImageElement | null;
  screenshotImage: HTMLImageElement | null;
}> = ({ project, sceneIndex, logoImage, screenshotImage }) => {
  const ref = useRef<HTMLCanvasElement | null>(null);
  const isVertical = project.aspectRatio === '9:16';
  const width = isVertical ? 360 : 640;
  const height = isVertical ? 640 : 360;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    renderSceneThumbnail(canvas, project, sceneIndex, logoImage, screenshotImage);
  }, [project, sceneIndex, logoImage, screenshotImage]);

  return (
    <canvas
      ref={ref}
      width={width}
      height={height}
      className={`w-full rounded-md border border-white/10 bg-[#080A0D] ${
        isVertical ? 'aspect-[9/16] max-h-[340px] object-contain mx-auto' : 'aspect-video'
      }`}
    />
  );
};

export const StoryboardView: React.FC<StoryboardViewProps> = ({
  project,
  logoImage,
  screenshotImage,
  onUpdateScene,
  onAddScene,
  onDeleteScene,
  onMoveScene,
  onOpenInStudio,
}) => {
  const bounds = getSceneBounds(project.scenes);
  const totalDuration = bounds.length > 0 ? bounds[bounds.length - 1].end : 0;

  return (
    <main className="max-w-[1360px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/8 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F3F5F8]">
            Storyboard Sheet
          </h1>
          <p className="text-sm text-[#8E97A6] mt-1">
            {project.productName || 'Untitled Project'} · {project.aspectRatio} ·{' '}
            <span className="font-mono tabular-nums">{project.scenes.length} scenes</span> ·{' '}
            <span className="font-mono tabular-nums">{totalDuration.toFixed(1)}s runtime</span>
          </p>
        </div>

        <button
          type="button"
          onClick={onAddScene}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] font-semibold text-sm transition-colors whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add Scene</span>
        </button>
      </div>

      <div
        className={`grid gap-6 ${
          project.aspectRatio === '9:16'
            ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4'
            : 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
        }`}
      >
        {bounds.map(({ scene, start, end, index }) => (
          <article
            key={scene.id}
            className="bg-[#11141A] border border-white/8 rounded-xl p-4 flex flex-col gap-3.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs text-[#8E97A6]">
              <span className="font-mono tabular-nums">
                {String(index + 1).padStart(2, '0')} · {formatTimecode(start)} – {formatTimecode(end)}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="Preview in Studio"
                  onClick={() => onOpenInStudio(scene.id)}
                  className="p-1 text-sky-400 hover:text-sky-300"
                >
                  <Play className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Move earlier"
                  disabled={index === 0}
                  onClick={() => onMoveScene(scene.id, -1)}
                  className="p-1 text-[#8E97A6] hover:text-white disabled:opacity-25"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Move later"
                  disabled={index === project.scenes.length - 1}
                  onClick={() => onMoveScene(scene.id, 1)}
                  className="p-1 text-[#8E97A6] hover:text-white disabled:opacity-25"
                >
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Remove scene"
                  disabled={project.scenes.length <= 1}
                  onClick={() => onDeleteScene(scene.id)}
                  className="p-1 text-[#8E97A6] hover:text-red-400 disabled:opacity-25"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onOpenInStudio(scene.id)}
              className="block w-full text-left group"
            >
              <SceneThumb
                project={project}
                sceneIndex={index}
                logoImage={logoImage}
                screenshotImage={screenshotImage}
              />
            </button>

            <div className="space-y-2.5">
              <div className="flex items-center gap-2">
                <select
                  value={scene.template}
                  onChange={(e) =>
                    onUpdateScene(scene.id, { template: e.target.value as SceneTemplate })
                  }
                  className="flex-1 px-2.5 py-1.5 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
                >
                  <option value="hook">Hook</option>
                  <option value="problem">Problem</option>
                  <option value="showcase">Showcase</option>
                  <option value="feature_list">Features</option>
                  <option value="metrics">Metrics</option>
                  <option value="cta">End Card</option>
                </select>
                <input
                  type="number"
                  min={1.5}
                  max={8}
                  step={0.1}
                  value={scene.duration}
                  onChange={(e) =>
                    onUpdateScene(scene.id, {
                      duration: Math.max(1.5, Math.min(8, parseFloat(e.target.value) || 3)),
                    })
                  }
                  className="w-16 px-2 py-1.5 text-xs font-mono tabular-nums text-right bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
                />
                <span className="text-xs font-mono text-[#7C8696]">s</span>
              </div>

              <input
                type="text"
                value={scene.headline}
                onChange={(e) => onUpdateScene(scene.id, { headline: e.target.value })}
                placeholder="Headline"
                className="w-full px-2.5 py-1.5 text-sm font-semibold bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
              />

              <textarea
                rows={2}
                value={scene.scriptLine}
                onChange={(e) => onUpdateScene(scene.id, { scriptLine: e.target.value })}
                placeholder="Voiceover / subtitle line"
                className="w-full px-2.5 py-1.5 text-xs leading-relaxed bg-[#0B0D10] border border-white/10 rounded-md text-[#C5CCD6] focus:outline-none focus:border-sky-400 resize-none"
              />
            </div>
          </article>
        ))}
      </div>
    </main>
  );
};
