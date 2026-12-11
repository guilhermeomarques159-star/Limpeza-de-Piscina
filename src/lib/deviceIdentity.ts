const DEVICE_ID_STORAGE_KEY = 'gm_device_id';
const DEVICE_ID_COOKIE_KEY = 'gm_device_id';
const DEVICE_FP_STORAGE_KEY = 'gm_device_fp';
const DEVICE_FP_COOKIE_KEY = 'gm_device_fp';
const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

export interface DeviceIdentity {
  deviceId: string;
  deviceFingerprint: string;
}

let cachedDeviceId = '';
let cachedFingerprint = '';
let pendingIdentityPromise: Promise<DeviceIdentity> | null = null;

function sanitizeToken(raw: string | null | undefined, maxLen = 100): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, maxLen);
}

function readCookieValue(name: string): string {
  if (typeof document === 'undefined') return '';
  try {
    const cookies = document.cookie ? document.cookie.split(';') : [];
    const prefix = `${encodeURIComponent(name)}=`;
    for (const part of cookies) {
      const trimmed = part.trim();
      if (trimmed.startsWith(prefix)) {
        return decodeURIComponent(trimmed.slice(prefix.length));
      }
    }
  } catch {
    // Ignore malformed cookie reads
  }
  return '';
}

function writePersistentCookie(name: string, value: string): void {
  if (typeof document === 'undefined' || !value) return;
  try {
    const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const sameSite = isHttps ? 'SameSite=None; Secure' : 'SameSite=Lax';
    document.cookie = `${encodeURIComponent(name)}=${encodeURIComponent(value)}; max-age=${ONE_YEAR_SECONDS}; path=/; ${sameSite}`;
  } catch {
    // Ignore cookie write failures
  }
}

function generateUuidV4(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Resolves a persistent UUID v4 stored simultaneously in localStorage and a 1-year cookie.
 * If either store retains the ID after clearing the other, it automatically heals both stores.
 */
export function getPersistentDeviceIdSync(): string {
  if (cachedDeviceId && cachedDeviceId.length >= 8) {
    return cachedDeviceId;
  }

  let fromStorage = '';
  let fromCookie = '';

  try {
    fromStorage = sanitizeToken(localStorage.getItem(DEVICE_ID_STORAGE_KEY), 100);
  } catch {
    // Ignore storage read error
  }

  fromCookie = sanitizeToken(readCookieValue(DEVICE_ID_COOKIE_KEY), 100);

  let resolved = '';
  if (fromStorage.length >= 8) {
    resolved = fromStorage;
  } else if (fromCookie.length >= 8) {
    resolved = fromCookie;
  } else {
    try {
      const fromSession = sanitizeToken(sessionStorage.getItem(DEVICE_ID_STORAGE_KEY), 100);
      if (fromSession.length >= 8) resolved = fromSession;
    } catch {
      // Ignore sessionStorage read error
    }
  }

  if (!resolved) {
    resolved = generateUuidV4();
  }

  cachedDeviceId = resolved;

  try {
    localStorage.setItem(DEVICE_ID_STORAGE_KEY, resolved);
  } catch {
    // Ignore storage write error
  }
  try {
    sessionStorage.setItem(DEVICE_ID_STORAGE_KEY, resolved);
  } catch {
    // Ignore sessionStorage write error
  }
  writePersistentCookie(DEVICE_ID_COOKIE_KEY, resolved);

  return resolved;
}

function collectHardwareSignals(): string {
  if (typeof navigator === 'undefined') return 'server';
  const ua = navigator.userAgent || '';
  const platform =
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ||
    navigator.platform ||
    '';
  const lang = navigator.language || '';
  const tz =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
      : '';
  const screenW = typeof screen !== 'undefined' ? screen.width || 0 : 0;
  const screenH = typeof screen !== 'undefined' ? screen.height || 0 : 0;
  const colorDepth = typeof screen !== 'undefined' ? screen.colorDepth || 0 : 0;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const cores = navigator.hardwareConcurrency || 0;
  const touch = navigator.maxTouchPoints || 0;

  return [
    ua,
    platform,
    lang,
    tz,
    `${screenW}x${screenH}x${colorDepth}@${dpr}`,
    `c${cores}`,
    `t${touch}`,
  ].join('|');
}

function fallbackHashHex(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `fp_${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export async function computeDeviceFingerprint(): Promise<string> {
  if (cachedFingerprint) return cachedFingerprint;

  const rawSignals = collectHardwareSignals();
  let digest = '';

  try {
    if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
      const encoded = new TextEncoder().encode(rawSignals);
      const buffer = await crypto.subtle.digest('SHA-256', encoded);
      const bytes = Array.from(new Uint8Array(buffer));
      digest =
        'fp_' +
        bytes
          .slice(0, 24)
          .map((b) => b.toString(16).padStart(2, '0'))
          .join('');
    }
  } catch {
    // Fallback below
  }

  if (!digest) {
    digest = fallbackHashHex(rawSignals);
  }

  cachedFingerprint = sanitizeToken(digest, 100);
  try {
    localStorage.setItem(DEVICE_FP_STORAGE_KEY, cachedFingerprint);
  } catch {
    // Ignore storage write error
  }
  writePersistentCookie(DEVICE_FP_COOKIE_KEY, cachedFingerprint);

  return cachedFingerprint;
}

export async function resolveDeviceIdentity(): Promise<DeviceIdentity> {
  const deviceId = getPersistentDeviceIdSync();
  if (cachedFingerprint) {
    return { deviceId, deviceFingerprint: cachedFingerprint };
  }
  if (!pendingIdentityPromise) {
    pendingIdentityPromise = computeDeviceFingerprint()
      .then((deviceFingerprint) => ({
        deviceId: getPersistentDeviceIdSync(),
        deviceFingerprint,
      }))
      .finally(() => {
        pendingIdentityPromise = null;
      });
  }
  return await pendingIdentityPromise;
}
