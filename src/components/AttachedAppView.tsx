import React, { useState } from 'react';
import { Monitor, Smartphone, ArrowUpRight, Sparkles } from 'lucide-react';
import { ATTACHED_APP_PATH } from '../data/presets';
import type { AspectRatio } from '../types';

interface AttachedAppViewProps {
  onLoadAttachedBrief: (ratio: AspectRatio) => void;
}

export const AttachedAppView: React.FC<AttachedAppViewProps> = ({ onLoadAttachedBrief }) => {
  const [frameMode, setFrameMode] = useState<'mobile' | 'desktop'>('mobile');

  return (
    <main className="max-w-[1360px] mx-auto px-6 py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/8 pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#F3F5F8]">
            G.M Piscinas Pro
          </h1>
          <p className="text-sm text-[#8E97A6] mt-1">
            Attached HTML product reference · piscinapro_gest_o_para_piscineiros_b1a8ddcf.html
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-[#11141A] border border-white/8 rounded-lg">
            <button
              type="button"
              onClick={() => setFrameMode('mobile')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                frameMode === 'mobile'
                  ? 'bg-[#1D2430] text-[#F3F5F8]'
                  : 'text-[#8E97A6] hover:text-[#F3F5F8]'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Mobile</span>
            </button>
            <button
              type="button"
              onClick={() => setFrameMode('desktop')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                frameMode === 'desktop'
                  ? 'bg-[#1D2430] text-[#F3F5F8]'
                  : 'text-[#8E97A6] hover:text-[#F3F5F8]'
              }`}
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Desktop</span>
            </button>
          </div>

          <a
            href={ATTACHED_APP_PATH}
            target="_blank"
            rel="noreferrer"
            className="px-3 py-2 rounded-lg bg-[#161A22] hover:bg-[#1F2530] border border-white/10 text-xs font-medium text-[#E2E8F0] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <span>Open raw file</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Extracted talking points */}
        <section className="lg:col-span-4 space-y-6 bg-[#11141A] border border-white/8 rounded-xl p-6">
          <div className="space-y-2">
            <h2 className="font-display text-lg font-semibold text-[#F3F5F8]">
              Extracted Launch Angles
            </h2>
            <p className="text-sm text-[#8E97A6] leading-relaxed">
              Interactive pool-maintenance business manager designed for independent technicians and service teams.
            </p>
          </div>

          <div className="divide-y divide-white/8 text-sm">
            <div className="py-3">
              <p className="font-semibold text-[#F3F5F8]">01. Monthly Revenue Forecast</p>
              <p className="text-xs text-[#8E97A6] mt-1 leading-relaxed">
                Tracks expected monthly recurring fees, collected totals, progress percentage, and overdue alerts.
              </p>
            </div>
            <div className="py-3">
              <p className="font-semibold text-[#F3F5F8]">02. One-Click WhatsApp Reminders</p>
              <p className="text-xs text-[#8E97A6] mt-1 leading-relaxed">
                Custom templates with automatic variables for client name, amount, due date, and dispatch logs.
              </p>
            </div>
            <div className="py-3">
              <p className="font-semibold text-[#F3F5F8]">03. Branded PDF Product Orders</p>
              <p className="text-xs text-[#8E97A6] mt-1 leading-relaxed">
                Catalog covering Pacotes, Garrafas, Baldes, and Outros Materiais exported directly to jsPDF with company logo.
              </p>
            </div>
            <div className="py-3">
              <p className="font-semibold text-[#F3F5F8]">04. Light, Dark & System Themes</p>
              <p className="text-xs text-[#8E97A6] mt-1 leading-relaxed">
                Zero-backend LocalStorage persistence ready for outdoor poolside use.
              </p>
            </div>
          </div>

          <div className="space-y-2 pt-2">
            <button
              type="button"
              onClick={() => onLoadAttachedBrief('9:16')}
              className="w-full py-2.5 px-4 rounded-lg bg-sky-500 hover:bg-sky-400 text-[#05131C] font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Sparkles className="w-4 h-4" />
              <span>Load 9:16 Social Reel Brief</span>
            </button>
            <button
              type="button"
              onClick={() => onLoadAttachedBrief('16:9')}
              className="w-full py-2.5 px-4 rounded-lg bg-[#181D26] hover:bg-[#222936] text-[#F3F5F8] border border-white/10 font-medium text-xs inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Monitor className="w-3.5 h-3.5 text-sky-400" />
              <span>Load 16:9 Web Hero Brief</span>
            </button>
          </div>
        </section>

        {/* Live embedded HTML product preview */}
        <section className="lg:col-span-8 flex justify-center bg-[#080A0D] border border-white/8 rounded-xl p-6 min-h-[680px]">
          <iframe
            title="G.M Piscinas Pro Live Preview"
            src={ATTACHED_APP_PATH}
            className={`bg-white rounded-2xl border border-white/15 shadow-2xl transition-all ${
              frameMode === 'mobile' ? 'w-[390px] h-[740px]' : 'w-full h-[680px]'
            }`}
          />
        </section>
      </div>
    </main>
  );
};
