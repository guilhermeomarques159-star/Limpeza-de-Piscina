import { useCallback, useEffect, useRef, useState } from 'react';
import { deleteUser, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Download, RefreshCw, Share, X } from 'lucide-react';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import { LoginScreen } from './components/LoginScreen.tsx';
import { usePwaInstall } from './hooks/usePwaInstall.ts';
import {
  clearDriveAccessToken,
  clearPendingOfflineSyncSnapshot,
  connectGoogleDriveOAuth,
  deleteSyncedDeviceOnServer,
  detectSyncPlatform,
  enqueueOfflineSyncSnapshot,
  fetchSyncedDevicesFromServer,
  getActiveDriveTokenOrNull,
  getDefaultSyncProvider,
  getPendingOfflineSyncSnapshot,
  getSavedLocalDeviceName,
  getSavedLocalLastSyncAt,
  getSavedLocalSyncEnabled,
  hasDriveAccessToken,
  isNativeICloudBridgeAvailable,
  mergeCloudSnapshotsByTimestamp,
  mergeReminderSettingsByTimestamp,
  mergeRoutePlannerByTimestamp,
  normalizeSnapshot,
  optimizeLogoForCloudSync,
  pushSnapshotToNativeICloudIfPresent,
  readSnapshotFromGoogleDrive,
  saveLocalDeviceName,
  saveLocalLastSyncAt,
  saveLocalSyncEnabled,
  updateSyncedDeviceOnServer,
  writeSnapshotToGoogleDrive,
  type CloudSyncDeviceRecord,
  type CloudSyncSnapshotV1,
  type SyncPlatform,
  type SyncProviderType,
} from './lib/cloudSyncService.ts';
import { getPersistentDeviceIdSync, resolveDeviceIdentity } from './lib/deviceIdentity.ts';
import { hasPreLoginLocalData, seedPreLoginLocalDataForAccount } from './lib/localMigration.ts';

const APP_PATH = '/assets/aistudio/piscinapro_gest_o_para_piscineiros_b1a8ddcf.html';
const AUTH_VERSION_KEY = 'gm_auth_build_version';
const UPDATED_MODAL_FLAG = 'gm_updated_modal_pending';
const RELOAD_FOR_VERSION_KEY = 'gm_reload_for_version';
const RESET_EPOCH_KEY = 'gm_session_reset_epoch';
const CURRENT_RESET_EPOCH = '2026-12-09-reset-2';
const THEME_PREF_KEY = 'gm_theme_pref';
const CURRENT_BUILD_VERSION = __APP_BUILD_VERSION__;

class AccountDeletedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AccountDeletedError';
  }
}

function isFirebaseAccountInvalidError(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();
  return (
    code === 'auth/user-not-found' ||
    code === 'auth/user-token-expired' ||
    code === 'auth/user-disabled' ||
    code === 'auth/invalid-user-token'
  );
}

function isValidAuthenticatedUser(user: User | null | undefined): boolean {
  if (!user) return false;
  if (user.isAnonymous) return false;
  const email = typeof user.email === 'string' ? user.email.trim() : '';
  return email.length > 0;
}

function getOrCreateDeviceId(): string {
  return getPersistentDeviceIdSync();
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

function markOneTimeSessionResetDone(): void {
  try {
    localStorage.setItem(RESET_EPOCH_KEY, CURRENT_RESET_EPOCH);
  } catch {
    // Ignore storage write errors
  }
}

interface SyncedUser {
  id?: number;
  nome: string;
  email: string;
  foto_url?: string;
  ultimo_login: string;
  isAdmin: boolean;
}

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [syncedUser, setSyncedUser] = useState<SyncedUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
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

  const detectedPlatform: SyncPlatform = detectSyncPlatform();
  const defaultProvider: SyncProviderType = getDefaultSyncProvider(detectedPlatform);
  const currentDeviceId = getOrCreateDeviceId();

  const [deviceSyncState, setDeviceSyncState] = useState<{
    enabled: boolean;
    provider: SyncProviderType;
    platform: SyncPlatform;
    deviceId: string;
    deviceName: string;
    driveConnected: boolean;
    nativeIcloudAvailable: boolean;
    syncing: boolean;
    lastSyncAt: string | null;
    offlinePending: boolean;
    isOnline: boolean;
    error: string | null;
    devices: CloudSyncDeviceRecord[];
  }>(() => ({
    enabled: true,
    provider: defaultProvider,
    platform: detectedPlatform,
    deviceId: currentDeviceId,
    deviceName: getSavedLocalDeviceName(detectedPlatform),
    driveConnected: false,
    nativeIcloudAvailable: isNativeICloudBridgeAvailable(),
    syncing: false,
    lastSyncAt: getSavedLocalLastSyncAt(),
    offlinePending: Boolean(getPendingOfflineSyncSnapshot()),
    isOnline: typeof navigator === 'undefined' ? true : navigator.onLine,
    error: null,
    devices: [],
  }));

  const deviceSyncStateRef = useRef(deviceSyncState);
  deviceSyncStateRef.current = deviceSyncState;
  const latestLocalSnapshotRef = useRef<CloudSyncSnapshotV1 | null>(null);
  const pendingAppDataSaveRef = useRef<Promise<void> | null>(null);
  const syncMutexRef = useRef<Promise<unknown>>(Promise.resolve());

  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastSyncedUidRef = useRef<string | null>(null);
  const isSigningInRef = useRef(false);
  const hasTrackedLinkOpenRef = useRef(false);

  useEffect(() => {
    if (hasTrackedLinkOpenRef.current) return;
    hasTrackedLinkOpenRef.current = true;
    let cancelled = false;
    void (async () => {
      try {
        const identity = await resolveDeviceIdentity();
        if (cancelled) return;
        await fetch('/api/access/register', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          },
          body: JSON.stringify({
            deviceId: identity.deviceId,
            deviceFingerprint: identity.deviceFingerprint,
            platform: detectSyncPlatform(),
          }),
          keepalive: true,
        });
      } catch {
        // Ignore transient offline errors on initial link open tracking
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyShellTheme = useCallback((overrideMode?: string) => {
    let mode = overrideMode;
    if (mode) {
      try {
        localStorage.setItem(THEME_PREF_KEY, mode);
      } catch {
        // Ignore storage write errors
      }
    } else {
      try {
        mode = localStorage.getItem(THEME_PREF_KEY) || undefined;
        if (!mode) {
          const raw = localStorage.getItem('piscinapro_db_v2');
          if (raw) {
            const parsed = JSON.parse(raw) as { theme?: string };
            mode = parsed?.theme;
          }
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
      if (e.key === THEME_PREF_KEY || e.key === 'piscinapro_db_v2') applyShellTheme();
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

  const postSyncStateToIframe = useCallback((nextSyncState?: typeof deviceSyncStateRef.current) => {
    const target = iframeRef.current?.contentWindow;
    if (!target) return;
    target.postMessage(
      {
        type: 'GM_SYNC_STATE_PUSH',
        syncState: nextSyncState || deviceSyncStateRef.current,
      },
      window.location.origin
    );
  }, []);

  const updateDeviceSyncState = useCallback(
    (
      updater:
        | Partial<typeof deviceSyncStateRef.current>
        | ((prev: typeof deviceSyncStateRef.current) => typeof deviceSyncStateRef.current)
    ) => {
      setDeviceSyncState((prev) => {
        const next =
          typeof updater === 'function' ? updater(prev) : { ...prev, ...updater };
        deviceSyncStateRef.current = next;
        postSyncStateToIframe(next);
        return next;
      });
    },
    [postSyncStateToIframe]
  );

  const syncUserWithServer = useCallback(
    async (user: User, optionalName?: string): Promise<SyncedUser> => {
      const [idToken, identity] = await Promise.all([
        user.getIdToken(),
        resolveDeviceIdentity(),
      ]);
      const customNome = typeof optionalName === 'string' ? optionalName.trim().slice(0, 120) : '';
      const platform = detectSyncPlatform();
      const provider = getDefaultSyncProvider(platform);
      const deviceName = getSavedLocalDeviceName(platform);

      const response = await fetch('/api/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          nome: customNome,
          fotoUrl: (user.photoURL || '').trim().slice(0, 512),
          deviceId: identity.deviceId,
          deviceFingerprint: identity.deviceFingerprint,
          deviceName,
          platform,
          provider,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (response.status === 401 || data?.code === 'ACCOUNT_DELETED') {
        throw new AccountDeletedError(
          data?.error || 'Sua conta foi excluída. Faça login novamente com seu e-mail.'
        );
      }
      if (!response.ok || !data?.ok || !data?.usuario) {
        throw new Error(data?.error || 'Não foi possível registrar seu acesso. Tente novamente.');
      }

      return {
        id: data.usuario.id,
        nome: data.usuario.nome || customNome || (user.displayName || '').trim(),
        email: data.usuario.email || user.email || '',
        foto_url: data.usuario.foto_url || (user.photoURL || '').trim(),
        ultimo_login: data.usuario.ultimo_login || new Date().toISOString(),
        isAdmin: Boolean(data.isAdmin),
      };
    },
    []
  );

  const forceSignOutFromDeletedAccount = useCallback(async (noticeMessage?: string) => {
    clearDriveAccessToken();
    clearPendingOfflineSyncSnapshot();
    setSavedAuthVersion(null);
    lastSyncedUidRef.current = null;
    try {
      localStorage.removeItem('piscinapro_db_v2');
      localStorage.removeItem('gm_local_working_state_v1');
    } catch {
      // Ignore storage removal errors
    }
    const currentUser = auth.currentUser;
    if (currentUser) {
      try {
        await deleteUser(currentUser);
      } catch {
        // Ignore requires-recent-login or already-deleted errors
      }
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore Firebase client signOut failures when user is already deleted
    }
    setFirebaseUser(null);
    setSyncedUser(null);
    setAuthError(null);
    setShowUpdateModal(false);
    setAuthNotice(
      noticeMessage || 'Sua conta foi excluída. Entre novamente com seu e-mail para continuar.'
    );
    setAuthChecking(false);
    setAuthBusy(false);
  }, []);

  const notifyServerLogout = useCallback(async (user: User | null) => {
    if (!user) return;
    try {
      const [idToken, identity] = await Promise.all([
        user.getIdToken(),
        resolveDeviceIdentity(),
      ]);
      await fetch('/api/auth/logout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          deviceId: identity.deviceId,
          deviceFingerprint: identity.deviceFingerprint,
        }),
        keepalive: true,
      });
    } catch {
      // Never block client sign-out if offline or server unreachable
    }
  }, []);

  const fetchCloudSnapshot = useCallback(
    async (user: User) => {
      const idToken = await user.getIdToken();
      const headers = { Authorization: `Bearer ${idToken}` };
      const [clientesResp, dataResp] = await Promise.all([
        fetch('/api/clientes', { method: 'GET', cache: 'no-store', headers }),
        fetch('/api/user/data', { method: 'GET', cache: 'no-store', headers }),
      ]);

      if (clientesResp.status === 401 || dataResp.status === 401) {
        const cErr = await clientesResp.clone().json().catch(() => ({}));
        const dErr = await dataResp.clone().json().catch(() => ({}));
        throw new AccountDeletedError(
          cErr?.error ||
            dErr?.error ||
            'Sua conta foi excluída. Faça login novamente com seu e-mail.'
        );
      }

      const clientesData = await clientesResp.json().catch(() => ({}));
      const appDataJson = await dataResp.json().catch(() => ({}));
      if (!clientesResp.ok || !clientesData?.ok) {
        throw new Error(clientesData?.error || 'Não foi possível carregar os clientes.');
      }

      return {
        clientes: Array.isArray(clientesData.clientes) ? clientesData.clientes : [],
        appData:
          appDataJson?.ok && appDataJson.data && typeof appDataJson.data === 'object'
            ? appDataJson.data
            : null,
      };
    },
    []
  );

  const buildSnapshotFromServerAndLocal = useCallback(
    async (
      user: User,
      overrideLocal?: CloudSyncSnapshotV1 | null
    ): Promise<{
      snapshot: CloudSyncSnapshotV1;
      serverAppData: Record<string, unknown>;
    }> => {
      const devId = getOrCreateDeviceId();
      const cloud = await fetchCloudSnapshot(user);
      const serverApp = (cloud.appData || {}) as Record<string, unknown>;
      const serverSnapshot = normalizeSnapshot(
        {
          updatedAt:
            typeof serverApp.syncUpdatedAt === 'string'
              ? serverApp.syncUpdatedAt
              : new Date(0).toISOString(),
          lastSyncedByDeviceId: devId,
          company: serverApp.company || {},
          clients: cloud.clientes || [],
          deletedClientKeys: serverApp.deletedClientKeys || {},
          routePlanner: serverApp.routePlanner || {},
          ...(serverApp.reminderSettings && typeof serverApp.reminderSettings === 'object'
            ? { reminderSettings: serverApp.reminderSettings }
            : {}),
          ...(Array.isArray(serverApp.reminderLogs) ||
          typeof serverApp.reminderLogsUpdatedAt === 'string' ||
          Array.isArray(serverApp.stockItems) ||
          typeof serverApp.stockItemsUpdatedAt === 'string' ||
          Array.isArray(serverApp.stockClientCharges) ||
          typeof serverApp.stockClientChargesUpdatedAt === 'string'
            ? {
                appExtras: {
                  reminderLogs: Array.isArray(serverApp.reminderLogs) ? serverApp.reminderLogs : [],
                  ...(typeof serverApp.reminderLogsUpdatedAt === 'string'
                    ? { reminderLogsUpdatedAt: serverApp.reminderLogsUpdatedAt }
                    : {}),
                  ...(Array.isArray(serverApp.stockItems) ? { stockItems: serverApp.stockItems } : {}),
                  ...(typeof serverApp.stockItemsUpdatedAt === 'string'
                    ? { stockItemsUpdatedAt: serverApp.stockItemsUpdatedAt }
                    : {}),
                  ...(Array.isArray(serverApp.stockClientCharges)
                    ? { stockClientCharges: serverApp.stockClientCharges }
                    : {}),
                  ...(typeof serverApp.stockClientChargesUpdatedAt === 'string'
                    ? { stockClientChargesUpdatedAt: serverApp.stockClientChargesUpdatedAt }
                    : {}),
                  ...(typeof serverApp.syncUpdatedAt === 'string'
                    ? { updatedAt: serverApp.syncUpdatedAt }
                    : {}),
                },
              }
            : {}),
          devices: deviceSyncStateRef.current.devices || [],
        },
        devId
      );

      if (overrideLocal) {
        const merged = mergeCloudSnapshotsByTimestamp(overrideLocal, serverSnapshot, devId);
        return { snapshot: merged, serverAppData: serverApp };
      }

      return { snapshot: serverSnapshot, serverAppData: serverApp };
    },
    [fetchCloudSnapshot]
  );

  const persistMergedSnapshotToCloudSql = useCallback(
    async (
      user: User,
      merged: CloudSyncSnapshotV1,
      baseAppData: Record<string, unknown>,
      clientsChanged: boolean
    ) => {
      const idToken = await user.getIdToken();
      const devId = getOrCreateDeviceId();
      const optimizedLogo = await optimizeLogoForCloudSync(merged.company.logo);
      const nextCompany = {
        ...merged.company,
        logo: optimizedLogo,
      };
      merged.company = nextCompany;

      if (clientsChanged) {
        await fetch('/api/clientes/bulk', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            mode: 'replace',
            clientes: merged.clients,
            deviceId: devId,
          }),
        });
      }

      const mergedReminderSettings =
        merged.reminderSettings || baseAppData.reminderSettings
          ? mergeReminderSettingsByTimestamp(baseAppData.reminderSettings, merged.reminderSettings)
          : undefined;

      const extras =
        merged.appExtras && typeof merged.appExtras === 'object' ? merged.appExtras : {};

      const nextAppData: Record<string, unknown> = {
        ...baseAppData,
        ...(Array.isArray(extras.reminderLogs) ? { reminderLogs: extras.reminderLogs } : {}),
        ...(typeof extras.reminderLogsUpdatedAt === 'string' && extras.reminderLogsUpdatedAt
          ? { reminderLogsUpdatedAt: extras.reminderLogsUpdatedAt }
          : {}),
        ...(Array.isArray(extras.stockItems) ? { stockItems: extras.stockItems } : {}),
        ...(typeof extras.stockItemsUpdatedAt === 'string' && extras.stockItemsUpdatedAt
          ? { stockItemsUpdatedAt: extras.stockItemsUpdatedAt }
          : {}),
        ...(Array.isArray(extras.stockClientCharges)
          ? { stockClientCharges: extras.stockClientCharges }
          : {}),
        ...(typeof extras.stockClientChargesUpdatedAt === 'string' && extras.stockClientChargesUpdatedAt
          ? { stockClientChargesUpdatedAt: extras.stockClientChargesUpdatedAt }
          : {}),
        company: nextCompany,
        routePlanner: merged.routePlanner,
        ...(mergedReminderSettings ? { reminderSettings: mergedReminderSettings } : {}),
        deletedClientKeys: merged.deletedClientKeys,
        syncUpdatedAt: merged.updatedAt || new Date().toISOString(),
      };
      delete nextAppData.clients;
      delete nextAppData.onboardingCompleted;
      delete nextAppData.theme;
      delete nextAppData.hideMonthlyForecast;
      delete nextAppData.currentOrder;
      delete nextAppData.currentBudget;
      delete nextAppData.orderHistory;
      delete nextAppData.lastBackupAt;

      await fetch('/api/user/data', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ data: nextAppData, deviceId: devId }),
      });

      return nextAppData;
    },
    []
  );

  const performFullDeviceSync = useCallback(
    async (options: {
      localSnapshot?: CloudSyncSnapshotV1 | null;
      hasPendingChanges?: boolean;
      source?: 'manual' | 'open' | 'navigation' | 'toggle' | 'refresh';
    } = {}) => {
      const runSync = async (): Promise<{
        ok: boolean;
        offline?: boolean;
        error?: string;
        snapshot?: CloudSyncSnapshotV1;
        devices?: CloudSyncDeviceRecord[];
      }> => {
        if (!firebaseUser) return { ok: false, error: 'Usuário não autenticado.' };
        const devId = getOrCreateDeviceId();
        const currentState = deviceSyncStateRef.current;
        const hasLocalChanges = Boolean(options.hasPendingChanges && options.localSnapshot);

        if (typeof navigator !== 'undefined' && !navigator.onLine) {
          if (hasLocalChanges && options.localSnapshot) {
            enqueueOfflineSyncSnapshot(options.localSnapshot);
            updateDeviceSyncState({
              offlinePending: true,
              isOnline: false,
              error: 'Sem conexão. Alterações salvas localmente para sincronizar ao reconectar.',
            });
          }
          return {
            ok: false,
            offline: true,
            error: 'Sem internet no momento. Os dados serão enviados assim que a conexão voltar.',
          };
        }

        updateDeviceSyncState({ syncing: true, error: null, isOnline: true });

        try {
          const pendingOffline = getPendingOfflineSyncSnapshot();
          const hasAnyPendingUpload = hasLocalChanges || Boolean(pendingOffline);
          const seedLocal = hasLocalChanges && options.localSnapshot
            ? pendingOffline
              ? mergeCloudSnapshotsByTimestamp(options.localSnapshot, pendingOffline.snapshot, devId)
              : options.localSnapshot
            : pendingOffline?.snapshot || null;

          const { snapshot: sqlSnapshot, serverAppData } = await buildSnapshotFromServerAndLocal(
            firebaseUser,
            seedLocal
          );

          let devices = await fetchSyncedDevicesFromServer(firebaseUser, devId).catch(
            () => currentState.devices
          );

          let mergedSnapshot = normalizeSnapshot(
            {
              ...sqlSnapshot,
              devices,
            },
            devId
          );

          const driveToken = await getActiveDriveTokenOrNull(firebaseUser.email);
          const usingDrive = currentState.provider === 'google_drive';
          let driveBroughtChanges = false;

          if (usingDrive && driveToken) {
            const remoteDrive = await readSnapshotFromGoogleDrive(driveToken);
            if (remoteDrive) {
              const beforeDriveTs = new Date(mergedSnapshot.updatedAt || 0).getTime();
              const driveTs = new Date(remoteDrive.updatedAt || 0).getTime();
              mergedSnapshot = mergeCloudSnapshotsByTimestamp(mergedSnapshot, remoteDrive, devId);
              const optimizedLogo = await optimizeLogoForCloudSync(mergedSnapshot.company.logo);
              mergedSnapshot.company = { ...mergedSnapshot.company, logo: optimizedLogo };
              driveBroughtChanges =
                driveTs > beforeDriveTs ||
                JSON.stringify(mergedSnapshot.clients) !== JSON.stringify(sqlSnapshot.clients);
            }
          }

          const clientsCountDiffer =
            mergedSnapshot.clients.length !== sqlSnapshot.clients.length ||
            JSON.stringify(mergedSnapshot.clients) !== JSON.stringify(sqlSnapshot.clients);

          const shouldPersistSql = hasAnyPendingUpload || driveBroughtChanges;
          const nextAppData = shouldPersistSql
            ? await persistMergedSnapshotToCloudSql(
                firebaseUser,
                mergedSnapshot,
                serverAppData,
                clientsCountDiffer || hasAnyPendingUpload
              )
            : serverAppData;

          const nowIso = new Date().toISOString();
          devices = await updateSyncedDeviceOnServer(firebaseUser, {
            targetDeviceId: devId,
            currentDeviceId: devId,
            deviceName: currentState.deviceName,
            platform: currentState.platform,
            provider: currentState.provider,
            syncEnabled: currentState.enabled,
            markSyncedNow: true,
          });

          mergedSnapshot = {
            ...mergedSnapshot,
            updatedAt: nowIso,
            lastSyncedByDeviceId: devId,
            devices,
          };

          if (usingDrive && driveToken) {
            await writeSnapshotToGoogleDrive(driveToken, mergedSnapshot);
          }

          if (currentState.provider === 'icloud') {
            await pushSnapshotToNativeICloudIfPresent(mergedSnapshot);
          }

          clearPendingOfflineSyncSnapshot();
          saveLocalLastSyncAt(nowIso);
          latestLocalSnapshotRef.current = mergedSnapshot;

          updateDeviceSyncState({
            syncing: false,
            lastSyncAt: nowIso,
            offlinePending: false,
            isOnline: true,
            error: null,
            devices,
            driveConnected: Boolean(driveToken),
          });

          iframeRef.current?.contentWindow?.postMessage(
            {
              type: 'GM_CLOUD_CLIENTS_PUSH',
              clientes: mergedSnapshot.clients,
              appData: nextAppData,
              source: options.source || 'sync',
            },
            window.location.origin
          );

          return { ok: true, snapshot: mergedSnapshot, devices };
        } catch (err: unknown) {
          const rawMsg = err instanceof Error ? err.message : 'Erro ao sincronizar dispositivos.';
          const isDriveExpired = rawMsg === 'DRIVE_AUTH_EXPIRED';
          if (isDriveExpired) {
            clearDriveAccessToken();
          }
          const message = isDriveExpired
            ? 'Permissão do Google Drive expirada. Os dados continuam sincronizando pela nuvem da conta.'
            : rawMsg;

          if (hasLocalChanges && options.localSnapshot && !isDriveExpired) {
            enqueueOfflineSyncSnapshot(options.localSnapshot);
          }

          updateDeviceSyncState({
            syncing: false,
            driveConnected: isDriveExpired ? false : hasDriveAccessToken(firebaseUser.email),
            offlinePending: Boolean(getPendingOfflineSyncSnapshot()),
            error: message,
          });

          return { ok: false, error: message };
        }
      };

      const queued = syncMutexRef.current.then(runSync, runSync);
      syncMutexRef.current = queued.catch(() => undefined);
      return queued;
    },
    [
      buildSnapshotFromServerAndLocal,
      firebaseUser,
      persistMergedSnapshotToCloudSql,
      updateDeviceSyncState,
    ]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (isSigningInRef.current) {
        return;
      }

      if (!user) {
        markOneTimeSessionResetDone();
        clearDriveAccessToken();
        setFirebaseUser(null);
        lastSyncedUidRef.current = null;
        setSyncedUser(null);
        updateDeviceSyncState({ driveConnected: false, devices: [] });
        setAuthChecking(false);
        return;
      }

      if (!isValidAuthenticatedUser(user)) {
        const wasAnonymous = Boolean(user.isAnonymous);
        clearDriveAccessToken();
        setSavedAuthVersion(null);
        try {
          await signOut(auth);
        } catch {
          // Ignore signOut errors for anonymous/accountless sessions
        }
        setFirebaseUser(null);
        lastSyncedUidRef.current = null;
        setSyncedUser(null);
        updateDeviceSyncState({ driveConnected: false, devices: [] });
        if (wasAnonymous) {
          setAuthNotice('Entre ou crie uma conta para liberar o acesso e manter seus dados salvos.');
        }
        setAuthChecking(false);
        return;
      }

      markOneTimeSessionResetDone();

      try {
        await user.reload();
      } catch (reloadErr: unknown) {
        if (isFirebaseAccountInvalidError(reloadErr)) {
          await forceSignOutFromDeletedAccount();
          return;
        }
      }

      if (!isValidAuthenticatedUser(user)) {
        try {
          await signOut(auth);
        } catch {
          // Ignore signOut errors after reload
        }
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

      if (lastSyncedUidRef.current === user.uid && syncedUser) {
        const migrated = seedPreLoginLocalDataForAccount(user.email || '', currentDeviceId);
        if (migrated) {
          updateDeviceSyncState({ offlinePending: Boolean(getPendingOfflineSyncSnapshot()) });
        }
        setFirebaseUser(user);
        setAuthChecking(false);
        return;
      }

      try {
        setAuthError(null);
        const synced = await syncUserWithServer(user);
        const migrated = seedPreLoginLocalDataForAccount(
          synced.email || user.email || '',
          currentDeviceId
        );
        if (migrated) {
          updateDeviceSyncState({ offlinePending: Boolean(getPendingOfflineSyncSnapshot()) });
        }
        lastSyncedUidRef.current = user.uid;
        setFirebaseUser(user);
        setSyncedUser(synced);
      } catch (err: unknown) {
        if (err instanceof AccountDeletedError) {
          await forceSignOutFromDeletedAccount(err.message);
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Não foi possível registrar seu acesso.';
        const fallbackEmail = (user.email || '').trim().toLowerCase();
        const migrated = seedPreLoginLocalDataForAccount(fallbackEmail, currentDeviceId);
        if (migrated) {
          updateDeviceSyncState({ offlinePending: Boolean(getPendingOfflineSyncSnapshot()) });
        }
        setFirebaseUser(user);
        // Keep app usable even if sync momentarily failed, with non-admin fallback until verified
        setSyncedUser({
          nome: (user.displayName || '').trim(),
          email: fallbackEmail,
          foto_url: (user.photoURL || '').trim(),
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
  }, [forceSignOutFromDeletedAccount, syncUserWithServer]);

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
    if (!firebaseUser) return;
    let cancelled = false;
    const devId = getOrCreateDeviceId();

    const loadDevicesAndSync = async () => {
      let hasPendingLocalReload = false;
      try {
        const emailKey = (firebaseUser.email || '').trim().toLowerCase();
        const rawPending = localStorage.getItem('gm_local_working_state_v1');
        if (rawPending && emailKey) {
          const parsed = JSON.parse(rawPending) as Record<string, { pendingSync?: boolean }>;
          hasPendingLocalReload = Boolean(parsed?.[emailKey]?.pendingSync);
        }
      } catch {
        // Ignore storage read errors
      }

      const willRunOpenSync =
        !hasPendingLocalReload && (typeof navigator === 'undefined' || navigator.onLine);
      if (willRunOpenSync) {
        updateDeviceSyncState({ syncing: true, error: null });
      }

      try {
        const devices = await fetchSyncedDevicesFromServer(firebaseUser, devId);
        if (cancelled) {
          if (willRunOpenSync) updateDeviceSyncState({ syncing: false });
          return;
        }
        const me = devices.find((d) => d.deviceId === devId || d.isCurrentDevice);
        const nextName = me?.deviceName || getSavedLocalDeviceName(detectedPlatform);
        const nextLastSync = me?.lastSyncAt || getSavedLocalLastSyncAt();
        saveLocalSyncEnabled(true);
        saveLocalDeviceName(nextName);
        if (nextLastSync) saveLocalLastSyncAt(nextLastSync);

        updateDeviceSyncState({
          enabled: true,
          deviceName: nextName,
          lastSyncAt: nextLastSync,
          devices,
          driveConnected: hasDriveAccessToken(firebaseUser.email),
        });

        if (!hasPendingLocalReload) {
          void performFullDeviceSync({ source: 'open', hasPendingChanges: false });
        }
      } catch {
        if (willRunOpenSync) {
          updateDeviceSyncState({ syncing: false });
        }
      }
    };

    void loadDevicesAndSync();

    const handleOnline = () => {
      updateDeviceSyncState({ isOnline: true, error: null });
    };

    const handleOffline = () => {
      updateDeviceSyncState({ isOnline: false });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      cancelled = true;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [detectedPlatform, firebaseUser, performFullDeviceSync, updateDeviceSyncState]);

  useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      const payload = event.data;
      if (!payload || typeof payload !== 'object') return;

      if (payload.type === 'GM_IFRAME_READY') {
        postAuthStateToIframe(syncedUser);
        postSyncStateToIframe();
        return;
      }

      if (payload.type === 'GM_THEME_CHANGE' && typeof payload.theme === 'string') {
        applyShellTheme(payload.theme);
        return;
      }

      if (payload.type === 'GM_ADMIN_WATCH') {
        // Ignored: Admin page syncs only via Sincronizar Agora or page entry/refresh.
        return;
      }

      if (payload.type === 'GM_AUTH_LOGOUT') {
        try {
          clearDriveAccessToken();
          clearPendingOfflineSyncSnapshot();
          setSavedAuthVersion(null);
          try {
            localStorage.removeItem('piscinapro_db_v2');
            localStorage.removeItem('gm_local_working_state_v1');
          } catch {
            // Ignore storage removal errors
          }
          await notifyServerLogout(auth.currentUser || firebaseUser);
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

      if (payload.type === 'GM_SYNC_GET_STATUS') {
        postSyncStateToIframe();
        if (firebaseUser) {
          fetchSyncedDevicesFromServer(firebaseUser, getOrCreateDeviceId())
            .then((devices) => updateDeviceSyncState({ devices }))
            .catch(() => {});
        }
        return;
      }

      if (payload.type === 'GM_SYNC_TOGGLE') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        const nextEnabled = Boolean(payload.enabled);
        const localSnap = payload.snapshot
          ? normalizeSnapshot(payload.snapshot, getOrCreateDeviceId())
          : null;

        if (!firebaseUser) {
          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: false, error: 'Sessão não autenticada.' },
            window.location.origin
          );
          return;
        }

        try {
          const cur = deviceSyncStateRef.current;
          if (nextEnabled && cur.provider === 'google_drive' && !hasDriveAccessToken(firebaseUser.email)) {
            await connectGoogleDriveOAuth(firebaseUser.email);
          }

          saveLocalSyncEnabled(nextEnabled);
          const devices = await updateSyncedDeviceOnServer(firebaseUser, {
            targetDeviceId: getOrCreateDeviceId(),
            currentDeviceId: getOrCreateDeviceId(),
            deviceName: cur.deviceName,
            platform: cur.platform,
            provider: cur.provider,
            syncEnabled: nextEnabled,
          });

          updateDeviceSyncState({
            enabled: nextEnabled,
            driveConnected: hasDriveAccessToken(firebaseUser.email),
            devices,
            error: null,
          });

          if (nextEnabled) {
            const syncRes = await performFullDeviceSync({
              localSnapshot: localSnap,
              source: 'toggle',
            });
            replyTarget?.postMessage(
              {
                type: 'GM_SYNC_ACTION_RESPONSE',
                requestId,
                ok: syncRes.ok,
                error: syncRes.ok ? undefined : syncRes.error,
                syncState: deviceSyncStateRef.current,
              },
              window.location.origin
            );
            return;
          }

          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: true, syncState: deviceSyncStateRef.current },
            window.location.origin
          );
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : 'Não foi possível alterar a sincronização.';
          updateDeviceSyncState({ error: message });
          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: false, error: message },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_SYNC_CONNECT_DRIVE') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        const localSnap = payload.snapshot
          ? normalizeSnapshot(payload.snapshot, getOrCreateDeviceId())
          : null;

        if (!firebaseUser) {
          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: false, error: 'Sessão não autenticada.' },
            window.location.origin
          );
          return;
        }

        try {
          await connectGoogleDriveOAuth(firebaseUser.email);
          saveLocalSyncEnabled(true);
          const cur = deviceSyncStateRef.current;
          const devices = await updateSyncedDeviceOnServer(firebaseUser, {
            targetDeviceId: getOrCreateDeviceId(),
            currentDeviceId: getOrCreateDeviceId(),
            deviceName: cur.deviceName,
            platform: cur.platform,
            provider: 'google_drive',
            syncEnabled: true,
          });
          updateDeviceSyncState({
            enabled: true,
            provider: 'google_drive',
            driveConnected: true,
            devices,
            error: null,
          });
          const syncRes = await performFullDeviceSync({
            localSnapshot: localSnap,
            source: 'toggle',
          });
          replyTarget?.postMessage(
            {
              type: 'GM_SYNC_ACTION_RESPONSE',
              requestId,
              ok: syncRes.ok,
              error: syncRes.ok ? undefined : syncRes.error,
              syncState: deviceSyncStateRef.current,
            },
            window.location.origin
          );
        } catch (err: unknown) {
          const message =
            err instanceof Error ? err.message : 'Falha ao conectar Google Drive.';
          updateDeviceSyncState({
            driveConnected: false,
            error: message,
          });
          replyTarget?.postMessage(
            {
              type: 'GM_SYNC_ACTION_RESPONSE',
              requestId,
              ok: false,
              error: message,
              syncState: deviceSyncStateRef.current,
            },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_SYNC_RENAME_DEVICE') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        const targetDeviceId = String(payload.targetDeviceId || getOrCreateDeviceId()).trim();
        const newName = String(payload.deviceName || '').trim().slice(0, 80);

        if (!firebaseUser || !newName) {
          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: false, error: 'Informe um nome válido para o dispositivo.' },
            window.location.origin
          );
          return;
        }

        try {
          const isMe = targetDeviceId === getOrCreateDeviceId();
          if (isMe) saveLocalDeviceName(newName);

          const devices = await updateSyncedDeviceOnServer(firebaseUser, {
            targetDeviceId,
            currentDeviceId: getOrCreateDeviceId(),
            deviceName: newName,
            ...(isMe ? { platform: deviceSyncStateRef.current.platform } : {}),
          });

          updateDeviceSyncState((prev) => ({
            ...prev,
            deviceName: isMe ? newName : prev.deviceName,
            devices,
            error: null,
          }));

          const driveToken = await getActiveDriveTokenOrNull(firebaseUser.email);
          if (driveToken && deviceSyncStateRef.current.enabled) {
            const remote = await readSnapshotFromGoogleDrive(driveToken).catch(() => null);
            if (remote) {
              remote.devices = devices;
              remote.updatedAt = new Date().toISOString();
              await writeSnapshotToGoogleDrive(driveToken, remote).catch(() => {});
            }
          }

          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: true, syncState: deviceSyncStateRef.current },
            window.location.origin
          );
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Erro ao renomear dispositivo.';
          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: false, error: message },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_SYNC_REMOVE_DEVICE') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        const targetDeviceId = String(payload.targetDeviceId || '').trim();

        if (!firebaseUser || !targetDeviceId) {
          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: false, error: 'Dispositivo inválido.' },
            window.location.origin
          );
          return;
        }

        try {
          const devices = await deleteSyncedDeviceOnServer(
            firebaseUser,
            targetDeviceId,
            getOrCreateDeviceId()
          );

          updateDeviceSyncState((prev) => ({
            ...prev,
            enabled: true,
            devices,
            error: null,
          }));

          const driveToken = await getActiveDriveTokenOrNull(firebaseUser.email);
          if (driveToken) {
            const remote = await readSnapshotFromGoogleDrive(driveToken).catch(() => null);
            if (remote) {
              remote.devices = devices;
              remote.updatedAt = new Date().toISOString();
              await writeSnapshotToGoogleDrive(driveToken, remote).catch(() => {});
            }
          }

          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: true, syncState: deviceSyncStateRef.current },
            window.location.origin
          );
        } catch (err: unknown) {
          const message = err instanceof Error ? err.message : 'Erro ao remover dispositivo.';
          replyTarget?.postMessage(
            { type: 'GM_SYNC_ACTION_RESPONSE', requestId, ok: false, error: message },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_SYNC_NOW') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        const localSnap = payload.snapshot
          ? normalizeSnapshot(payload.snapshot, getOrCreateDeviceId())
          : null;
        const hasPendingChanges =
          typeof payload.hasPendingChanges === 'boolean'
            ? payload.hasPendingChanges
            : Boolean(localSnap);
        const source =
          payload.source === 'open' || payload.source === 'refresh' || payload.source === 'navigation'
            ? payload.source
            : 'manual';

        const result = await performFullDeviceSync({
          localSnapshot: hasPendingChanges ? localSnap : null,
          hasPendingChanges,
          source,
        });
        replyTarget?.postMessage(
          {
            type: 'GM_SYNC_ACTION_RESPONSE',
            requestId,
            ok: result.ok,
            error: result.ok ? undefined : result.error,
            syncState: deviceSyncStateRef.current,
          },
          window.location.origin
        );
        return;
      }

      if (payload.type === 'GM_SYNC_PAGE_ENTER') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        const localSnap = payload.snapshot
          ? normalizeSnapshot(payload.snapshot, getOrCreateDeviceId())
          : null;
        const hasPendingChanges = Boolean(payload.hasPendingChanges && localSnap);

        const result = await performFullDeviceSync({
          localSnapshot: hasPendingChanges ? localSnap : null,
          hasPendingChanges,
          source: 'navigation',
        });
        replyTarget?.postMessage(
          {
            type: 'GM_SYNC_ACTION_RESPONSE',
            requestId,
            ok: result.ok,
            error: result.ok ? undefined : result.error,
            syncState: deviceSyncStateRef.current,
          },
          window.location.origin
        );
        return;
      }

      if (payload.type === 'GM_SYNC_PUSH_SNAPSHOT') {
        // Automatic background push disabled: sync runs only on page entry, Sincronizar Agora, or page refresh.
        return;
      }

      if (payload.type === 'GM_PWA_INSTALL_REQUEST') {
        await triggerInstall();
        return;
      }

      if (payload.type === 'GM_PULL_REFRESH_REQUEST') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        let refreshOk = true;
        try {
          if (pendingAppDataSaveRef.current) {
            try {
              await pendingAppDataSaveRef.current;
            } catch {
              // Ignore prior save errors before fetching cloud snapshot
            }
          }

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

          const hasPendingChanges = Boolean(payload.hasPendingChanges && payload.snapshot);
          const localSnapshot =
            hasPendingChanges && payload.snapshot && typeof payload.snapshot === 'object'
              ? normalizeSnapshot(payload.snapshot, getOrCreateDeviceId())
              : null;

          if (firebaseUser) {
            const fresh = await syncUserWithServer(firebaseUser);
            setSyncedUser(fresh);

            const syncRes = await performFullDeviceSync({
              localSnapshot,
              hasPendingChanges,
              source: 'refresh',
            });
            refreshOk = Boolean(syncRes.ok);
          }
        } catch (refreshErr: unknown) {
          refreshOk = false;
          if (refreshErr instanceof AccountDeletedError) {
            await forceSignOutFromDeletedAccount(refreshErr.message);
            return;
          }
          // Keep current state when offline
        } finally {
          replyTarget?.postMessage(
            { type: 'GM_PULL_REFRESH_RESPONSE', requestId, ok: refreshOk },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_CLOUD_LOAD_REQUEST') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        if (!replyTarget) return;

        if (!firebaseUser) {
          replyTarget.postMessage(
            { type: 'GM_CLOUD_LOAD_RESPONSE', requestId, ok: false, error: 'Usuário não autenticado.' },
            window.location.origin
          );
          return;
        }

        try {
          const snapshot = await fetchCloudSnapshot(firebaseUser);
          replyTarget.postMessage(
            {
              type: 'GM_CLOUD_LOAD_RESPONSE',
              requestId,
              ok: true,
              clientes: snapshot.clientes,
              appData: snapshot.appData,
            },
            window.location.origin
          );
        } catch (err: unknown) {
          if (err instanceof AccountDeletedError) {
            await forceSignOutFromDeletedAccount(err.message);
            return;
          }
          replyTarget.postMessage(
            {
              type: 'GM_CLOUD_LOAD_RESPONSE',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Erro ao sincronizar clientes.',
            },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_CLOUD_CLIENT_SAVE') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        if (!firebaseUser) {
          replyTarget?.postMessage(
            { type: 'GM_CLOUD_CLIENT_SAVE_RESPONSE', requestId, ok: false, error: 'Usuário não autenticado.' },
            window.location.origin
          );
          return;
        }

        try {
          const idToken = await firebaseUser.getIdToken();
          const deviceId = getOrCreateDeviceId();
          const clientObj = payload.cliente as Record<string, unknown>;
          const isCreate = Boolean(payload.isCreate);
          const clientKey = String(clientObj?.id || '').trim();
          const endpoint = isCreate
            ? '/api/clientes'
            : `/api/clientes/${encodeURIComponent(clientKey)}`;
          const resp = await fetch(endpoint, {
            method: isCreate ? 'POST' : 'PUT',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({ cliente: clientObj, deviceId }),
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.status === 401 || data?.code === 'ACCOUNT_DELETED') {
            await forceSignOutFromDeletedAccount(data?.error);
            return;
          }
          if (!resp.ok || !data?.ok) {
            replyTarget?.postMessage(
              {
                type: 'GM_CLOUD_CLIENT_SAVE_RESPONSE',
                requestId,
                ok: false,
                error: data?.error || 'Não foi possível salvar o cliente na nuvem.',
              },
              window.location.origin
            );
            return;
          }
          replyTarget?.postMessage(
            {
              type: 'GM_CLOUD_CLIENT_SAVE_RESPONSE',
              requestId,
              ok: true,
              cliente: data.cliente,
            },
            window.location.origin
          );
        } catch (err: unknown) {
          replyTarget?.postMessage(
            {
              type: 'GM_CLOUD_CLIENT_SAVE_RESPONSE',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Falha de conexão ao salvar cliente.',
            },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_CLOUD_CLIENT_DELETE') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        const clientKey = String(payload.clientId || '').trim();
        if (!firebaseUser || !clientKey) {
          replyTarget?.postMessage(
            { type: 'GM_CLOUD_CLIENT_DELETE_RESPONSE', requestId, ok: false, error: 'Sessão ou cliente inválido.' },
            window.location.origin
          );
          return;
        }

        try {
          const idToken = await firebaseUser.getIdToken();
          const deviceId = getOrCreateDeviceId();
          const resp = await fetch(
            `/api/clientes/${encodeURIComponent(clientKey)}?deviceId=${encodeURIComponent(deviceId)}`,
            {
              method: 'DELETE',
              headers: {
                Authorization: `Bearer ${idToken}`,
              },
            }
          );
          const data = await resp.json().catch(() => ({}));
          if (resp.status === 401 || data?.code === 'ACCOUNT_DELETED') {
            await forceSignOutFromDeletedAccount(data?.error);
            return;
          }
          replyTarget?.postMessage(
            {
              type: 'GM_CLOUD_CLIENT_DELETE_RESPONSE',
              requestId,
              ok: Boolean(resp.ok && data?.ok),
              error: data?.error,
            },
            window.location.origin
          );
        } catch (err: unknown) {
          replyTarget?.postMessage(
            {
              type: 'GM_CLOUD_CLIENT_DELETE_RESPONSE',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Falha ao excluir cliente na nuvem.',
            },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_CLOUD_CLIENTS_BULK') {
        const requestId = String(payload.requestId || '');
        const replyTarget = iframeRef.current?.contentWindow;
        if (!firebaseUser) {
          replyTarget?.postMessage(
            { type: 'GM_CLOUD_CLIENTS_BULK_RESPONSE', requestId, ok: false, error: 'Usuário não autenticado.' },
            window.location.origin
          );
          return;
        }

        try {
          const idToken = await firebaseUser.getIdToken();
          const deviceId = getOrCreateDeviceId();
          const resp = await fetch('/api/clientes/bulk', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify({
              mode: payload.mode === 'replace' ? 'replace' : 'merge',
              clientes: Array.isArray(payload.clientes) ? payload.clientes : [],
              deviceId,
            }),
          });
          const data = await resp.json().catch(() => ({}));
          if (resp.status === 401 || data?.code === 'ACCOUNT_DELETED') {
            await forceSignOutFromDeletedAccount(data?.error);
            return;
          }
          replyTarget?.postMessage(
            {
              type: 'GM_CLOUD_CLIENTS_BULK_RESPONSE',
              requestId,
              ok: Boolean(resp.ok && data?.ok),
              clientes: Array.isArray(data?.clientes) ? data.clientes : [],
              error: data?.error,
            },
            window.location.origin
          );
        } catch (err: unknown) {
          replyTarget?.postMessage(
            {
              type: 'GM_CLOUD_CLIENTS_BULK_RESPONSE',
              requestId,
              ok: false,
              error: err instanceof Error ? err.message : 'Falha ao sincronizar clientes em lote.',
            },
            window.location.origin
          );
        }
        return;
      }

      if (payload.type === 'GM_CLOUD_APPDATA_SAVE') {
        if (!firebaseUser || !payload.data || typeof payload.data !== 'object') return;
        const previousSave = pendingAppDataSaveRef.current;
        const currentSave = (async () => {
          if (previousSave) {
            try {
              await previousSave;
            } catch {
              // Ignore prior save errors
            }
          }
          try {
            const idToken = await firebaseUser.getIdToken();
            const deviceId = getOrCreateDeviceId();
            const resp = await fetch('/api/user/data', {
              method: 'PUT',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${idToken}`,
              },
              body: JSON.stringify({ data: payload.data, deviceId }),
              keepalive: true,
            });
            if (resp.status === 401) {
              await forceSignOutFromDeletedAccount();
            }
          } catch {
            // Ignore transient offline save errors
          }
        })();
        pendingAppDataSaveRef.current = currentSave;
        try {
          await currentSave;
        } finally {
          if (pendingAppDataSaveRef.current === currentSave) {
            pendingAppDataSaveRef.current = null;
          }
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
            cache: 'no-store',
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
              uniqueDevicesCount:
                typeof data.uniqueDevicesCount === 'number' ? data.uniqueDevicesCount : undefined,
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
        return;
      }

      if (payload.type === 'GM_ADMIN_DELETE_USER_REQUEST') {
        const requestId = String(payload.requestId || '');
        const userId = Number(payload.userId);
        const replyTarget = iframeRef.current?.contentWindow;
        if (!replyTarget) return;

        if (!firebaseUser || !syncedUser?.isAdmin) {
          replyTarget.postMessage(
            {
              type: 'GM_ADMIN_DELETE_USER_RESPONSE',
              requestId,
              ok: false,
              error: 'Acesso restrito ao administrador.',
            },
            window.location.origin
          );
          return;
        }

        if (!Number.isInteger(userId) || userId <= 0) {
          replyTarget.postMessage(
            {
              type: 'GM_ADMIN_DELETE_USER_RESPONSE',
              requestId,
              ok: false,
              error: 'Usuário inválido para exclusão.',
            },
            window.location.origin
          );
          return;
        }

        try {
          const idToken = await firebaseUser.getIdToken();
          const resp = await fetch(`/api/admin/usuarios/${userId}`, {
            method: 'DELETE',
            headers: {
              Authorization: `Bearer ${idToken}`,
            },
          });
          const data = await resp.json().catch(() => ({}));
          if (!resp.ok || !data?.ok) {
            replyTarget.postMessage(
              {
                type: 'GM_ADMIN_DELETE_USER_RESPONSE',
                requestId,
                ok: false,
                error: data?.error || 'Não foi possível excluir a conta do usuário.',
              },
              window.location.origin
            );
            return;
          }

          replyTarget.postMessage(
            {
              type: 'GM_ADMIN_DELETE_USER_RESPONSE',
              requestId,
              ok: true,
              deletedId: userId,
              ...(Array.isArray(data?.usuarios) ? { usuarios: data.usuarios } : {}),
              ...(typeof data?.uniqueDevicesCount === 'number'
                ? { uniqueDevicesCount: data.uniqueDevicesCount }
                : {}),
            },
            window.location.origin
          );
        } catch (err: unknown) {
          replyTarget.postMessage(
            {
              type: 'GM_ADMIN_DELETE_USER_RESPONSE',
              requestId,
              ok: false,
              error:
                err instanceof Error
                  ? err.message
                  : 'Falha de conexão ao excluir a conta do usuário.',
            },
            window.location.origin
          );
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [applyShellTheme, fetchCloudSnapshot, firebaseUser, forceSignOutFromDeletedAccount, notifyServerLogout, performFullDeviceSync, postAuthStateToIframe, postSyncStateToIframe, syncedUser, syncUserWithServer, triggerInstall, updateDeviceSyncState]);

  // Session validity stream & resume check (account-deletion security only; no automatic background data sync)
  useEffect(() => {
    if (!firebaseUser) return;

    let cancelled = false;
    let streamController: AbortController | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectSessionStream = async () => {
      if (cancelled) return;
      streamController?.abort();
      const controller = new AbortController();
      streamController = controller;

      try {
        const idToken = await firebaseUser.getIdToken();
        const resp = await fetch('/api/auth/session-stream', {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${idToken}`,
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        });

        if (resp.status === 401) {
          if (!cancelled) {
            await forceSignOutFromDeletedAccount();
          }
          return;
        }

        if (!resp.ok || !resp.body) {
          throw new Error(`Session stream status ${resp.status}`);
        }

        const reader = resp.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split('\n\n');
          buffer = frames.pop() ?? '';
          for (const frame of frames) {
            if (frame.includes('event: account-deleted')) {
              if (!cancelled) {
                await forceSignOutFromDeletedAccount();
              }
              return;
            }
          }
        }
      } catch (err: unknown) {
        if (!cancelled && isFirebaseAccountInvalidError(err)) {
          await forceSignOutFromDeletedAccount();
          return;
        }
      }

      if (!cancelled) {
        reconnectTimer = setTimeout(() => {
          void connectSessionStream();
        }, 5000);
      }
    };

    const verifyAccountOnResume = async () => {
      if (cancelled || document.visibilityState !== 'visible') return;
      try {
        await firebaseUser.reload();
        if (cancelled) return;
        const idToken = await firebaseUser.getIdToken();
        const resp = await fetch('/api/auth/session-check', {
          method: 'GET',
          cache: 'no-store',
          headers: {
            Authorization: `Bearer ${idToken}`,
          },
        });
        if (resp.status === 401 && !cancelled) {
          await forceSignOutFromDeletedAccount();
          return;
        }
      } catch (err: unknown) {
        if (!cancelled && isFirebaseAccountInvalidError(err)) {
          await forceSignOutFromDeletedAccount();
        }
      }
    };

    void connectSessionStream();
    document.addEventListener('visibilitychange', verifyAccountOnResume);

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      document.removeEventListener('visibilitychange', verifyAccountOnResume);
      streamController?.abort();
    };
  }, [firebaseUser, forceSignOutFromDeletedAccount]);

  const handleGoogleSignIn = async (optionalName?: string) => {
    setAuthError(null);
    setAuthNotice(null);
    setAuthBusy(true);
    isSigningInRef.current = true;
    const trimmedName = typeof optionalName === 'string' ? optionalName.trim().slice(0, 120) : '';
    try {
      const credential = await signInWithPopup(auth, googleAuthProvider);
      if (credential.user) {
        if (!isValidAuthenticatedUser(credential.user)) {
          try {
            await signOut(auth);
          } catch {
            // Ignore signOut error
          }
          setAuthError('Sua conta precisa ter um e-mail válido para continuar.');
          return;
        }
        markOneTimeSessionResetDone();
        setSavedAuthVersion(CURRENT_BUILD_VERSION);
        setShowUpdateModal(false);
        try {
          const synced = await syncUserWithServer(credential.user, trimmedName);
          const migrated = seedPreLoginLocalDataForAccount(
            synced.email || credential.user.email || '',
            currentDeviceId
          );
          if (migrated) {
            updateDeviceSyncState({ offlinePending: Boolean(getPendingOfflineSyncSnapshot()) });
          }
          lastSyncedUidRef.current = credential.user.uid;
          setFirebaseUser(credential.user);
          setSyncedUser(synced);
        } catch (syncErr: unknown) {
          if (syncErr instanceof AccountDeletedError) {
            await forceSignOutFromDeletedAccount(syncErr.message);
            return;
          }
          const message =
            syncErr instanceof Error ? syncErr.message : 'Não foi possível registrar seu acesso.';
          const fallbackEmail = (credential.user.email || '').trim().toLowerCase();
          const migrated = seedPreLoginLocalDataForAccount(fallbackEmail, currentDeviceId);
          if (migrated) {
            updateDeviceSyncState({ offlinePending: Boolean(getPendingOfflineSyncSnapshot()) });
          }
          setFirebaseUser(credential.user);
          setSyncedUser({
            nome: trimmedName || (credential.user.displayName || '').trim(),
            email: fallbackEmail,
            foto_url: (credential.user.photoURL || '').trim(),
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
      <div
        className="min-h-[100dvh] w-full bg-[#e2eff4] dark:bg-[#09131a] flex items-center justify-center p-6 select-none"
        aria-label="Piscinas Pro"
      >
        <div className="flex items-center gap-3 sm:gap-3.5 animate-pulse">
          <img
            src="/piscinas-pro-logo.webp"
            alt="Piscinas Pro"
            draggable={false}
            className="w-12 h-[54px] sm:w-14 sm:h-[62px] object-contain shrink-0 pointer-events-none select-none bg-transparent"
          />
          <div className="flex items-center gap-1.5 sm:gap-2 leading-none pointer-events-none select-none">
            <span className="font-display font-extrabold text-[28px] sm:text-[34px] leading-none tracking-tight text-black dark:text-white">
              Piscinas
            </span>
            <span className="font-display font-extrabold text-[28px] sm:text-[34px] leading-none tracking-tight text-[#1685ab]">
              Pro
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (!firebaseUser || !isValidAuthenticatedUser(firebaseUser)) {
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
          notice={authNotice}
          hasLocalDataToMigrate={hasPreLoginLocalData()}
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
        allow="geolocation"
        className="block w-full h-full border-0 bg-[#e2eff4] dark:bg-[#0d1c26]"
        onLoad={() => {
          postAuthStateToIframe(syncedUser);
          postSyncStateToIframe();
        }}
      />

      {installGuideModal}
      {appUpdatedModal}
    </div>
  );
}
