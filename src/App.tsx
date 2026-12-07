import { useState } from 'react';
import { Monitor, Smartphone } from 'lucide-react';

const APP_PATH = '/assets/aistudio/piscinapro_gest_o_para_piscineiros_b1a8ddcf.html';

export default function App() {
  const [viewMode, setViewMode] = useState<'full' | 'mobile'>('full');

  return (
    <div className="w-full h-[100dvh] bg-[#e2eff4] dark:bg-[#09131a] flex flex-col overflow-hidden">
      {/* On desktop only, show a minimal presentation toggle (hidden on mobile for 100% native full-screen) */}
      <header className="hidden md:flex h-12 px-5 items-center justify-between bg-[#0e1922] text-slate-100 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5">
          <img
            src="/favicon-32x32.png?v=2"
            alt="G.M Piscinas Pro"
            className="w-6 h-6 rounded-md object-cover bg-white"
          />
          <span className="font-semibold text-sm tracking-tight">G.M Piscinas Pro</span>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-white/5 border border-white/10">
          <button
            type="button"
            onClick={() => setViewMode('full')}
            className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              viewMode === 'full'
                ? 'bg-sky-500 text-[#05131c] font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>Tela cheia</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('mobile')}
            className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
              viewMode === 'mobile'
                ? 'bg-sky-500 text-[#05131c] font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>Celular</span>
          </button>
        </div>
      </header>

      <main
        className={`flex-1 min-h-0 w-full flex items-center justify-center ${
          viewMode === 'mobile' ? 'md:bg-[#09131a] md:p-5' : ''
        }`}
      >
        <iframe
          title="G.M Piscinas Pro"
          src={APP_PATH}
          className={
            viewMode === 'mobile'
              ? 'w-full h-full border-0 md:w-[430px] md:max-h-[900px] md:h-full md:rounded-[38px] md:border md:border-white/15 md:shadow-2xl bg-[#e2eff4]'
              : 'w-full h-full border-0 bg-[#e2eff4]'
          }
        />
      </main>
    </div>
  );
}
