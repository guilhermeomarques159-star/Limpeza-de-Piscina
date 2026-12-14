import { useRef, useState, type FormEvent } from 'react';
import { Download, Loader2, LogIn, User } from 'lucide-react';
import { useElasticOverscroll } from '../hooks/useElasticOverscroll.ts';

interface LoginScreenProps {
  onSignIn: (optionalName?: string) => Promise<void>;
  onOpenInstallGuide?: () => void;
  isStandalone?: boolean;
  isIos?: boolean;
  isAndroid?: boolean;
  isLoading: boolean;
  error: string | null;
  notice?: string | null;
  hasLocalDataToMigrate?: boolean;
}

export function LoginScreen({
  onSignIn,
  onOpenInstallGuide,
  isStandalone,
  isIos,
  isAndroid,
  isLoading,
  error,
  notice,
  hasLocalDataToMigrate,
}: LoginScreenProps) {
  const installLabel = isIos
    ? 'Ver como instalar (iOS)'
    : isAndroid
      ? 'Ver como instalar (Android)'
      : 'Ver como instalar';
  const [nome, setNome] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);

  useElasticOverscroll(scrollRef, contentRef, { maxStretch: 96 });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    void onSignIn(nome.trim());
  };

  return (
    <div
      ref={scrollRef}
      className="h-full w-full bg-[#e2eff4] dark:bg-[#09131a] overflow-y-auto overflow-x-hidden overscroll-none transition-colors"
    >
      <div
        ref={contentRef}
        className="min-h-full w-full flex items-center justify-center p-4 sm:p-6"
      >
        <div className="w-full max-w-md bg-white dark:bg-[#0f1d26] rounded-[28px] border border-sky-200/80 dark:border-[#1e3a4c] shadow-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-md border border-sky-200/80 dark:border-[#1e3a4c] bg-white flex items-center justify-center shrink-0">
            <img
              src="/pwa-192x192.png"
              alt="G.M Piscinas Pro"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0f2530] dark:text-slate-100">
              G.M Piscinas <span className="text-[#0a7396] dark:text-[#38bdf8]">Pro</span>
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
              Entre ou crie sua conta com o Google para acessar clientes, roteiro, pedidos e orçamentos em PDF.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {notice && !error && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-[#e6f4f9] dark:bg-[#113548]/60 border border-[#0a7396]/30 dark:border-[#1f5c7a] text-xs sm:text-sm font-medium text-[#0a4f68] dark:text-[#bae6fd] text-center"
            >
              {notice}
            </div>
          )}

          {hasLocalDataToMigrate && !error && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-xs sm:text-sm font-medium text-emerald-800 dark:text-emerald-200 text-center"
            >
              Encontramos dados salvos localmente neste dispositivo. Eles serão vinculados à sua conta automaticamente após você entrar.
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs sm:text-sm font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="login-optional-name"
              className="block text-xs font-bold text-[#2c4c5b] dark:text-slate-300"
            >
              Nome <span className="font-normal text-slate-400 dark:text-slate-500">(opcional)</span>
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-optional-name"
                type="text"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                maxLength={120}
                autoComplete="name"
                disabled={isLoading}
                placeholder="Digite seu nome ou deixe em branco"
                className="w-full pl-10 pr-4 py-3 rounded-2xl border border-sky-200/90 dark:border-[#213d50] bg-[#f4f9fb] dark:bg-[#0d1c26] text-[#0f2530] dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-[#0a7396] dark:focus:border-[#38bdf8] focus:ring-2 focus:ring-[#0a7396]/20 dark:focus:ring-[#38bdf8]/20 text-base sm:text-sm outline-none transition disabled:opacity-60"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 px-5 rounded-2xl border bg-[#0a7396] hover:bg-[#085d7a] active:bg-[#06475e] border-[#075975] text-white shadow-[0_3px_10px_rgba(8,75,99,0.24)] dark:bg-[#113548] dark:hover:bg-[#16445c] dark:border-[#1f5c7a] dark:text-[#e0f2fe] disabled:opacity-60 font-bold text-sm sm:text-base active:scale-[0.99] transition flex items-center justify-center gap-2.5 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin shrink-0 text-white dark:text-[#38bdf8]" />
                <span>Entrando...</span>
              </>
            ) : (
              <>
                <LogIn className="w-5 h-5 shrink-0 text-white dark:text-[#38bdf8]" />
                <span>Entrar ou criar conta com Google</span>
              </>
            )}
          </button>

          {!isStandalone && onOpenInstallGuide && (
            <div className="pt-2 space-y-3">
              <div className="flex items-center gap-3" aria-hidden="true">
                <span className="flex-1 h-px bg-sky-200/80 dark:bg-[#1e3a4c]" />
                <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500 select-none">
                  Instalar no dispositivo
                </span>
                <span className="flex-1 h-px bg-sky-200/80 dark:bg-[#1e3a4c]" />
              </div>

              <button
                type="button"
                onClick={onOpenInstallGuide}
                className="w-full py-2.5 px-4 rounded-2xl border bg-[#f2f9fb] hover:bg-[#d7eef5] border-[#9ec8d8] text-[#084b63] dark:bg-transparent dark:hover:bg-[#113548]/60 dark:border-[#1f5c7a] dark:text-[#bae6fd] font-semibold text-xs sm:text-sm active:scale-[0.99] transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4 shrink-0 text-[#0a7396] dark:text-[#38bdf8]" />
                <span>{installLabel}</span>
              </button>
            </div>
          )}
        </form>
        </div>
      </div>
    </div>
  );
}
