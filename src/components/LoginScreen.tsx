import { useState, type FormEvent } from 'react';
import { Download, Loader2, LogIn, User } from 'lucide-react';

interface LoginScreenProps {
  onSignIn: (customName: string) => Promise<void>;
  isLoading: boolean;
  error: string | null;
  canInstall: boolean;
  isStandalone: boolean;
  onInstallClick: () => void;
}

export function LoginScreen({
  onSignIn,
  isLoading,
  error,
  canInstall,
  isStandalone,
  onInstallClick,
}: LoginScreenProps) {
  const [nome, setNome] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    await onSignIn(nome.trim());
  };

  return (
    <div className="min-h-[100dvh] w-full bg-[#e2eff4] dark:bg-[#09131a] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
      <div className="w-full max-w-md bg-white dark:bg-[#0f1d26] rounded-[28px] border border-sky-200/80 dark:border-slate-700/70 shadow-xl p-6 sm:p-8 space-y-6">
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-md border border-sky-200/80 dark:border-slate-700 bg-white flex items-center justify-center shrink-0">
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
              Entre com sua conta Google para acessar clientes, roteiro, pedidos e orçamentos em PDF.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-nome"
              className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300"
            >
              Seu nome (opcional)
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="login-nome"
                type="text"
                maxLength={120}
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Guilherme Marques"
                disabled={isLoading}
                className="w-full pl-10 pr-4 py-3 rounded-2xl bg-[#f4f8fa] dark:bg-[#132530] border border-slate-200 dark:border-slate-700 text-sm text-[#0f2530] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#0a7396] focus:border-[#0a7396] transition"
              />
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Se deixar em branco, usaremos o nome da sua conta Google.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800/70 text-xs sm:text-sm font-medium text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-3.5 px-5 rounded-2xl bg-[#0a7396] hover:bg-[#085d7a] disabled:opacity-60 text-white font-bold text-sm sm:text-base shadow-sm active:scale-[0.99] transition flex items-center justify-center gap-2.5 cursor-pointer"
          >
            {isLoading ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                <span>Entrando...</span>
              </>
            ) : (
              <>
                <LogIn className="w-5 h-5 shrink-0" />
                <span>Entrar com Google</span>
              </>
            )}
          </button>
        </form>

        {!isStandalone && (
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onInstallClick}
              className="w-full py-2.5 px-4 rounded-xl bg-[#d7eef5] hover:bg-[#c5e6f0] dark:bg-[#113548] dark:hover:bg-[#164259] text-[#084b63] dark:text-[#e0f2fe] font-semibold text-xs sm:text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{canInstall ? 'Instalar na tela inicial' : 'Como instalar no celular'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
