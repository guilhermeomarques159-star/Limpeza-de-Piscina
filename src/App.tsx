import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Download, Loader2, Monitor, Share, Smartphone, Tablet, X } from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { usePwaInstall } from './hooks/usePwaInstall.ts';

const APP_PATH = '/assets/aistudio/piscinapro_gest_o_para_piscineiros_b1a8ddcf.html';

type ViewMode = 'full' | 'tablet' | 'mobile';

interface SyncedUser {
  id?: number;
  nome: string;
  email: string;
  ultimo_login: string;
  isAdmin: boolean;
}

export default function App() {
  const [viewMode, setViewMode] = useState<ViewMode>('full');
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncedUser, setSyncedUser] = useState<SyncedUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastSyncedUidRef = useRef<string | null>(null);

  const applyShellTheme = useCallback((overrideMode?: string) => {
    let mode = overrideMode;
    if (!mode) {
      try {
        const raw = localStorage.getItem('piscinapro_db_v2');
        if (raw) {
          const parsed = JSON.parse(raw) as { theme?: string };
          mode = parsed?.theme;
        }
      } catch {
        // Ignore storage read errors
      }
    }
    const resolved = mode || 'system';
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    const isDark = resolved === 'dark' || (resolved === 'system' && prefersDark);
    document.documentElement.classList.toggle('dark', isDark);
  }, []);

  useEffect(() => {
    applyShellTheme();
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const handleMedia = () => applyShellTheme();
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'piscinapro_db_v2') applyShellTheme();
    };
    media?.addEventListener?.('change', handleMedia);
    window.addEventListener('storage', handleStorage);
    return () => {
      media?.removeEventListener?.('change', handleMedia);
      window.removeEventListener('storage', handleStorage);
    };
  }, [applyShellTheme]);

  const {
    isStandalone,
    isIos,
    canPrompt,
    showIosGuide,
    setShowIosGuide,
    triggerInstall,
  } = usePwaInstall();

  const postAuthStateToIframe = useCallback(
    (userPayload: SyncedUser | null) => {
      const target = iframeRef.current?.contentWindow;
      if (!target) return;
      target.postMessage(
        {
          type: 'GM_AUTH_STATE',
          user: userPayload,
          pwa: {
            isStandalone,
            isIos,
            canPrompt,
          },
        },
        window.location.origin
      );
    },
    [canPrompt, isIos, isStandalone]
  );

  const syncUserWithServer = useCallback(async (user: User): Promise<SyncedUser> => {
    const idToken = await user.getIdToken();
    const nomeToSend = (user.displayName || '').trim();

    const response = await fetch('/api/auth/sync', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ nome: nomeToSend }),
    });

    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data?.ok || !data?.usuario) {
      throw new Error(data?.error || 'Não foi possível registrar seu acesso. Tente novamente.');
    }

    return {
      id: data.usuario.id,
      nome: data.usuario.nome || nomeToSend || '',
      email: data.usuario.email || user.email || '',
      ultimo_login: data.usuario.ultimo_login || new Date().toISOString(),
      isAdmin: Boolean(data.isAdmin),
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        lastSyncedUidRef.current = null;
        setSyncedUser(null);
        setAuthChecking(false);
        return;
      }

      if (lastSyncedUidRef.current === user.uid && syncedUser) {
        setAuthChecking(false);
        return;
      }

      try {
        setAuthError(null);
        const synced = await syncUserWithServer(user);
        lastSyncedUidRef.current = user.uid;
        setSyncedUser(synced);
      } catch (err: unknown) {
        const message =
          err instanceof Error ? err.message : 'Não foi possível registrar seu acesso.';
        // Keep app usable even if sync momentarily failed, with non-admin fallback until verified
        setSyncedUser({
          nome: (user.displayName || '').trim(),
          email: (user.email || '').trim().toLowerCase(),
          ultimo_login: new Date().toISOString(),
          isAdmin: false,
        });
        setAuthError(message);
      } finally {
        setAuthChecking(false);
        setAuthBusy(false);
      }
    });

    return () => unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncUserWithServer]);

  useEffect(() => {
    postAuthStateToIframe(syncedUser);
  }, [syncedUser, postAuthStateToIframe]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'GM_IFRAME_READY') {
        postAuthStateToIframe(syncedUser);
        return;
      }

      if (payload.type === 'GM_THEME_CHANGE' && typeof payload.theme === 'string') {
        applyShellTheme(payload.theme);
        return;
      }

      if (payload.type === 'GM_AUTH_LOGOUT') {
        try {
          await signOut(auth);
          setSyncedUser(null);
          lastSyncedUidRef.current = null;
          setAuthError(null);
        } catch (err) {
          console.error('Logout error:', err);
        }
        return;
      }

      if (payload.type === 'GM_PWA_INSTALL_REQUEST') {
        await triggerInstall();
        return;
      }

      if (payload.type === 'GM_ADMIN_USERS_REQUEST') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        if (!replyTarget) return;

        if (!firebaseUser || !syncedUser?.isAdmin) {
          replyTarget.postMessage(
            {
              type: 'GM_ADMIN_USERS_RESPONSE',
              requestId,
              ok: false,
              error: 'Acesso restrito ao administrador.',
            },
            window.location.origin
          );
          return;
        }

        try {
          const idToken = await firebaseUser.getIdToken();
          const resp = await fetch('/api/admin/usuarios', {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${idToken}`,
            },
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data?.ok) {
            replyTarget.postMessage(
              {
                type: 'GM_ADMIN_USERS_RESPONSE',
                requestId,
                ok: false,
                error: data?.error || 'Erro ao buscar usuários.',
              },
              window.location.origin
            );
            return;
          }

          replyTarget.postMessage(
            {
              type: 'GM_ADMIN_USERS_RESPONSE',
              requestId,
              ok: true,
              usuarios: Array.isArray(data.usuarios) ? data.usuarios : [],
            },
            window.location.origin
          );
        } catch (err: unknown) {
          replyTarget.postMessage(
            {
              type: 'GM_ADMIN_USERS_RESPONSE',
              requestId,
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Falha de conexão ao carregar usuários.',
            },
            window.location.origin
          );
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [applyShellTheme, firebaseUser, postAuthStateToIframe, syncedUser, triggerInstall]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      if (credential.user) {
        const synced = await syncUserWithServer(credential.user);
        lastSyncedUidRef.current = credential.user.uid;
        setFirebaseUser(credential.user);
        setSyncedUser(synced);
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Login cancelado. Toque novamente para entrar.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('O navegador bloqueou a janela de login. Permita pop-ups e tente novamente.');
      } else {
        setAuthError(
          err instanceof Error ? err.message : 'Não foi possível concluir o login. Tente novamente.'
        );
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const iframeClass =
    viewMode === 'mobile'
      ? 'w-full h-full border-0 lg:w-[412px] lg:max-h-[892px] lg:h-full lg:rounded-[38px] lg:border lg:border-white/15 lg:shadow-2xl bg-[#e2eff4]'
      : viewMode === 'tablet'
        ? 'w-full h-full border-0 lg:w-[820px] lg:max-h-[1080px] lg:h-full lg:rounded-[28px] lg:border lg:border-white/15 lg:shadow-2xl bg-[#e2eff4]'
        : 'w-full h-full border-0 bg-[#e2eff4]';

  const installGuideModal = showIosGuide ? (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setShowIosGuide(false)}
    >
      <div
        className="w-full max-w-sm bg-white dark:bg-[#0f1d26] rounded-3xl border border-sky-200/80 dark:border-slate-700 p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-extrabold text-[#0f2530] dark:text-slate-100">
              Instalar Aplicativo
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Adicione o G.M Piscinas Pro à tela inicial para abrir em tela cheia.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowIosGuide(false)}
            aria-label="Fechar"
            className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {isIos ? (
          <ol className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#0a7396] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                Toque no botão <strong>Compartilhar</strong>{' '}
                <Share className="inline w-3.5 h-3.5 text-[#0a7396] dark:text-[#38bdf8] align-text-bottom" />{' '}
                na barra do Safari.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#0a7396] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                Role para baixo e toque em <strong>Adicionar à Tela de Início</strong>.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#0a7396] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                Confirme tocando em <strong>Adicionar</strong> no canto superior direito.
              </span>
            </li>
          </ol>
        ) : (
          <ol className="space-y-3 text-xs sm:text-sm text-slate-700 dark:text-slate-200">
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#0a7396] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                1
              </span>
              <span>
                Abra o menu do navegador (ícone <strong>⋮</strong> no canto superior).
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#0a7396] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                2
              </span>
              <span>
                Selecione <strong>Instalar aplicativo</strong> ou{' '}
                <strong>Adicionar à tela inicial</strong>.
              </span>
            </li>
          </ol>
        )}

        <button
          type="button"
          onClick={() => setShowIosGuide(false)}
          className="w-full py-2.5 px-4 rounded-xl border bg-[#0a7396] hover:bg-[#085d7a] border-[#075975] text-white dark:bg-[#113548] dark:hover:bg-[#16445c] dark:border-[#1f5c7a] dark:text-[#e0f2fe] font-bold text-sm transition cursor-pointer"
        >
          Entendi
        </button>
      </div>
    </div>
  ) : null;

  if (authChecking) {
    return (
      <div className="min-h-[100dvh] w-full bg-[#e2eff4] dark:bg-[#09131a] flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-8 h-8 animate-spin text-[#0a7396] dark:text-[#38bdf8]" />
        <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
          Carregando G.M Piscinas Pro...
        </p>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <LoginScreen
        onSignIn={handleGoogleSignIn}
        isLoading={authBusy}
        error={authError}
      />
    );
  }

  return (
    <div className="w-full h-[100dvh] bg-[#e2eff4] dark:bg-[#09131a] flex flex-col overflow-hidden">
      {/* On large desktop screens only, show a minimal presentation toggle (hidden on phones & tablets for 100% native full-screen) */}
      <header className="hidden lg:flex h-12 px-5 items-center justify-between bg-[#0e1922] text-slate-100 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <img
            src="/favicon-32x32.png"
            alt="G.M Piscinas Pro"
            className="w-6 h-6 rounded-md object-cover bg-white shrink-0"
          />
          <span className="font-semibold text-sm tracking-tight truncate">G.M Piscinas Pro</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isStandalone && (
            <button
              type="button"
              onClick={triggerInstall}
              className="px-3 py-1 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 border bg-[#0a7396] hover:bg-[#085d7a] border-[#075975] text-white dark:bg-[#113548] dark:hover:bg-[#16445c] dark:border-[#1f5c7a] dark:text-[#e0f2fe] transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-white dark:text-[#38bdf8]" />
              <span>Instalar</span>
            </button>
          )}

          <div className="flex items-center gap-1 p-1 rounded-lg bg-white/5 border border-white/10">
            <button
              type="button"
              onClick={() => setViewMode('full')}
              className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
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
              onClick={() => setViewMode('tablet')}
              className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'tablet'
                  ? 'bg-sky-500 text-[#05131c] font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Tablet className="w-3.5 h-3.5" />
              <span>Tablet</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('mobile')}
              className={`px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                viewMode === 'mobile'
                  ? 'bg-sky-500 text-[#05131c] font-semibold'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Celular</span>
            </button>
          </div>
        </div>
      </header>

      <main
        className={`flex-1 min-h-0 w-full flex items-center justify-center ${
          viewMode !== 'full' ? 'lg:bg-[#09131a] lg:p-5' : ''
        }`}
      >
        <iframe
          ref={iframeRef}
          title="G.M Piscinas Pro"
          src={APP_PATH}
          className={iframeClass}
          onLoad={() => postAuthStateToIframe(syncedUser)}
        />
      </main>

      {installGuideModal}
    </div>
  );
}
