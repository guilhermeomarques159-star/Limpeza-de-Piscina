import React from 'react';
import { Download, Trash2, Film, FileText, Code2 } from 'lucide-react';
import { buildSrtContent } from '../data/presets';
import type { ExportedClip, StudioProject } from '../types';

interface ExportsViewProps {
  project: StudioProject;
  clips: ExportedClip[];
  onDeleteClip: (id: string) => void;
  onOpenExportModal: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function triggerTextDownload(content: string, fileName: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ExportsView: React.FC<ExportsViewProps> = ({
  project,
  clips,
  onDeleteClip,
  onOpenExportModal,
}) => {
  const slug =
    (project.productName || 'teaser')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'teaser';

  return (
    <main className="max-w-[1360px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/8 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F3F5F8]">
            Exports Library
          </h1>
          <p className="text-sm text-[#8E97A6] mt-1">
            Rendered video clips from this session · Download WebM clips, SRT subtitles, or storyboard JSON.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(buildSrtContent(project.scenes), `${slug}.srt`, 'text/plain;charset=utf-8')
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#161A22] hover:bg-[#1F2530] border border-white/10 text-xs font-medium text-[#E2E8F0] whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-sky-400" />
            <span>Download .SRT</span>
          </button>
          <button
            type="button"
            onClick={() =>
              triggerTextDownload(
                JSON.stringify(
                  {
                    productName: project.productName,
                    aspectRatio: project.aspectRatio,
                    themeId: project.themeId,
                    ctaUrl: project.ctaUrl,
                    scenes: project.scenes,
                  },
                  null,
                  2
                ),
                `${slug}-storyboard.json`,
                'application/json'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#161A22] hover:bg-[#1F2530] border border-white/10 text-xs font-medium text-[#E2E8F0] whitespace-nowrap"
          >
            <Code2 className="w-3.5 h-3.5 text-sky-400" />
            <span>Download JSON</span>
          </button>
          <button
            type="button"
            onClick={onOpenExportModal}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] font-semibold text-sm transition-colors whitespace-nowrap"
          >
            <Film className="w-4 h-4" />
            <span>Render New Clip</span>
          </button>
        </div>
      </div>

      {clips.length === 0 ? (
        <div className="bg-[#11141A] border border-white/8 rounded-xl px-6 py-20 text-center space-y-4">
          <div className="w-12 h-12 rounded-lg bg-[#181D26] border border-white/10 flex items-center justify-center mx-auto text-sky-400">
            <Film className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h2 className="font-display text-lg font-semibold text-[#F3F5F8]">
              No exported clips yet
            </h2>
            <p className="text-sm text-[#8E97A6]">
              Export your current {project.aspectRatio} timeline directly in the browser to preview and download a playable video file with audio.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenExportModal}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] font-semibold text-sm transition-colors"
          >
            <Download className="w-4 h-4" />
            <span>Export Current Teaser</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {clips.map((clip) => (
            <article
              key={clip.id}
              className="bg-[#11141A] border border-white/8 rounded-xl p-4 flex flex-col gap-3.5"
            >
              <div className="bg-[#080A0D] rounded-lg overflow-hidden border border-white/8 flex items-center justify-center">
                <video
                  src={clip.url}
                  controls
                  playsInline
                  className={
                    clip.aspectRatio === '9:16'
                      ? 'h-[360px] w-auto object-contain'
                      : 'w-full aspect-video object-contain'
                  }
                />
              </div>

              <div className="space-y-1">
                <h2 className="font-display font-semibold text-base text-[#F3F5F8] truncate">
                  {clip.title}
                </h2>
                <p className="text-xs text-[#8E97A6] font-mono tabular-nums">
                  {clip.resolution} · {clip.duration.toFixed(1)}s · {formatBytes(clip.sizeBytes)} · {clip.createdAt}
                </p>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <a
                  href={clip.url}
                  download={clip.fileName}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] font-semibold text-xs transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download Video</span>
                </a>
                <button
                  type="button"
                  title="Delete exported clip"
                  onClick={() => onDeleteClip(clip.id)}
                  className="p-2 rounded-lg bg-[#181D26] hover:bg-red-500/20 text-[#9BA4B2] hover:text-red-300 border border-white/10 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
};
