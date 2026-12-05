import React from 'react';
import {
  Wand2,
  Layers,
  Upload,
  X,
  Monitor,
  Smartphone,
  Volume2,
  VolumeX,
  RotateCcw,
} from 'lucide-react';
import { BRIEF_PRESETS } from '../data/presets';
import { THEME_LIST } from '../data/themes';
import type {
  AspectRatio,
  BriefPreset,
  PacingId,
  SoundtrackId,
  StudioProject,
  VisualThemeId,
} from '../types';

interface BriefInspectorProps {
  project: StudioProject;
  onChange: (patch: Partial<StudioProject>) => void;
  onApplyPreset: (preset: BriefPreset) => void;
  onDirectWithAI: () => void;
  onBuildLocalDraft: () => void;
  isDirecting: boolean;
  directionError: string | null;
  directionNote: string | null;
  onUploadImage: (field: 'logoDataUrl' | 'screenshotDataUrl', file: File) => void;
}

const PACING_OPTIONS: Array<{ id: PacingId; label: string }> = [
  { id: 'snappy', label: 'Snappy' },
  { id: 'energetic', label: 'Balanced' },
  { id: 'cinematic', label: 'Cinematic' },
];

const SOUNDTRACK_OPTIONS: Array<{ id: SoundtrackId; label: string }> = [
  { id: 'pulse', label: 'Pulse Synth' },
  { id: 'ambient', label: 'Warm Ambient' },
  { id: 'minimal', label: 'Crisp Minimal' },
  { id: 'muted', label: 'Silent' },
];

export const BriefInspector: React.FC<BriefInspectorProps> = ({
  project,
  onChange,
  onApplyPreset,
  onDirectWithAI,
  onBuildLocalDraft,
  isDirecting,
  directionError,
  directionNote,
  onUploadImage,
}) => {
  const handleFile = (field: 'logoDataUrl' | 'screenshotDataUrl') => (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadImage(field, file);
    }
    e.target.value = '';
  };

  return (
    <aside className="w-full lg:w-[372px] xl:w-[392px] shrink-0 bg-[#11141A] border-b lg:border-b-0 lg:border-r border-white/8 flex flex-col lg:h-[calc(100vh-57px)] lg:overflow-y-auto">
      <div className="p-5 space-y-6">
        {/* Format selector */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#C5CCD6]">Output Format</h2>
            <span className="text-xs font-mono tabular-nums text-[#7C8696]">
              {project.aspectRatio === '16:9' ? '1280×720 · Web' : '720×1280 · Reel'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 bg-[#0B0D10] border border-white/8 rounded-lg">
            {(['16:9', '9:16'] as AspectRatio[]).map((ratio) => {
              const active = project.aspectRatio === ratio;
              return (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => onChange({ aspectRatio: ratio })}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-md text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#1D2430] text-[#F3F5F8] border border-white/12'
                      : 'text-[#8E97A6] hover:text-[#F3F5F8] border border-transparent'
                  }`}
                >
                  {ratio === '16:9' ? (
                    <Monitor className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  ) : (
                    <Smartphone className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                  )}
                  <span>{ratio === '16:9' ? '16:9 Web Hero' : '9:16 Social Reel'}</span>
                </button>
              );
            })}
          </div>
        </section>

        <div className="h-px bg-white/6" />

        {/* Starter Briefs */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-semibold text-[#C5CCD6]">Starter Briefs</h2>
            <button
              type="button"
              onClick={() =>
                onChange({
                  productName: '',
                  ctaUrl: '',
                  pitch: '',
                  script: '',
                })
              }
              className="text-xs text-[#7C8696] hover:text-[#F3F5F8] inline-flex items-center gap-1 transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {BRIEF_PRESETS.map((preset) => {
              const isCurrent = project.productName === preset.productName;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onApplyPreset(preset)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap border ${
                    isCurrent
                      ? 'bg-sky-500/14 text-sky-300 border-sky-400/40'
                      : 'bg-[#161A22] text-[#A9B2C0] border-white/8 hover:text-[#F3F5F8] hover:border-white/18'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Product Pitch & Script */}
        <section className="space-y-3.5">
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1.5">
              <label htmlFor="product-name" className="block text-xs font-medium text-[#9BA4B2]">
                Product name
              </label>
              <input
                id="product-name"
                type="text"
                value={project.productName}
                onChange={(e) => onChange({ productName: e.target.value })}
                placeholder="e.g. G.M Piscinas Pro"
                className="w-full px-3 py-2 text-sm bg-[#0B0D10] border border-white/10 rounded-lg text-[#F3F5F8] placeholder:text-[#555E6D] focus:outline-none focus:border-sky-400 transition-colors"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="cta-url" className="block text-xs font-medium text-[#9BA4B2]">
                End-card URL
              </label>
              <input
                id="cta-url"
                type="text"
                value={project.ctaUrl}
                onChange={(e) => onChange({ ctaUrl: e.target.value })}
                placeholder="yourproduct.com"
                className="w-full px-3 py-2 text-sm bg-[#0B0D10] border border-white/10 rounded-lg text-[#F3F5F8] placeholder:text-[#555E6D] focus:outline-none focus:border-sky-400 transition-colors font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="product-pitch" className="text-xs font-medium text-[#9BA4B2]">
                Short product pitch
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#677080]">
                {project.pitch.length} chars
              </span>
            </div>
            <textarea
              id="product-pitch"
              rows={3}
              value={project.pitch}
              onChange={(e) => onChange({ pitch: e.target.value })}
              placeholder="Paste a 2–3 sentence product pitch explaining what it does and who it is for..."
              className="w-full px-3 py-2.5 text-sm leading-relaxed bg-[#0B0D10] border border-white/10 rounded-lg text-[#F3F5F8] placeholder:text-[#555E6D] focus:outline-none focus:border-sky-400 transition-colors resize-y"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="product-script" className="text-xs font-medium text-[#9BA4B2]">
                Teaser script (one beat per line)
              </label>
              <span className="text-[11px] font-mono tabular-nums text-[#677080]">
                {project.script.split('\n').filter((l) => l.trim()).length} lines
              </span>
            </div>
            <textarea
              id="product-script"
              rows={5}
              value={project.script}
              onChange={(e) => onChange({ script: e.target.value })}
              placeholder="Line 1: Hook line&#10;Line 2: Core problem&#10;Line 3: Product reveal&#10;Line 4: Key benefit&#10;Line 5: Call to action"
              className="w-full px-3 py-2.5 text-sm leading-relaxed bg-[#0B0D10] border border-white/10 rounded-lg text-[#F3F5F8] placeholder:text-[#555E6D] focus:outline-none focus:border-sky-400 transition-colors resize-y"
            />
          </div>

          {/* Primary generation actions */}
          <div className="grid grid-cols-1 gap-2 pt-0.5">
            <button
              type="button"
              disabled={isDirecting || !project.pitch.trim()}
              onClick={onDirectWithAI}
              className="w-full py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 disabled:bg-sky-500/35 disabled:text-white/50 text-[#05131C] font-semibold text-sm flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Wand2 className={`w-4 h-4 ${isDirecting ? 'animate-spin' : ''}`} />
              <span>{isDirecting ? 'Directing storyboard…' : 'Direct Scenes with AI'}</span>
            </button>
            <button
              type="button"
              disabled={!project.pitch.trim() && !project.script.trim()}
              onClick={onBuildLocalDraft}
              className="w-full py-2 px-4 rounded-lg bg-[#181C24] hover:bg-[#202632] disabled:opacity-40 text-[#DCE1E8] border border-white/10 font-medium text-xs flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 text-[#8E97A6]" />
              <span>Split Script into Instant Draft</span>
            </button>
          </div>

          {directionError && (
            <p className="text-xs text-amber-300 bg-amber-500/10 border border-amber-400/25 rounded-lg px-3 py-2 leading-relaxed">
              {directionError}
            </p>
          )}
          {directionNote && !directionError && (
            <p className="text-xs text-sky-200 bg-sky-500/10 border border-sky-400/25 rounded-lg px-3 py-2 leading-relaxed">
              {directionNote}
            </p>
          )}
        </section>

        <div className="h-px bg-white/6" />

        {/* Visual Look */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-[#C5CCD6]">Visual Grade</h2>
          <div className="grid grid-cols-5 gap-1.5">
            {THEME_LIST.map((theme) => {
              const active = project.themeId === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  title={`${theme.name} — ${theme.description}`}
                  onClick={() => onChange({ themeId: theme.id as VisualThemeId })}
                  className={`p-1.5 rounded-lg border transition-all flex flex-col items-center gap-1.5 ${
                    active
                      ? 'border-sky-400 bg-[#1B222E]'
                      : 'border-white/8 bg-[#0B0D10] hover:border-white/20'
                  }`}
                >
                  <div
                    className="w-full h-6 rounded-sm flex overflow-hidden border border-white/10"
                    aria-hidden="true"
                  >
                    <span className="flex-1" style={{ backgroundColor: theme.swatch[0] }} />
                    <span className="flex-1" style={{ backgroundColor: theme.swatch[1] }} />
                    <span className="w-2.5" style={{ backgroundColor: theme.swatch[2] }} />
                  </div>
                  <span className="text-[10px] font-medium text-[#C5CCD6] truncate max-w-full">
                    {theme.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Pacing & Soundtrack */}
        <section className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label htmlFor="pacing-select" className="block text-xs font-medium text-[#9BA4B2]">
              Pacing
            </label>
            <select
              id="pacing-select"
              value={project.pacing}
              onChange={(e) => onChange({ pacing: e.target.value as PacingId })}
              className="w-full px-2.5 py-2 text-xs font-medium bg-[#0B0D10] border border-white/10 rounded-lg text-[#F3F5F8] focus:outline-none focus:border-sky-400"
            >
              {PACING_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label htmlFor="audio-select" className="block text-xs font-medium text-[#9BA4B2] flex items-center gap-1">
              {project.soundtrack === 'muted' ? (
                <VolumeX className="w-3 h-3" />
              ) : (
                <Volume2 className="w-3 h-3" />
              )}
              <span>Music bed</span>
            </label>
            <select
              id="audio-select"
              value={project.soundtrack}
              onChange={(e) => onChange({ soundtrack: e.target.value as SoundtrackId })}
              className="w-full px-2.5 py-2 text-xs font-medium bg-[#0B0D10] border border-white/10 rounded-lg text-[#F3F5F8] focus:outline-none focus:border-sky-400"
            >
              {SOUNDTRACK_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </section>

        {/* Overlays */}
        <section className="flex items-center justify-between gap-4 text-xs text-[#B5BDC9]">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={project.showCaptions}
              onChange={(e) => onChange({ showCaptions: e.target.checked })}
              className="w-4 h-4 rounded accent-sky-500"
            />
            <span>Burn-in captions</span>
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={project.showProgressBar}
              onChange={(e) => onChange({ showProgressBar: e.target.checked })}
              className="w-4 h-4 rounded accent-sky-500"
            />
            <span>Progress bar</span>
          </label>
        </section>

        <div className="h-px bg-white/6" />

        {/* Optional Brand Assets */}
        <section className="space-y-2.5">
          <h2 className="text-xs font-semibold text-[#C5CCD6]">Brand Media (Optional)</h2>
          <div className="grid grid-cols-2 gap-2">
            <div className="relative">
              <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B0D10] hover:bg-[#161B23] border border-white/10 text-xs font-medium text-[#C5CCD6] cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">{project.logoDataUrl ? 'Replace logo' : 'Upload logo'}</span>
                <input type="file" accept="image/*" onChange={handleFile('logoDataUrl')} className="hidden" />
              </label>
              {project.logoDataUrl && (
                <button
                  type="button"
                  title="Remove logo"
                  onClick={() => onChange({ logoDataUrl: null })}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#242B37] hover:bg-red-500 text-white flex items-center justify-center border border-white/15"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
            <div className="relative">
              <label className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-[#0B0D10] hover:bg-[#161B23] border border-white/10 text-xs font-medium text-[#C5CCD6] cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span className="truncate">{project.screenshotDataUrl ? 'Replace UI shot' : 'Product shot'}</span>
                <input type="file" accept="image/*" onChange={handleFile('screenshotDataUrl')} className="hidden" />
              </label>
              {project.screenshotDataUrl && (
                <button
                  type="button"
                  title="Remove product screenshot"
                  onClick={() => onChange({ screenshotDataUrl: null })}
                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#242B37] hover:bg-red-500 text-white flex items-center justify-center border border-white/15"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <p className="text-[11px] text-[#6F7887] leading-snug">
            Uploaded product shots automatically replace the animated mockup inside Showcase scenes.
          </p>
        </section>
      </div>
    </aside>
  );
};
