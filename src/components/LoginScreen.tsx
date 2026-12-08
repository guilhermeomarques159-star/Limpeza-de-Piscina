import { Loader2, LogIn } from 'lucide-react';

interface LoginScreenProps {
  onSignIn: () => Promise<void>;
  isLoading: boolean;
  error: string | null;
  notice?: string | null;
}

export function LoginScreen({ onSignIn, isLoading, error, notice }: LoginScreenProps) {
  return (
    <div className="min-h-[100dvh] w-full bg-[#e2eff4] dark:bg-[#09131a] flex items-center justify-center p-4 sm:p-6 overflow-y-auto transition-colors">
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
              Entre com sua conta Google para acessar clientes, roteiro, pedidos e orçamentos em PDF.
            </p>
          </div>
        </div>

        <div className="space-y-4">
          {notice && !error && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-[#e6f4f9] dark:bg-[#113548]/60 border border-[#0a7396]/30 dark:border-[#1f5c7a] text-xs sm:text-sm font-medium text-[#0a4f68] dark:text-[#bae6fd] text-center"
            >
              {notice}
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

          <button
            type="button"
            onClick={onSignIn}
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
                <span>Entrar com Google</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
