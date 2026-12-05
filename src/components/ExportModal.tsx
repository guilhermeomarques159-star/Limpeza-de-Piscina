import React, { useState } from 'react';
import { X, Download, CheckCircle2, Film } from 'lucide-react';
import { getTotalDuration } from '../data/presets';
import { getExportDimensions } from '../engine/videoExporter';
import type { ExportedClip, ExportQuality, StudioProject } from '../types';

interface ExportModalProps {
  open: boolean;
  project: StudioProject;
  isExporting: boolean;
  progress: number;
  elapsedSec: number;
  error: string | null;
  latestClip: ExportedClip | null;
  onClose: () => void;
  onStartExport: (quality: ExportQuality) => void;
  onCancelExport: () => void;
  onViewLibrary: () => void;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  project,
  isExporting,
  progress,
  elapsedSec,
  error,
  latestClip,
  onClose,
  onStartExport,
  onCancelExport,
  onViewLibrary,
}) => {
  const [quality, setQuality] = useState<ExportQuality>('720p');

  if (!open) return null;

  const totalDuration = getTotalDuration(project.scenes);
  const dims = getExportDimensions(project.aspectRatio, quality);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
    >
      <div className="w-full max-w-md bg-[#12161E] border border-white/12 rounded-xl overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between">
          <h2 id="export-modal-title" className="font-display font-semibold text-base text-[#F3F5F8]">
            Export Video Teaser
          </h2>
          {!isExporting && (
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-[#8E97A6] hover:text-white rounded-md"
              aria-label="Close export modal"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="p-5 space-y-5">
          {!isExporting && !latestClip && (
            <>
              <div className="space-y-1 text-sm">
                <p className="font-semibold text-[#F3F5F8]">
                  {project.productName || 'Untitled Product Teaser'}
                </p>
                <p className="text-xs text-[#8E97A6] font-mono tabular-nums">
                  {project.aspectRatio} · {dims.width}×{dims.height} · 30 fps · {totalDuration.toFixed(1)}s ·{' '}
                  {project.soundtrack === 'muted' ? 'No audio' : `${project.soundtrack} audio`}
                </p>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-[#9BA4B2]">Resolution</label>
                <div className="grid grid-cols-2 gap-2">
                  {(['720p', '1080p'] as ExportQuality[]).map((q) => {
                    const d = getExportDimensions(project.aspectRatio, q);
                    const active = quality === q;
                    return (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuality(q)}
                        className={`p-3 rounded-lg border text-left transition-colors ${
                          active
                            ? 'bg-[#1B2432] border-sky-400 text-[#F3F5F8]'
                            : 'bg-[#0B0D10] border-white/10 text-[#9BA4B2] hover:border-white/20'
                        }`}
                      >
                        <p className="text-sm font-semibold">{q === '1080p' ? 'Full HD 1080p' : 'HD 720p'}</p>
                        <p className="text-xs font-mono tabular-nums text-[#7C8696] mt-0.5">
                          {d.width}×{d.height}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <p className="text-xs text-[#7C8696] leading-relaxed">
                Renders in real time ({totalDuration.toFixed(1)}s) using your browser encoder with the selected music bed mixed in. Keep this tab visible during recording.
              </p>

              {error && (
                <p className="text-xs text-red-300 bg-red-500/10 border border-red-400/25 rounded-lg px-3 py-2">
                  {error}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-[#1A1F28] hover:bg-[#232A36] text-[#DCE1E8] text-sm font-medium transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => onStartExport(quality)}
                  className="flex-1 py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  <Film className="w-4 h-4" />
                  <span>Start Render</span>
                </button>
              </div>
            </>
          )}

          {isExporting && (
            <div className="space-y-4 py-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#F3F5F8]">Encoding video stream…</span>
                <span className="font-mono tabular-nums text-sky-300">{progress}%</span>
              </div>
              <div className="w-full h-2 bg-[#0B0D10] rounded-full overflow-hidden border border-white/8">
                <div
                  className="h-full bg-sky-400 transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-xs font-mono tabular-nums text-[#8E97A6]">
                {elapsedSec.toFixed(1)}s / {totalDuration.toFixed(1)}s · {dims.width}×{dims.height} · 30 fps
              </p>
              <button
                type="button"
                onClick={onCancelExport}
                className="w-full py-2 px-4 rounded-lg bg-[#1A1F28] hover:bg-red-500/20 hover:text-red-200 text-[#C5CCD6] border border-white/10 text-xs font-medium transition-colors"
              >
                Cancel Export
              </button>
            </div>
          )}

          {!isExporting && latestClip && (
            <div className="space-y-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[#F3F5F8]">Export complete</p>
                  <p className="text-xs text-[#8E97A6] font-mono tabular-nums truncate mt-0.5">
                    {latestClip.fileName} · {latestClip.resolution}
                  </p>
                </div>
              </div>

              <div className="bg-[#080A0D] rounded-lg overflow-hidden border border-white/10 flex justify-center">
                <video
                  src={latestClip.url}
                  controls
                  autoPlay
                  loop
                  playsInline
                  className={
                    latestClip.aspectRatio === '9:16'
                      ? 'h-[260px] w-auto object-contain'
                      : 'w-full aspect-video object-contain'
                  }
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onViewLibrary}
                  className="flex-1 py-2.5 px-3 rounded-lg bg-[#1A1F28] hover:bg-[#232A36] text-[#DCE1E8] text-xs font-medium transition-colors"
                >
                  Open Exports Library
                </button>
                <a
                  href={latestClip.url}
                  download={latestClip.fileName}
                  className="flex-1 py-2.5 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Clip</span>
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
