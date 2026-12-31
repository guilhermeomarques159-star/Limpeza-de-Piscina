import { GoogleAuthProvider, signInWithPopup, type User } from 'firebase/auth';
import { auth } from './firebase.ts';

export type SyncPlatform = 'iOS' | 'Android' | 'Web';
export type SyncProviderType = 'icloud' | 'google_drive';

export interface CloudSyncDeviceRecord {
  id?: number;
  deviceId: string;
  deviceName: string;
  platform: SyncPlatform;
  provider: SyncProviderType | 'cloud';
  lastSyncAt: string | null;
  syncEnabled: boolean;
  ativo?: boolean;
  ultimoAcesso?: string;
  isCurrentDevice?: boolean;
}

export interface CloudSyncCompanyData {
  name: string;
  phone: string;
  cnpj: string;
  pixKey: string;
  logo: string | null;
  updatedAt: string;
}

export interface CloudSyncClientRecord {
  id: string;
  dbId?: number;
  name: string;
  firstName?: string;
  lastName?: string;
  whatsapp: string;
  email: string;
  monthlyValue: number;
  dueDate: string;
  initialDueDate: string;
  registeredAt: string;
  whatsappReminders: boolean;
  notes: string;
  observations: string;
  payments: Array<Record<string, unknown>>;
  paymentCooldownClearedAt?: number;
  createdAt?: string;
  updatedAt: string;
}

export interface CloudSyncRoutePlannerData {
  statuses: Record<string, 'done' | 'pending'>;
  customNeighborhoods: Record<string, string>;
  selectedClientIds: string[] | null;
  hideCompleted: boolean;
  lastResetAt: string | null;
  updatedAt: string;
}

export interface CloudSyncReminderSettingsData {
  days3Before: boolean;
  days1Before: boolean;
  onDueDate: boolean;
  afterDueDate: boolean;
  sendTime: string;
  autoSendPermission: boolean;
  autoDispatchedKeys: string[];
  template: string;
  isCustomTemplate: boolean;
  templateUpdatedAt: string;
  apiEnabled: boolean;
  apiToken: string;
  apiPhoneId: string;
  updatedAt?: string;
}

/**
 * Canonical JSON snapshot schema saved to Google Drive (appDataFolder / gmpiscinaspro-sync.json)
 * and iCloud (CloudKit / iCloud Drive / Cloud Mirror).
 * Strictly scopes sync to Clientes, Roteiro, Dados da Empresa, Lembretes WhatsApp, and Admin/Devices.
 */
export interface CloudSyncAppExtras {
  reminderLogs?: Array<Record<string, unknown>>;
  reminderLogsUpdatedAt?: string;
  stockItems?: Array<Record<string, unknown>>;
  stockItemsUpdatedAt?: string;
  stockClientCharges?: Array<Record<string, unknown>>;
  stockClientChargesUpdatedAt?: string;
  updatedAt?: string;
}

export interface CloudSyncSnapshotV1 {
  schemaVersion: 1;
  app: 'G.M Piscinas Pro';
  updatedAt: string;
  lastSyncedByDeviceId: string;
  company: CloudSyncCompanyData;
  clients: CloudSyncClientRecord[];
  deletedClientKeys: Record<string, string>;
  routePlanner: CloudSyncRoutePlannerData;
  reminderSettings?: CloudSyncReminderSettingsData;
  appExtras?: CloudSyncAppExtras;
  devices: CloudSyncDeviceRecord[];
}

export interface OfflinePendingSyncPayload {
  queuedAt: string;
  snapshot: CloudSyncSnapshotV1;
}

const DRIVE_SYNC_FILENAME = 'gmpiscinaspro-sync.json';
const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';
const OFFLINE_QUEUE_KEY = 'gm_cloud_sync_pending_v1';
const LOCAL_DEVICE_NAME_KEY = 'gm_device_custom_name_v1';
const LOCAL_SYNC_ENABLED_KEY = 'gm_cloud_sync_enabled_v1';
const LOCAL_LAST_SYNC_KEY = 'gm_cloud_last_sync_at_v1';

// Google Drive OAuth access token kept strictly in JS memory (never in localStorage/sessionStorage).
let driveAccessTokenInMemory: string | null = null;
let driveTokenGrantedEmail: string | null = null;

export function clearDriveAccessToken(): void {
  driveAccessTokenInMemory = null;
  driveTokenGrantedEmail = null;
}

export function hasDriveAccessToken(userEmail?: string | null): boolean {
  if (!driveAccessTokenInMemory) return false;
  if (userEmail && driveTokenGrantedEmail) {
    return driveTokenGrantedEmail.toLowerCase() === userEmail.trim().toLowerCase();
  }
  return true;
}

export function detectSyncPlatform(): SyncPlatform {
  if (typeof navigator === 'undefined') return 'Web';
  const ua = navigator.userAgent || '';
  const platform = (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || '';
  const isTouchMac = /Macintosh/i.test(ua) && (navigator.maxTouchPoints ?? 0) > 1;
  if (/iPhone|iPad|iPod/i.test(ua) || isTouchMac) {
    return 'iOS';
  }
  if (/Android/i.test(ua) || /Android/i.test(platform)) {
    return 'Android';
  }
  return 'Web';
}

export function getDefaultSyncProvider(platform: SyncPlatform = detectSyncPlatform()): SyncProviderType {
  return platform === 'iOS' ? 'icloud' : 'google_drive';
}

export function getDefaultDeviceName(platform: SyncPlatform = detectSyncPlatform()): string {
  if (platform === 'iOS') return 'iPhone / iPad';
  if (platform === 'Android') return 'Celular Android';
  return 'Navegador Web';
}

export function getSavedLocalDeviceName(platform: SyncPlatform = detectSyncPlatform()): string {
  try {
    const val = localStorage.getItem(LOCAL_DEVICE_NAME_KEY);
    if (val && val.trim()) return val.trim().slice(0, 80);
  } catch {
    // Ignore storage read errors
  }
  return getDefaultDeviceName(platform);
}

export function saveLocalDeviceName(name: string): void {
  try {
    const clean = name.trim().slice(0, 80);
    if (clean) {
      localStorage.setItem(LOCAL_DEVICE_NAME_KEY, clean);
    } else {
      localStorage.removeItem(LOCAL_DEVICE_NAME_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function getSavedLocalSyncEnabled(): boolean {
  try {
    return localStorage.getItem(LOCAL_SYNC_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveLocalSyncEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(LOCAL_SYNC_ENABLED_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage write errors
  }
}

export function getSavedLocalLastSyncAt(): string | null {
  try {
    const val = localStorage.getItem(LOCAL_LAST_SYNC_KEY);
    return val && val.trim() ? val.trim() : null;
  } catch {
    return null;
  }
}

export function saveLocalLastSyncAt(iso: string | null): void {
  try {
    if (iso) {
      localStorage.setItem(LOCAL_LAST_SYNC_KEY, iso);
    } else {
      localStorage.removeItem(LOCAL_LAST_SYNC_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
}

export function isNativeICloudBridgeAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    webkit?: { messageHandlers?: { icloudSync?: { postMessage?: (payload: unknown) => void } } };
    CloudKit?: unknown;
  };
  return Boolean(win.webkit?.messageHandlers?.icloudSync || win.CloudKit);
}

export async function connectGoogleDriveOAuth(userEmail?: string | null): Promise<string> {
  try {
    const provider = new GoogleAuthProvider();
    provider.addScope('https://www.googleapis.com/auth/drive.appdata');
    const cleanEmail = typeof userEmail === 'string' ? userEmail.trim() : '';
    provider.setCustomParameters(
      cleanEmail
        ? { prompt: 'consent', login_hint: cleanEmail }
        : { prompt: 'consent select_account' }
    );

    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken || '';
    if (!accessToken) {
      throw new Error('O Google não retornou permissão para o Google Drive. Tente novamente.');
    }
    driveAccessTokenInMemory = accessToken;
    driveTokenGrantedEmail = result.user?.email?.trim().toLowerCase() || null;
    return accessToken;
  } catch (error: unknown) {
    clearDriveAccessToken();
    const code = String((error as { code?: unknown })?.code || '').toLowerCase();
    const rawMessage = String((error as { message?: unknown })?.message || '').toLowerCase();

    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error(
        'Janela do Google Drive fechada ou bloqueada. Se o Google exibiu "Acesso bloqueado: não concluiu o processo de verificação", adicione seu e-mail em Usuários de teste ou publique o app no Google Cloud Console (projeto articulate-bliss-w7cvm). A sincronização pela nuvem da sua conta continua funcionando normalmente.'
      );
    }
    if (code === 'auth/popup-blocked') {
      throw new Error('Permita pop-ups no navegador para conectar o Google Drive.');
    }
    if (
      code.includes('unauthorized-domain') ||
      code.includes('access_denied') ||
      rawMessage.includes('access_denied') ||
      rawMessage.includes('unverified') ||
      rawMessage.includes('verificação') ||
      rawMessage.includes('bloqueado') ||
      rawMessage.includes('admin_policy_enforced')
    ) {
      throw new Error(
        'O Google bloqueou o acesso ao Google Drive porque o app articulate-bliss-w7cvm ainda está em teste/não verificado no Google Cloud Console. Adicione seu e-mail em "Usuários de teste" ou publique a Tela de permissão OAuth no Google Cloud Console. Enquanto isso, seus dados continuam sincronizando automaticamente pela sua conta.'
      );
    }
    if (code === 'auth/operation-not-allowed') {
      throw new Error('Login com Google não está habilitado no projeto Firebase.');
    }
    throw error instanceof Error
      ? error
      : new Error('Não foi possível conectar ao Google Drive.');
  }
}

function parseTimestampMs(raw?: string | null): number {
  if (!raw || typeof raw !== 'string') return 0;
  const ms = new Date(raw).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function clampIso(raw?: string | null, fallback = ''): string {
  if (typeof raw === 'string' && raw.trim()) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) return d.toISOString();
  }
  return fallback;
}

export async function optimizeLogoForCloudSync(logoDataUrl: string | null | undefined): Promise<string | null> {
  if (!logoDataUrl || typeof logoDataUrl !== 'string') return null;
  if (!logoDataUrl.startsWith('data:image/')) return null;
  if (logoDataUrl.length <= 95_000) return logoDataUrl;
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return logoDataUrl;
  }

  return await new Promise<string | null>((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const maxSide = 256;
        const srcW = img.naturalWidth || img.width || maxSide;
        const srcH = img.naturalHeight || img.height || maxSide;
        const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
        const outW = Math.max(1, Math.round(srcW * scale));
        const outH = Math.max(1, Math.round(srcH * scale));

        const canvas = document.createElement('canvas');
        canvas.width = outW;
        canvas.height = outH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(logoDataUrl);
          return;
        }
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = 'high';
        ctx.drawImage(img, 0, 0, outW, outH);

        const isPng = /image\/png|image\/webp/i.test(logoDataUrl.slice(0, 40));
        if (isPng) {
          const png = canvas.toDataURL('image/png');
          if (png.length <= 120_000) {
            resolve(png);
            return;
          }
        }
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      } catch {
        resolve(logoDataUrl);
      }
    };
    img.onerror = () => resolve(logoDataUrl);
    img.src = logoDataUrl;
  });
}

export function normalizeSnapshot(
  raw: unknown,
  fallbackDeviceId = ''
): CloudSyncSnapshotV1 {
  const obj = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const companyRaw =
    obj.company && typeof obj.company === 'object' && !Array.isArray(obj.company)
      ? (obj.company as Record<string, unknown>)
      : {};
  const routeRaw =
    obj.routePlanner && typeof obj.routePlanner === 'object' && !Array.isArray(obj.routePlanner)
      ? (obj.routePlanner as Record<string, unknown>)
      : {};

  const clientsRaw = Array.isArray(obj.clients) ? obj.clients : [];
  const clients: CloudSyncClientRecord[] = clientsRaw
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object' && !Array.isArray(item)))
    .map((c) => {
      const dueDate = typeof c.dueDate === 'string' ? c.dueDate : '';
      const initialDueDate =
        typeof c.initialDueDate === 'string' && c.initialDueDate ? c.initialDueDate : dueDate;
      const registeredAt =
        typeof c.registeredAt === 'string' && c.registeredAt ? c.registeredAt : initialDueDate;
      return {
        id: String(c.id || `cli_${Date.now()}`),
        ...(typeof c.dbId === 'number' ? { dbId: c.dbId } : {}),
        name: String(c.name || ''),
        ...(typeof c.firstName === 'string' && c.firstName.trim() ? { firstName: c.firstName.trim() } : {}),
        ...(typeof c.lastName === 'string' ? { lastName: c.lastName.trim() } : {}),
        whatsapp: String(c.whatsapp || ''),
        email: String(c.email || ''),
        monthlyValue: Number(c.monthlyValue || 0),
        dueDate,
        initialDueDate,
        registeredAt,
        whatsappReminders: Boolean(c.whatsappReminders),
        notes: String(c.notes || ''),
        observations: typeof c.observations === 'string' ? c.observations : '',
        payments: Array.isArray(c.payments) ? (c.payments as Array<Record<string, unknown>>) : [],
        ...(typeof c.paymentCooldownClearedAt === 'number'
          ? { paymentCooldownClearedAt: c.paymentCooldownClearedAt }
          : {}),
        ...(typeof c.createdAt === 'string' ? { createdAt: c.createdAt } : {}),
        updatedAt: clampIso(typeof c.updatedAt === 'string' ? c.updatedAt : null, ''),
      };
    })
    .filter((c) => Boolean(c.id));

  const deletedRaw =
    obj.deletedClientKeys &&
    typeof obj.deletedClientKeys === 'object' &&
    !Array.isArray(obj.deletedClientKeys)
      ? (obj.deletedClientKeys as Record<string, unknown>)
      : {};
  const deletedClientKeys: Record<string, string> = {};
  for (const [k, v] of Object.entries(deletedRaw)) {
    const iso = clampIso(typeof v === 'string' ? v : null, '');
    if (k && iso) deletedClientKeys[k] = iso;
  }

  const statusesRaw =
    routeRaw.statuses && typeof routeRaw.statuses === 'object' && !Array.isArray(routeRaw.statuses)
      ? (routeRaw.statuses as Record<string, unknown>)
      : {};
  const statuses: Record<string, 'done' | 'pending'> = {};
  for (const [k, v] of Object.entries(statusesRaw)) {
    if (v === 'done' || v === 'pending') statuses[k] = v;
  }

  const customNbRaw =
    routeRaw.customNeighborhoods &&
    typeof routeRaw.customNeighborhoods === 'object' &&
    !Array.isArray(routeRaw.customNeighborhoods)
      ? (routeRaw.customNeighborhoods as Record<string, unknown>)
      : {};
  const customNeighborhoods: Record<string, string> = {};
  for (const [k, v] of Object.entries(customNbRaw)) {
    if (typeof v === 'string' && v.trim()) customNeighborhoods[k] = v.trim();
  }

  const devicesRaw = Array.isArray(obj.devices) ? obj.devices : [];
  const devices: CloudSyncDeviceRecord[] = devicesRaw
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object' && !Array.isArray(d)))
    .map((d): CloudSyncDeviceRecord => {
      const platform: SyncPlatform =
        d.platform === 'iOS' ? 'iOS' : d.platform === 'Android' ? 'Android' : 'Web';
      const provider: CloudSyncDeviceRecord['provider'] =
        d.provider === 'icloud'
          ? 'icloud'
          : d.provider === 'google_drive'
            ? 'google_drive'
            : 'cloud';
      return {
        deviceId: String(d.deviceId || ''),
        deviceName: String(d.deviceName || ''),
        platform,
        provider,
        lastSyncAt: clampIso(typeof d.lastSyncAt === 'string' ? d.lastSyncAt : null, '') || null,
        syncEnabled: Boolean(d.syncEnabled),
      };
    })
    .filter((d) => Boolean(d.deviceId));

  return {
    schemaVersion: 1,
    app: 'G.M Piscinas Pro',
    updatedAt: clampIso(typeof obj.updatedAt === 'string' ? obj.updatedAt : null, ''),
    lastSyncedByDeviceId:
      typeof obj.lastSyncedByDeviceId === 'string'
        ? obj.lastSyncedByDeviceId
        : fallbackDeviceId,
    company: {
      name: typeof companyRaw.name === 'string' ? companyRaw.name : '',
      phone: typeof companyRaw.phone === 'string' ? companyRaw.phone : '',
      cnpj: typeof companyRaw.cnpj === 'string' ? companyRaw.cnpj : '',
      pixKey: typeof companyRaw.pixKey === 'string' ? companyRaw.pixKey : '',
      logo: typeof companyRaw.logo === 'string' && companyRaw.logo ? companyRaw.logo : null,
      updatedAt: clampIso(typeof companyRaw.updatedAt === 'string' ? companyRaw.updatedAt : null, ''),
    },
    clients,
    deletedClientKeys,
    routePlanner: {
      statuses,
      customNeighborhoods,
      selectedClientIds: Array.isArray(routeRaw.selectedClientIds)
        ? routeRaw.selectedClientIds.map(String)
        : null,
      hideCompleted: Boolean(routeRaw.hideCompleted),
      lastResetAt: clampIso(typeof routeRaw.lastResetAt === 'string' ? routeRaw.lastResetAt : null, '') || null,
      updatedAt: clampIso(typeof routeRaw.updatedAt === 'string' ? routeRaw.updatedAt : null, ''),
    },
    ...(obj.reminderSettings && typeof obj.reminderSettings === 'object' && !Array.isArray(obj.reminderSettings)
      ? { reminderSettings: normalizeReminderSettings(obj.reminderSettings) }
      : {}),
    ...(obj.appExtras && typeof obj.appExtras === 'object' && !Array.isArray(obj.appExtras)
      ? {
          appExtras: {
            ...(Array.isArray((obj.appExtras as Record<string, unknown>).reminderLogs)
              ? {
                  reminderLogs: (obj.appExtras as Record<string, unknown>)
                    .reminderLogs as Array<Record<string, unknown>>,
                }
              : {}),
            ...(typeof (obj.appExtras as Record<string, unknown>).reminderLogsUpdatedAt === 'string'
              ? {
                  reminderLogsUpdatedAt: clampIso(
                    (obj.appExtras as Record<string, unknown>).reminderLogsUpdatedAt as string,
                    ''
                  ),
                }
              : {}),
            ...(Array.isArray((obj.appExtras as Record<string, unknown>).stockItems)
              ? {
                  stockItems: (obj.appExtras as Record<string, unknown>)
                    .stockItems as Array<Record<string, unknown>>,
                }
              : {}),
            ...(typeof (obj.appExtras as Record<string, unknown>).stockItemsUpdatedAt === 'string'
              ? {
                  stockItemsUpdatedAt: clampIso(
                    (obj.appExtras as Record<string, unknown>).stockItemsUpdatedAt as string,
                    ''
                  ),
                }
              : {}),
            ...(Array.isArray((obj.appExtras as Record<string, unknown>).stockClientCharges)
              ? {
                  stockClientCharges: (obj.appExtras as Record<string, unknown>)
                    .stockClientCharges as Array<Record<string, unknown>>,
                }
              : {}),
            ...(typeof (obj.appExtras as Record<string, unknown>).stockClientChargesUpdatedAt === 'string'
              ? {
                  stockClientChargesUpdatedAt: clampIso(
                    (obj.appExtras as Record<string, unknown>).stockClientChargesUpdatedAt as string,
                    ''
                  ),
                }
              : {}),
            ...(typeof (obj.appExtras as Record<string, unknown>).updatedAt === 'string'
              ? {
                  updatedAt: clampIso(
                    (obj.appExtras as Record<string, unknown>).updatedAt as string,
                    ''
                  ),
                }
              : {}),
          },
        }
      : {}),
    devices,
  };
}

export const DEFAULT_APP_REMINDER_TEMPLATE =
  'LEMBRETE DE PAGAMENTO\n[Nome da empresa]\n\n[Saudação], [Nome do cliente]!\n\nPassando para lembrar que o pagamento mensal do serviço de manutenção da piscina, no valor de *R$ [Valor]*, vence no dia [Data].\n\nDesde já agradeço pela preferência!';

const LEGACY_APP_REMINDER_TEMPLATES = [
  'LEMBRETE DE PAGAMENTO\n\nOlá, [Nome do cliente]! Passando para lembrar que o pagamento mensal do serviço de manutenção da piscina, no valor de R$ [Valor], vence no dia [Data].\n\nAgradecemos pela preferência!\n\n[Nome da empresa]',
  'LEMBRETE DE PAGAMENTO\n\n[Saudação], [Nome do cliente]! Passando para lembrar que o pagamento mensal do serviço de manutenção da piscina, no valor de R$ [Valor], vence no dia [Data].\n\nDesde já agradeço pela preferência!\n\n[Nome da empresa]',
];

function isBuiltInDefaultTemplate(tpl: string): boolean {
  const trimmed = tpl.trim();
  if (!trimmed) return true;
  if (trimmed === DEFAULT_APP_REMINDER_TEMPLATE.trim()) return true;
  return LEGACY_APP_REMINDER_TEMPLATES.some((t) => trimmed === t.trim());
}

export function normalizeReminderSettings(raw: unknown): CloudSyncReminderSettingsData {
  const obj =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const rawTpl = typeof obj.template === 'string' ? obj.template : '';
  const hasExplicitCustomFlag = typeof obj.isCustomTemplate === 'boolean';
  const inferredCustom =
    hasExplicitCustomFlag
      ? Boolean(obj.isCustomTemplate)
      : Boolean(rawTpl.trim() && !isBuiltInDefaultTemplate(rawTpl));

  const template =
    inferredCustom || !isBuiltInDefaultTemplate(rawTpl)
      ? rawTpl || DEFAULT_APP_REMINDER_TEMPLATE
      : DEFAULT_APP_REMINDER_TEMPLATE;

  return {
    days3Before: typeof obj.days3Before === 'boolean' ? obj.days3Before : true,
    days1Before: typeof obj.days1Before === 'boolean' ? obj.days1Before : true,
    onDueDate: typeof obj.onDueDate === 'boolean' ? obj.onDueDate : true,
    afterDueDate: typeof obj.afterDueDate === 'boolean' ? obj.afterDueDate : true,
    sendTime:
      typeof obj.sendTime === 'string' && /^\d{2}:\d{2}$/.test(obj.sendTime)
        ? obj.sendTime
        : '09:00',
    autoSendPermission: typeof obj.autoSendPermission === 'boolean' ? obj.autoSendPermission : true,
    autoDispatchedKeys: Array.isArray(obj.autoDispatchedKeys)
      ? obj.autoDispatchedKeys.map(String)
      : [],
    template,
    isCustomTemplate: inferredCustom,
    templateUpdatedAt: clampIso(
      typeof obj.templateUpdatedAt === 'string' ? obj.templateUpdatedAt : null,
      ''
    ),
    apiEnabled: Boolean(obj.apiEnabled),
    apiToken: typeof obj.apiToken === 'string' ? obj.apiToken : '',
    apiPhoneId: typeof obj.apiPhoneId === 'string' ? obj.apiPhoneId : '',
    updatedAt: clampIso(typeof obj.updatedAt === 'string' ? obj.updatedAt : null, ''),
  };
}

export function mergeReminderSettingsByTimestamp(
  localRaw: unknown,
  remoteRaw: unknown
): CloudSyncReminderSettingsData {
  if (!localRaw && !remoteRaw) {
    return normalizeReminderSettings({});
  }
  if (!localRaw) return normalizeReminderSettings(remoteRaw);
  if (!remoteRaw) return normalizeReminderSettings(localRaw);

  const local = normalizeReminderSettings(localRaw);
  const remote = normalizeReminderSettings(remoteRaw);

  const localTs = parseTimestampMs(local.templateUpdatedAt);
  const remoteTs = parseTimestampMs(remote.templateUpdatedAt);

  let templateWinner: CloudSyncReminderSettingsData;
  if (localTs > 0 && remoteTs > 0) {
    templateWinner = remoteTs > localTs ? remote : local;
  } else if (local.isCustomTemplate && !remote.isCustomTemplate && remoteTs <= localTs) {
    templateWinner = local;
  } else if (remote.isCustomTemplate && !local.isCustomTemplate && localTs <= remoteTs) {
    templateWinner = remote;
  } else if (remoteTs > localTs) {
    templateWinner = remote;
  } else if (localTs > remoteTs) {
    templateWinner = local;
  } else if (remote.isCustomTemplate && !local.isCustomTemplate) {
    templateWinner = remote;
  } else {
    templateWinner = local;
  }

  const localGeneralTs = parseTimestampMs(local.updatedAt || local.templateUpdatedAt);
  const remoteGeneralTs = parseTimestampMs(remote.updatedAt || remote.templateUpdatedAt);
  const generalWinner = remoteGeneralTs > localGeneralTs ? remote : local;
  const maxGeneralTs = Math.max(localGeneralTs, remoteGeneralTs);
  const mergedAutoKeys = Array.from(
    new Set([...(local.autoDispatchedKeys || []), ...(remote.autoDispatchedKeys || [])])
  ).slice(-500);

  return {
    ...generalWinner,
    autoDispatchedKeys: mergedAutoKeys,
    template: templateWinner.template,
    isCustomTemplate: templateWinner.isCustomTemplate,
    templateUpdatedAt: templateWinner.templateUpdatedAt,
    updatedAt: maxGeneralTs > 0 ? new Date(maxGeneralTs).toISOString() : '',
  };
}

export function normalizeRoutePlanner(raw: unknown): CloudSyncRoutePlannerData {
  const routeRaw =
    raw && typeof raw === 'object' && !Array.isArray(raw)
      ? (raw as Record<string, unknown>)
      : {};
  const statusesRaw =
    routeRaw.statuses && typeof routeRaw.statuses === 'object' && !Array.isArray(routeRaw.statuses)
      ? (routeRaw.statuses as Record<string, unknown>)
      : {};
  const statuses: Record<string, 'done' | 'pending'> = {};
  for (const [k, v] of Object.entries(statusesRaw)) {
    if (v === 'done' || v === 'pending') statuses[k] = v;
  }

  const customNbRaw =
    routeRaw.customNeighborhoods &&
    typeof routeRaw.customNeighborhoods === 'object' &&
    !Array.isArray(routeRaw.customNeighborhoods)
      ? (routeRaw.customNeighborhoods as Record<string, unknown>)
      : {};
  const customNeighborhoods: Record<string, string> = {};
  for (const [k, v] of Object.entries(customNbRaw)) {
    if (typeof v === 'string' && v.trim()) customNeighborhoods[k] = v.trim();
  }

  return {
    statuses,
    customNeighborhoods,
    selectedClientIds: Array.isArray(routeRaw.selectedClientIds)
      ? routeRaw.selectedClientIds.map(String)
      : null,
    hideCompleted: Boolean(routeRaw.hideCompleted),
    lastResetAt: clampIso(typeof routeRaw.lastResetAt === 'string' ? routeRaw.lastResetAt : null, '') || null,
    updatedAt: clampIso(typeof routeRaw.updatedAt === 'string' ? routeRaw.updatedAt : null, ''),
  };
}

export function mergeRoutePlannerByTimestamp(
  localRaw: unknown,
  remoteRaw: unknown
): CloudSyncRoutePlannerData {
  const local = normalizeRoutePlanner(localRaw);
  if (!remoteRaw || typeof remoteRaw !== 'object') {
    return local;
  }
  const remote = normalizeRoutePlanner(remoteRaw);

  const localRouteTs = parseTimestampMs(local.updatedAt);
  const remoteRouteTs = parseTimestampMs(remote.updatedAt);
  const localResetTs = parseTimestampMs(local.lastResetAt);
  const remoteResetTs = parseTimestampMs(remote.lastResetAt);
  const localStatusesCount = Object.keys(local.statuses).length;
  const remoteStatusesCount = Object.keys(remote.statuses).length;
  const localRouteHasData =
    localStatusesCount > 0 ||
    Object.keys(local.customNeighborhoods).length > 0 ||
    Boolean(local.lastResetAt);
  const remoteRouteHasData =
    remoteStatusesCount > 0 ||
    Object.keys(remote.customNeighborhoods).length > 0 ||
    Boolean(remote.lastResetAt);

  if (remoteResetTs > Math.max(localRouteTs, localResetTs)) {
    return remote;
  }
  if (localResetTs > Math.max(remoteRouteTs, remoteResetTs)) {
    return local;
  }
  if (remoteRouteTs > localRouteTs) {
    return remote;
  }
  if (localRouteTs > remoteRouteTs) {
    return local;
  }
  if (localStatusesCount > 0 && remoteStatusesCount === 0 && remoteResetTs <= localResetTs) {
    return local;
  }
  if (remoteRouteHasData && !localRouteHasData) {
    return remote;
  }
  return local;
}

/**
 * Timestamp-based bidirectional conflict resolution:
 * - Company profile: newest `company.updatedAt` wins.
 * - Routes: newest `routePlanner.updatedAt` / `lastResetAt` wins (never zeroes out statuses on refresh).
 * - Clients: per-client `updatedAt` vs deletion tombstones (`deletedClientKeys[id]`), so newest mutation or deletion always wins without overwriting newer edits with older cached state.
 * - Devices: union by `deviceId` keeping newest `lastSyncAt`.
 */
export function mergeCloudSnapshotsByTimestamp(
  localRaw: CloudSyncSnapshotV1,
  remoteRaw: CloudSyncSnapshotV1 | null,
  currentDeviceId: string
): CloudSyncSnapshotV1 {
  const local = normalizeSnapshot(localRaw, currentDeviceId);
  if (!remoteRaw) {
    return local;
  }
  const remote = normalizeSnapshot(remoteRaw, currentDeviceId);

  // 1. Merge Company Profile
  const localCompanyTs = parseTimestampMs(local.company.updatedAt);
  const remoteCompanyTs = parseTimestampMs(remote.company.updatedAt);
  const localCompanyHasData = Boolean(
    local.company.name || local.company.phone || local.company.cnpj || local.company.pixKey || local.company.logo
  );
  const remoteCompanyHasData = Boolean(
    remote.company.name || remote.company.phone || remote.company.cnpj || remote.company.pixKey || remote.company.logo
  );

  let mergedCompany: CloudSyncCompanyData;
  if (remoteCompanyTs > localCompanyTs) {
    mergedCompany = remote.company;
  } else if (localCompanyTs > remoteCompanyTs) {
    mergedCompany = local.company;
  } else if (remoteCompanyHasData && !localCompanyHasData) {
    mergedCompany = remote.company;
  } else {
    mergedCompany = local.company;
  }

  // 2. Merge Route Planner (never wipe completed/pending statuses unless an explicit newer reset occurred)
  const mergedRoute = mergeRoutePlannerByTimestamp(local.routePlanner, remote.routePlanner);

  // 3. Merge Tombstones & Clients by exact `updatedAt` timestamp
  const mergedTombstones: Record<string, string> = {};
  const allTombKeys = new Set([
    ...Object.keys(local.deletedClientKeys),
    ...Object.keys(remote.deletedClientKeys),
  ]);
  for (const key of allTombKeys) {
    const lMs = parseTimestampMs(local.deletedClientKeys[key]);
    const rMs = parseTimestampMs(remote.deletedClientKeys[key]);
    if (lMs >= rMs && local.deletedClientKeys[key]) {
      mergedTombstones[key] = local.deletedClientKeys[key];
    } else if (remote.deletedClientKeys[key]) {
      mergedTombstones[key] = remote.deletedClientKeys[key];
    }
  }

  const localClientMap = new Map(local.clients.map((c) => [c.id, c]));
  const remoteClientMap = new Map(remote.clients.map((c) => [c.id, c]));
  const allClientKeys = new Set([...localClientMap.keys(), ...remoteClientMap.keys()]);
  const mergedClients: CloudSyncClientRecord[] = [];

  for (const key of allClientKeys) {
    const lc = localClientMap.get(key);
    const rc = remoteClientMap.get(key);
    const lTs = lc ? parseTimestampMs(lc.updatedAt) : 0;
    const rTs = rc ? parseTimestampMs(rc.updatedAt) : 0;
    const delTs = parseTimestampMs(mergedTombstones[key]);

    const winner = rTs > lTs ? rc : lc || rc;
    const winnerTs = Math.max(lTs, rTs);

    if (delTs > winnerTs && delTs > 0) {
      // Deletion occurred strictly after last known edit
      continue;
    }

    if (winner) {
      mergedClients.push(winner);
      // If client was recreated/edited after tombstone, clear tombstone
      if (mergedTombstones[key] && winnerTs >= delTs) {
        delete mergedTombstones[key];
      }
    }
  }

  // 4. Merge Devices Metadata
  const deviceMap = new Map<string, CloudSyncDeviceRecord>();
  for (const d of [...remote.devices, ...local.devices]) {
    if (!d.deviceId) continue;
    const existing = deviceMap.get(d.deviceId);
    if (!existing) {
      deviceMap.set(d.deviceId, d);
      continue;
    }
    const existingTs = parseTimestampMs(existing.lastSyncAt);
    const nextTs = parseTimestampMs(d.lastSyncAt);
    deviceMap.set(d.deviceId, nextTs >= existingTs ? { ...existing, ...d } : existing);
  }

  const maxUpdatedMs = Math.max(
    parseTimestampMs(local.updatedAt),
    parseTimestampMs(remote.updatedAt),
    Date.now()
  );

  const mergedReminderSettings =
    local.reminderSettings || remote.reminderSettings
      ? mergeReminderSettingsByTimestamp(local.reminderSettings, remote.reminderSettings)
      : undefined;

  let mergedAppExtras: CloudSyncAppExtras | undefined;
  if (local.appExtras || remote.appExtras) {
    const lEx = local.appExtras || {};
    const rEx = remote.appExtras || {};
    const lLogsTs = parseTimestampMs(
      typeof lEx.reminderLogsUpdatedAt === 'string'
        ? lEx.reminderLogsUpdatedAt
        : typeof lEx.updatedAt === 'string'
          ? lEx.updatedAt
          : ''
    );
    const rLogsTs = parseTimestampMs(
      typeof rEx.reminderLogsUpdatedAt === 'string'
        ? rEx.reminderLogsUpdatedAt
        : typeof rEx.updatedAt === 'string'
          ? rEx.updatedAt
          : ''
    );
    const lLogs = Array.isArray(lEx.reminderLogs) ? lEx.reminderLogs : [];
    const rLogs = Array.isArray(rEx.reminderLogs) ? rEx.reminderLogs : [];

    let mergedLogs: Array<Record<string, unknown>>;
    if (rLogsTs > lLogsTs) {
      mergedLogs = rLogs;
    } else if (lLogsTs > rLogsTs) {
      mergedLogs = lLogs;
    } else {
      const logMap = new Map<string, Record<string, unknown>>();
      for (const item of [...rLogs, ...lLogs]) {
        const key = String(item?.id || `${item?.clientId || ''}_${item?.sentAt || ''}`);
        if (key && !logMap.has(key)) logMap.set(key, item);
      }
      mergedLogs = Array.from(logMap.values());
    }

    const maxLogsTs = Math.max(lLogsTs, rLogsTs);

    const lStockTs = parseTimestampMs(
      typeof lEx.stockItemsUpdatedAt === 'string' ? lEx.stockItemsUpdatedAt : ''
    );
    const rStockTs = parseTimestampMs(
      typeof rEx.stockItemsUpdatedAt === 'string' ? rEx.stockItemsUpdatedAt : ''
    );
    const lStock = Array.isArray(lEx.stockItems) ? lEx.stockItems : null;
    const rStock = Array.isArray(rEx.stockItems) ? rEx.stockItems : null;

    let mergedStock: Array<Record<string, unknown>> | undefined;
    if (rStockTs > lStockTs && rStock) {
      mergedStock = rStock;
    } else if (lStockTs > rStockTs && lStock) {
      mergedStock = lStock;
    } else if (rStock && (!lStock || lStock.length === 0)) {
      mergedStock = rStock;
    } else if (lStock) {
      mergedStock = lStock;
    } else if (rStock) {
      mergedStock = rStock;
    }

    const maxStockTs = Math.max(lStockTs, rStockTs);

    const lChargesTs = parseTimestampMs(
      typeof lEx.stockClientChargesUpdatedAt === 'string' ? lEx.stockClientChargesUpdatedAt : ''
    );
    const rChargesTs = parseTimestampMs(
      typeof rEx.stockClientChargesUpdatedAt === 'string' ? rEx.stockClientChargesUpdatedAt : ''
    );
    const lCharges = Array.isArray(lEx.stockClientCharges) ? lEx.stockClientCharges : null;
    const rCharges = Array.isArray(rEx.stockClientCharges) ? rEx.stockClientCharges : null;

    let mergedCharges: Array<Record<string, unknown>> | undefined;
    if (rChargesTs > lChargesTs && rCharges) {
      mergedCharges = rCharges;
    } else if (lChargesTs > rChargesTs && lCharges) {
      mergedCharges = lCharges;
    } else if (rCharges && (!lCharges || lCharges.length === 0)) {
      mergedCharges = rCharges;
    } else if (lCharges) {
      mergedCharges = lCharges;
    } else if (rCharges) {
      mergedCharges = rCharges;
    }

    const maxChargesTs = Math.max(lChargesTs, rChargesTs);
    mergedAppExtras = {
      reminderLogs: mergedLogs,
      ...(maxLogsTs > 0 ? { reminderLogsUpdatedAt: new Date(maxLogsTs).toISOString() } : {}),
      ...(mergedStock ? { stockItems: mergedStock } : {}),
      ...(maxStockTs > 0 ? { stockItemsUpdatedAt: new Date(maxStockTs).toISOString() } : {}),
      ...(mergedCharges ? { stockClientCharges: mergedCharges } : {}),
      ...(maxChargesTs > 0 ? { stockClientChargesUpdatedAt: new Date(maxChargesTs).toISOString() } : {}),
      updatedAt: new Date(Math.max(maxLogsTs, maxStockTs, maxChargesTs, Date.now())).toISOString(),
    };
  }

  return {
    schemaVersion: 1,
    app: 'G.M Piscinas Pro',
    updatedAt: new Date(maxUpdatedMs).toISOString(),
    lastSyncedByDeviceId: currentDeviceId,
    company: mergedCompany,
    clients: mergedClients,
    deletedClientKeys: mergedTombstones,
    routePlanner: mergedRoute,
    ...(mergedReminderSettings ? { reminderSettings: mergedReminderSettings } : {}),
    ...(mergedAppExtras ? { appExtras: mergedAppExtras } : {}),
    devices: Array.from(deviceMap.values()),
  };
}

// ============================================================================
// Google Drive API v3 (appDataFolder) Read / Write
// ============================================================================

async function findDriveSyncFileId(accessToken: string): Promise<string | null> {
  const q = encodeURIComponent(`name='${DRIVE_SYNC_FILENAME}' and trashed=false`);
  const resp = await fetch(
    `${DRIVE_FILES_API}?spaces=appDataFolder&q=${q}&fields=files(id,name,modifiedTime)&pageSize=1`,
    {
      method: 'GET',
      cache: 'no-store',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (resp.status === 401 || resp.status === 403) {
    clearDriveAccessToken();
    throw new Error('DRIVE_AUTH_EXPIRED');
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Erro ao consultar Google Drive (${resp.status}): ${errText.slice(0, 120)}`);
  }

  const data = (await resp.json().catch(() => ({}))) as {
    files?: Array<{ id?: string }>;
  };
  return data.files?.[0]?.id || null;
}

export async function readSnapshotFromGoogleDrive(
  accessToken: string
): Promise<CloudSyncSnapshotV1 | null> {
  const fileId = await findDriveSyncFileId(accessToken);
  if (!fileId) return null;

  const resp = await fetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (resp.status === 401 || resp.status === 403) {
    clearDriveAccessToken();
    throw new Error('DRIVE_AUTH_EXPIRED');
  }

  if (resp.status === 404) return null;

  if (!resp.ok) {
    throw new Error(`Erro ao baixar dados do Google Drive (${resp.status}).`);
  }

  const json = await resp.json().catch(() => null);
  if (!json || typeof json !== 'object') return null;
  return normalizeSnapshot(json);
}

export async function writeSnapshotToGoogleDrive(
  accessToken: string,
  snapshot: CloudSyncSnapshotV1
): Promise<void> {
  const existingFileId = await findDriveSyncFileId(accessToken);
  const boundary = `gm_sync_boundary_${Date.now().toString(36)}`;

  const metadata = existingFileId
    ? { name: DRIVE_SYNC_FILENAME, mimeType: 'application/json' }
    : { name: DRIVE_SYNC_FILENAME, mimeType: 'application/json', parents: ['appDataFolder'] };

  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(snapshot)}\r\n` +
    `--${boundary}--`;

  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/${encodeURIComponent(existingFileId)}?uploadType=multipart`
    : `${DRIVE_UPLOAD_API}?uploadType=multipart`;

  const resp = await fetch(url, {
    method: existingFileId ? 'PATCH' : 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': `multipart/related; boundary=${boundary}`,
    },
    body,
  });

  if (resp.status === 401 || resp.status === 403) {
    clearDriveAccessToken();
    throw new Error('DRIVE_AUTH_EXPIRED');
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Erro ao salvar no Google Drive (${resp.status}): ${errText.slice(0, 120)}`);
  }
}

// ============================================================================
// Apple iCloud (Native WKScriptMessageHandler / CloudKit + Cloud Mirror)
// ============================================================================

export async function pushSnapshotToNativeICloudIfPresent(
  snapshot: CloudSyncSnapshotV1
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    webkit?: { messageHandlers?: { icloudSync?: { postMessage?: (payload: unknown) => void } } };
  };
  const handler = win.webkit?.messageHandlers?.icloudSync;
  if (handler && typeof handler.postMessage === 'function') {
    try {
      handler.postMessage({ action: 'saveSnapshot', snapshot });
      return true;
    } catch {
      return false;
    }
  }
  return false;
}

// ============================================================================
// Offline Pending Sync Queue
// ============================================================================

export function enqueueOfflineSyncSnapshot(snapshot: CloudSyncSnapshotV1): void {
  try {
    const payload: OfflinePendingSyncPayload = {
      queuedAt: new Date().toISOString(),
      snapshot,
    };
    localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota errors on very large payloads
  }
}

export function getPendingOfflineSyncSnapshot(): OfflinePendingSyncPayload | null {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OfflinePendingSyncPayload;
    if (!parsed || typeof parsed !== 'object' || !parsed.snapshot) return null;
    return {
      queuedAt: String(parsed.queuedAt || new Date().toISOString()),
      snapshot: normalizeSnapshot(parsed.snapshot),
    };
  } catch {
    return null;
  }
}

export function clearPendingOfflineSyncSnapshot(): void {
  try {
    localStorage.removeItem(OFFLINE_QUEUE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

// ============================================================================
// Authenticated Backend Sync Helpers (Cloud SQL Mirror + Devices Registry)
// ============================================================================

export async function fetchSyncedDevicesFromServer(
  user: User,
  currentDeviceId: string
): Promise<CloudSyncDeviceRecord[]> {
  const idToken = await user.getIdToken();
  const resp = await fetch(`/api/sync/devices?deviceId=${encodeURIComponent(currentDeviceId)}`, {
    method: 'GET',
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    devices?: CloudSyncDeviceRecord[];
    error?: string;
    code?: string;
  };
  if (resp.status === 401 || data?.code === 'ACCOUNT_DELETED') {
    throw new Error('ACCOUNT_DELETED');
  }
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || 'Não foi possível carregar os dispositivos sincronizados.');
  }
  return Array.isArray(data.devices) ? data.devices : [];
}

export async function updateSyncedDeviceOnServer(
  user: User,
  payload: {
    targetDeviceId: string;
    currentDeviceId: string;
    deviceName?: string;
    platform?: SyncPlatform;
    provider?: SyncProviderType | 'cloud';
    syncEnabled?: boolean;
    markSyncedNow?: boolean;
  }
): Promise<CloudSyncDeviceRecord[]> {
  const idToken = await user.getIdToken();
  const resp = await fetch('/api/sync/device', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(payload),
  });
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    devices?: CloudSyncDeviceRecord[];
    error?: string;
    code?: string;
  };
  if (resp.status === 401 || data?.code === 'ACCOUNT_DELETED') {
    throw new Error('ACCOUNT_DELETED');
  }
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || 'Erro ao atualizar o dispositivo.');
  }
  return Array.isArray(data.devices) ? data.devices : [];
}

export async function deleteSyncedDeviceOnServer(
  user: User,
  targetDeviceId: string,
  currentDeviceId: string
): Promise<CloudSyncDeviceRecord[]> {
  const idToken = await user.getIdToken();
  const resp = await fetch(
    `/api/sync/device/${encodeURIComponent(targetDeviceId)}?currentDeviceId=${encodeURIComponent(currentDeviceId)}`,
    {
      method: 'DELETE',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    }
  );
  const data = (await resp.json().catch(() => ({}))) as {
    ok?: boolean;
    devices?: CloudSyncDeviceRecord[];
    error?: string;
    code?: string;
  };
  if (resp.status === 401 || data?.code === 'ACCOUNT_DELETED') {
    throw new Error('ACCOUNT_DELETED');
  }
  if (!resp.ok || !data?.ok) {
    throw new Error(data?.error || 'Erro ao remover o dispositivo.');
  }
  return Array.isArray(data.devices) ? data.devices : [];
}

export async function getActiveDriveTokenOrNull(userEmail?: string | null): Promise<string | null> {
  return hasDriveAccessToken(userEmail) ? driveAccessTokenInMemory : null;
}
