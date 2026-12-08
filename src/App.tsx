import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Download, Loader2, RefreshCw, Share, X } from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { usePwaInstall } from './hooks/usePwaInstall.ts';

const APP_PATH = '/assets/aistudio/piscinapro_gest_o_para_piscineiros_b1a8ddcf.html';
const AUTH_VERSION_KEY = 'gm_auth_build_version';
const UPDATED_MODAL_FLAG = 'gm_updated_modal_pending';
const RELOAD_FOR_VERSION_KEY = 'gm_reload_for_version';
const DEVICE_ID_KEY = 'gm_device_id';
const CURRENT_BUILD_VERSION = __APP_BUILD_VERSION__;

function getOrCreateDeviceId(): string {
  try {
    const existing = localStorage.getItem(DEVICE_ID_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim().slice(0, 100);
    }
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(DEVICE_ID_KEY, generated);
    return generated;
  } catch {
    return '';
  }
}

function getSavedAuthVersion(): string | null {
  try {
    return localStorage.getItem(AUTH_VERSION_KEY);
  } catch {
    return null;
  }
}

function setSavedAuthVersion(version: string | null): void {
  try {
    if (version) {
      localStorage.setItem(AUTH_VERSION_KEY, version);
    } else {
      localStorage.removeItem(AUTH_VERSION_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

interface SyncedUser {
  id?: number;
  nome: string;
  email: string;
  ultimo_login: string;
  isAdmin: boolean;
}

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncedUser, setSyncedUser] = useState<SyncedUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showUpdateModal, setShowUpdateModal] = useState<boolean>(() => {
    try {
      if (sessionStorage.getItem(UPDATED_MODAL_FLAG) === '1') {
        sessionStorage.removeItem(UPDATED_MODAL_FLAG);
        return true;
      }
    } catch {
      // Ignore storage errors
    }
    return false;
  });

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastSyncedUidRef = useRef<string | null>(null);
  const isSigningInRef = useRef(false);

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
    const metaTheme = document.getElementById('shell-theme-color');
    if (metaTheme) {
      metaTheme.setAttribute('content', isDark ? '#0d1c26' : '#e2eff4');
    }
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
    isAndroid,
    canPrompt,
    showIosGuide,
    setShowIosGuide,
    triggerInstall,
  } = usePwaInstall();

  const openInstallGuide = useCallback(() => {
    setShowIosGuide(true);
  }, [setShowIosGuide]);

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

  const syncUserWithServer = useCallback(
    async (user: User, optionalName?: string): Promise<SyncedUser> => {
      const idToken = await user.getIdToken();
      const customNome = typeof optionalName === 'string' ? optionalName.trim().slice(0, 120) : '';
      const deviceId = getOrCreateDeviceId();

      const response = await fetch('/api/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ nome: customNome, deviceId }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.ok || !data?.usuario) {
        throw new Error(data?.error || 'Não foi possível registrar seu acesso. Tente novamente.');
      }

      return {
        id: data.usuario.id,
        nome: data.usuario.nome || customNome || (user.displayName || '').trim(),
        email: data.usuario.email || user.email || '',
        ultimo_login: data.usuario.ultimo_login || new Date().toISOString(),
        isAdmin: Boolean(data.isAdmin),
      };
    },
    []
  );

  const notifyServerLogout = useCallback(async (user: User | null) => {
    if (!user) return;
    try {
      const idToken = await user.getIdToken();
      const deviceId = getOrCreateDeviceId();
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ deviceId }),
        keepalive: true,
      });
    } catch {
      // Never block client sign-out if offline or server unreachable
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (isSigningInRef.current) {
        return;
      }

      if (!user) {
        setFirebaseUser(null);
        lastSyncedUidRef.current = null;
        setSyncedUser(null);
        setAuthChecking(false);
        return;
      }

      const savedVersion = getSavedAuthVersion();
      if (savedVersion !== CURRENT_BUILD_VERSION) {
        setSavedAuthVersion(CURRENT_BUILD_VERSION);
        setShowUpdateModal(true);
      }

      setFirebaseUser(user);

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

  // In published builds, detect newly deployed versions when returning to an open tab/PWA
  useEffect(() => {
    if (!CURRENT_BUILD_VERSION.startsWith('prod-')) return;

    let checking = false;
    const checkServerVersion = async () => {
      if (checking) return;
      checking = true;
      try {
        const resp = await fetch('/api/version', { cache: 'no-store' });
        if (!resp.ok) return;
        const data = (await resp.json().catch(() => ({}))) as { version?: string | null };
        const latest = typeof data?.version === 'string' ? data.version.trim() : '';
        if (!latest || latest === CURRENT_BUILD_VERSION) return;

        const alreadyReloadedFor = sessionStorage.getItem(RELOAD_FOR_VERSION_KEY);
        if (alreadyReloadedFor === latest) return;

        sessionStorage.setItem(RELOAD_FOR_VERSION_KEY, latest);
        sessionStorage.setItem(UPDATED_MODAL_FLAG, '1');
        setSavedAuthVersion(latest);
        window.location.reload();
      } catch {
        // Ignore offline/network errors
      } finally {
        checking = false;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkServerVersion();
      }
    };

    void checkServerVersion();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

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
          setSavedAuthVersion(null);
          await notifyServerLogout(auth.currentUser);
          await signOut(auth);
          setSyncedUser(null);
          lastSyncedUidRef.current = null;
          setAuthError(null);
          setShowUpdateModal(false);
        } catch (err) {
          console.error('Logout error:', err);
        }
        return;
      }

      if (payload.type === 'GM_PWA_INSTALL_REQUEST') {
        await triggerInstall();
        return;
      }

      if (payload.type === 'GM_PULL_REFRESH_REQUEST') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        try {
          if (CURRENT_BUILD_VERSION.startsWith('prod-')) {
            const resp = await fetch('/api/version', { cache: 'no-store' });
            if (resp.ok) {
              const vData = (await resp.json().catch(() => ({}))) as { version?: string | null };
              const latest = typeof vData?.version === 'string' ? vData.version.trim() : '';
              if (latest && latest !== CURRENT_BUILD_VERSION) {
                sessionStorage.setItem(RELOAD_FOR_VERSION_KEY, latest);
                sessionStorage.setItem(UPDATED_MODAL_FLAG, '1');
                setSavedAuthVersion(latest);
                window.location.reload();
                return;
              }
            }
          }
          if (firebaseUser) {
            const fresh = await syncUserWithServer(firebaseUser);
            setSyncedUser(fresh);
          }
        } catch {
          // Keep current state when offline
        } finally {
          replyTarget?.postMessage(
            { type: 'GM_PULL_REFRESH_RESPONSE', requestId, ok: true },
            window.location.origin
          );
        }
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

  const handleGoogleSignIn = async (optionalName?: string) => {
    setAuthError(null);
    setAuthBusy(true);
    isSigningInRef.current = true;
    const trimmedName = typeof optionalName === 'string' ? optionalName.trim().slice(0, 120) : '';
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      if (credential.user) {
        setSavedAuthVersion(CURRENT_BUILD_VERSION);
        setShowUpdateModal(false);
        try {
          const synced = await syncUserWithServer(credential.user, trimmedName);
          lastSyncedUidRef.current = credential.user.uid;
          setFirebaseUser(credential.user);
          setSyncedUser(synced);
        } catch (syncErr: unknown) {
          const message =
            syncErr instanceof Error ? syncErr.message : 'Não foi possível registrar seu acesso.';
          setFirebaseUser(credential.user);
          setSyncedUser({
            nome: trimmedName || (credential.user.displayName || '').trim(),
            email: (credential.user.email || '').trim().toLowerCase(),
            ultimo_login: new Date().toISOString(),
            isAdmin: false,
          });
          setAuthError(message);
        }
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
      isSigningInRef.current = false;
      setAuthBusy(false);
    }
  };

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
              {isIos
                ? 'Instalar no iOS'
                : isAndroid
                  ? 'Instalar no Android'
                  : 'Instalar Aplicativo'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isIos
                ? 'Adicione o G.M Piscinas Pro à tela inicial do iPhone ou iPad pelo Safari.'
                : 'Adicione o G.M Piscinas Pro à tela inicial para abrir em tela cheia.'}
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
            <li className="flex items-start gap-2.5">
              <span className="w-6 h-6 rounded-full bg-[#0a7396] text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                3
              </span>
              <span>
                Confirme tocando em <strong>Instalar</strong> para salvar o{' '}
                <strong>G.M Piscinas Pro</strong>.
              </span>
            </li>
          </ol>
        )}

        <div className="space-y-2 pt-1">
          {canPrompt && !isStandalone && (
            <button
              type="button"
              onClick={async () => {
                setShowIosGuide(false);
                await triggerInstall();
              }}
              className="w-full py-2.5 px-4 rounded-xl border bg-[#d7eef5] hover:bg-[#b2deec] border-[#7dc5dd] text-[#084b63] dark:bg-[#113548] dark:hover:bg-[#16445c] dark:border-[#1f5c7a] dark:text-[#e0f2fe] font-bold text-sm transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#084b63] dark:text-[#38bdf8]" />
              <span>Instalar agora</span>
            </button>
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
    </div>
  ) : null;

  const appUpdatedModal = showUpdateModal ? (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-updated-title"
      className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setShowUpdateModal(false)}
    >
      <div
        className="w-full max-w-sm bg-white dark:bg-[#0f1d26] rounded-3xl border border-sky-200/80 dark:border-[#1e3a4c] p-6 shadow-2xl space-y-5 text-center relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setShowUpdateModal(false)}
          aria-label="Fechar"
          className="absolute top-4 right-4 w-8 h-8 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#084b63] text-[#38bdf8] flex items-center justify-center shadow-md">
          <RefreshCw className="w-7 h-7 stroke-[2.3]" />
        </div>

        <div className="space-y-1.5">
          <h2
            id="app-updated-title"
            className="text-lg font-extrabold text-[#0f2530] dark:text-slate-100"
          >
            Nova atualização
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            O aplicativo <strong>G.M Piscinas Pro</strong> foi atualizado.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowUpdateModal(false)}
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
      <>
        <LoginScreen
          onSignIn={handleGoogleSignIn}
          onOpenInstallGuide={openInstallGuide}
          isStandalone={isStandalone}
          isIos={isIos}
          isAndroid={isAndroid}
          isLoading={authBusy}
          error={authError}
        />
        {installGuideModal}
      </>
    );
  }

  return (
    <div className="app-viewport-shell fixed inset-0 w-full h-full bg-[#e2eff4] dark:bg-[#0d1c26] overflow-hidden">
      <iframe
        ref={iframeRef}
        title="G.M Piscinas Pro"
        src={APP_PATH}
        className="block w-full h-full border-0 bg-[#e2eff4] dark:bg-[#0d1c26]"
        onLoad={() => postAuthStateToIframe(syncedUser)}
      />

      {installGuideModal}
      {appUpdatedModal}
    </div>
  );
}
