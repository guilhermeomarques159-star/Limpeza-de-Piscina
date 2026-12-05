import React, { useRef } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { formatTimecode, getSceneBounds } from '../data/presets';
import type { Scene, SceneTemplate, TransitionType } from '../types';

interface SceneTimelineProps {
  scenes: Scene[];
  currentTime: number;
  selectedSceneId: string;
  onSeek: (time: number) => void;
  onSelectScene: (id: string, seekToStart?: boolean) => void;
  onUpdateScene: (id: string, patch: Partial<Scene>) => void;
  onAddScene: () => void;
  onDuplicateScene: (id: string) => void;
  onDeleteScene: (id: string) => void;
  onMoveScene: (id: string, direction: -1 | 1) => void;
}

const TEMPLATE_LABELS: Record<SceneTemplate, string> = {
  hook: 'Hook',
  problem: 'Problem',
  showcase: 'Showcase',
  feature_list: 'Features',
  metrics: 'Metrics',
  cta: 'End Card',
};

const TRANSITION_LABELS: Record<TransitionType, string> = {
  fade: 'Crossfade',
  slide_up: 'Slide Up',
  wipe: 'Wipe Reveal',
  zoom: 'Push Zoom',
};

export const SceneTimeline: React.FC<SceneTimelineProps> = ({
  scenes,
  currentTime,
  selectedSceneId,
  onSeek,
  onSelectScene,
  onUpdateScene,
  onAddScene,
  onDuplicateScene,
  onDeleteScene,
  onMoveScene,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const bounds = getSceneBounds(scenes);
  const totalDuration = bounds.length > 0 ? bounds[bounds.length - 1].end : 1;
  const selectedIndex = Math.max(
    0,
    scenes.findIndex((s) => s.id === selectedSceneId)
  );
  const selectedScene = scenes[selectedIndex];

  const handleTrackPointer = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    onSeek(ratio * totalDuration);
  };

  const playheadPercent = Math.max(0, Math.min(100, (currentTime / totalDuration) * 100));

  return (
    <section className="bg-[#11141A] border-t border-white/8 px-4 sm:px-6 py-4 space-y-4">
      {/* Timeline header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-[#8E97A6]">
          <span className="font-semibold text-[#F3F5F8]">Timeline</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{scenes.length} scenes</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{totalDuration.toFixed(1)}s total</span>
        </div>

        <button
          type="button"
          onClick={onAddScene}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#181D26] hover:bg-[#222936] text-[#E6EBF2] border border-white/10 text-xs font-medium transition-colors whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5 text-sky-400" />
          <span>Add Scene</span>
        </button>
      </div>

      {/* Scrubbable ruler + proportional track */}
      <div className="space-y-1.5">
        <div
          ref={trackRef}
          onClick={handleTrackPointer}
          role="slider"
          aria-label="Video playhead scrubber"
          aria-valuemin={0}
          aria-valuemax={Number(totalDuration.toFixed(1))}
          aria-valuenow={Number(currentTime.toFixed(1))}
          tabIndex={0}
          className="relative h-5 flex items-end justify-between text-[10px] font-mono tabular-nums text-[#6B7484] select-none cursor-ew-resize border-b border-white/8 pb-1"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => (
            <span key={frac}>{formatTimecode(totalDuration * frac)}</span>
          ))}
          {/* Playhead triangle */}
          <div
            className="absolute top-0 bottom-0 w-px bg-sky-400 pointer-events-none"
            style={{ left: `${playheadPercent}%` }}
          >
            <div className="w-2.5 h-2.5 -translate-x-1/2 bg-sky-400 rotate-45 -mt-0.5 rounded-[1px]" />
          </div>
        </div>

        <div className="relative flex gap-1.5 overflow-x-auto pb-1">
          {bounds.map(({ scene, start, end, index }) => {
            const widthPct = ((end - start) / totalDuration) * 100;
            const isSelected = scene.id === selectedScene?.id;
            const isPlayingHere = currentTime >= start && currentTime < end;
            return (
              <button
                key={scene.id}
                type="button"
                onClick={() => onSelectScene(scene.id, true)}
                style={{ width: `${widthPct}%`, minWidth: '104px' }}
                className={`text-left px-3 py-2.5 rounded-lg border transition-colors flex flex-col justify-between gap-1 shrink-0 sm:shrink ${
                  isSelected
                    ? 'bg-[#1A2535] border-sky-400 text-[#F3F5F8]'
                    : isPlayingHere
                      ? 'bg-[#171C25] border-white/25 text-[#F3F5F8]'
                      : 'bg-[#0D1015] border-white/8 text-[#9BA4B2] hover:border-white/20 hover:text-[#E2E8F0]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums">
                  <span className={isSelected ? 'text-sky-300 font-semibold' : 'text-[#7C8696]'}>
                    {String(index + 1).padStart(2, '0')} · {TEMPLATE_LABELS[scene.template]}
                  </span>
                  <span className="text-[#7C8696]">{scene.duration.toFixed(1)}s</span>
                </div>
                <p className="text-xs font-semibold truncate text-[#F3F5F8]">
                  {scene.headline || 'Untitled scene'}
                </p>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selected scene inline inspector */}
      {selectedScene && (
        <div className="pt-3 border-t border-white/6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#8E97A6]">
              <span className="font-semibold text-[#F3F5F8]">
                Scene {String(selectedIndex + 1).padStart(2, '0')} Editor
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {formatTimecode(bounds[selectedIndex]?.start ?? 0)} – {formatTimecode(bounds[selectedIndex]?.end ?? 0)}
              </span>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                title="Move scene left"
                disabled={selectedIndex === 0}
                onClick={() => onMoveScene(selectedScene.id, -1)}
                className="p-1.5 rounded-md bg-[#161A22] hover:bg-[#212734] disabled:opacity-30 text-[#C5CCD6] border border-white/8"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Move scene right"
                disabled={selectedIndex === scenes.length - 1}
                onClick={() => onMoveScene(selectedScene.id, 1)}
                className="p-1.5 rounded-md bg-[#161A22] hover:bg-[#212734] disabled:opacity-30 text-[#C5CCD6] border border-white/8"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Duplicate scene"
                onClick={() => onDuplicateScene(selectedScene.id)}
                className="p-1.5 rounded-md bg-[#161A22] hover:bg-[#212734] text-[#C5CCD6] border border-white/8"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                title="Delete scene"
                disabled={scenes.length <= 1}
                onClick={() => onDeleteScene(selectedScene.id)}
                className="p-1.5 rounded-md bg-[#161A22] hover:bg-red-500/20 hover:text-red-300 disabled:opacity-30 text-[#C5CCD6] border border-white/8"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
            <div className="lg:col-span-2 space-y-1">
              <label className="block text-[11px] font-medium text-[#8E97A6]">Layout</label>
              <select
                value={selectedScene.template}
                onChange={(e) =>
                  onUpdateScene(selectedScene.id, { template: e.target.value as SceneTemplate })
                }
                className="w-full px-2.5 py-2 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
              >
                {(Object.keys(TEMPLATE_LABELS) as SceneTemplate[]).map((t) => (
                  <option key={t} value={t}>
                    {TEMPLATE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="block text-[11px] font-medium text-[#8E97A6]">Transition</label>
              <select
                value={selectedScene.transition}
                onChange={(e) =>
                  onUpdateScene(selectedScene.id, { transition: e.target.value as TransitionType })
                }
                className="w-full px-2.5 py-2 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
              >
                {(Object.keys(TRANSITION_LABELS) as TransitionType[]).map((tr) => (
                  <option key={tr} value={tr}>
                    {TRANSITION_LABELS[tr]}
                  </option>
                ))}
              </select>
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="block text-[11px] font-medium text-[#8E97A6]">
                Duration ({selectedScene.duration.toFixed(1)}s)
              </label>
              <input
                type="range"
                min={1.8}
                max={6.0}
                step={0.1}
                value={selectedScene.duration}
                onChange={(e) =>
                  onUpdateScene(selectedScene.id, { duration: parseFloat(e.target.value) })
                }
                className="w-full accent-sky-500 mt-2"
              />
            </div>

            <div className="lg:col-span-2 space-y-1">
              <label className="block text-[11px] font-medium text-[#8E97A6]">Kicker</label>
              <input
                type="text"
                value={selectedScene.kicker}
                onChange={(e) => onUpdateScene(selectedScene.id, { kicker: e.target.value })}
                className="w-full px-2.5 py-2 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="lg:col-span-4 space-y-1">
              <label className="block text-[11px] font-medium text-[#8E97A6]">Headline</label>
              <input
                type="text"
                value={selectedScene.headline}
                onChange={(e) => onUpdateScene(selectedScene.id, { headline: e.target.value })}
                className="w-full px-2.5 py-2 text-xs font-semibold bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="lg:col-span-6 space-y-1">
              <label className="block text-[11px] font-medium text-[#8E97A6]">Supporting line</label>
              <input
                type="text"
                value={selectedScene.subline}
                onChange={(e) => onUpdateScene(selectedScene.id, { subline: e.target.value })}
                className="w-full px-2.5 py-2 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
              />
            </div>

            <div className="lg:col-span-6 space-y-1">
              <label className="block text-[11px] font-medium text-[#8E97A6]">
                Caption / Voiceover line
              </label>
              <input
                type="text"
                value={selectedScene.scriptLine}
                onChange={(e) => onUpdateScene(selectedScene.id, { scriptLine: e.target.value })}
                className="w-full px-2.5 py-2 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
              />
            </div>
          </div>

          {/* Template-specific extra fields */}
          {(selectedScene.template === 'problem' || selectedScene.template === 'feature_list') && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              {[0, 1, 2].map((bIdx) => {
                const current = selectedScene.bullets?.[bIdx] ?? '';
                return (
                  <div key={bIdx} className="space-y-1">
                    <label className="block text-[11px] font-medium text-[#8E97A6]">
                      Point 0{bIdx + 1}
                    </label>
                    <input
                      type="text"
                      value={current}
                      onChange={(e) => {
                        const next = [
                          selectedScene.bullets?.[0] ?? '',
                          selectedScene.bullets?.[1] ?? '',
                          selectedScene.bullets?.[2] ?? '',
                        ];
                        next[bIdx] = e.target.value;
                        onUpdateScene(selectedScene.id, { bullets: next });
                      }}
                      className="w-full px-2.5 py-1.5 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
                    />
                  </div>
                );
              })}
            </div>
          )}

          {selectedScene.template === 'metrics' && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
              {[0, 1, 2].map((mIdx) => {
                const item = selectedScene.metrics?.[mIdx] ?? { value: '', label: '' };
                return (
                  <div key={mIdx} className="flex gap-1.5">
                    <input
                      type="text"
                      value={item.value}
                      placeholder="Value"
                      onChange={(e) => {
                        const next = [0, 1, 2].map((k) => ({
                          value: selectedScene.metrics?.[k]?.value ?? '',
                          label: selectedScene.metrics?.[k]?.label ?? '',
                        }));
                        next[mIdx].value = e.target.value;
                        onUpdateScene(selectedScene.id, { metrics: next });
                      }}
                      className="w-24 px-2 py-1.5 text-xs font-mono font-semibold bg-[#0B0D10] border border-white/10 rounded-md text-sky-300 focus:outline-none focus:border-sky-400"
                    />
                    <input
                      type="text"
                      value={item.label}
                      placeholder="Label"
                      onChange={(e) => {
                        const next = [0, 1, 2].map((k) => ({
                          value: selectedScene.metrics?.[k]?.value ?? '',
                          label: selectedScene.metrics?.[k]?.label ?? '',
                        }));
                        next[mIdx].label = e.target.value;
                        onUpdateScene(selectedScene.id, { metrics: next });
                      }}
                      className="flex-1 min-w-0 px-2 py-1.5 text-xs bg-[#0B0D10] border border-white/10 rounded-md text-[#F3F5F8] focus:outline-none focus:border-sky-400"
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
