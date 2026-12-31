import {
  enqueueOfflineSyncSnapshot,
  getPendingOfflineSyncSnapshot,
  mergeCloudSnapshotsByTimestamp,
  mergeReminderSettingsByTimestamp,
  normalizeReminderSettings,
  normalizeRoutePlanner,
  normalizeSnapshot,
  type CloudSyncSnapshotV1,
} from './cloudSyncService.ts';

const STORAGE_KEY = 'piscinapro_db_v2';
const LOCAL_WORKING_STATE_KEY = 'gm_local_working_state_v1';
const REMINDER_TEMPLATE_PREF_KEY = 'gm_reminder_template_pref_v1';
const THEME_PREF_KEY = 'gm_theme_pref';
const FORECAST_VISIBILITY_PREF_KEY = 'gm_hide_monthly_forecast';

type RawObject = Record<string, unknown>;

function safeParseObject(raw: string | null): RawObject | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as RawObject;
    }
  } catch {
    // Ignore malformed JSON in storage
  }
  return null;
}

function readRawWorkingStateMap(): RawObject {
  if (typeof localStorage === 'undefined') return {};
  return safeParseObject(localStorage.getItem(LOCAL_WORKING_STATE_KEY)) || {};
}

function readRawTemplatePrefMap(): RawObject {
  if (typeof localStorage === 'undefined') return {};
  return safeParseObject(localStorage.getItem(REMINDER_TEMPLATE_PREF_KEY)) || {};
}

function getPreLoginSources(): {
  rawDb: RawObject | null;
  rawLocalEntryState: RawObject | null;
  localTemplatePref: RawObject | null;
} {
  if (typeof localStorage === 'undefined') {
    return { rawDb: null, rawLocalEntryState: null, localTemplatePref: null };
  }

  const rawDb = safeParseObject(localStorage.getItem(STORAGE_KEY));
  const workingMap = readRawWorkingStateMap();
  const localEntry =
    (workingMap.__local__ && typeof workingMap.__local__ === 'object' && !Array.isArray(workingMap.__local__)
      ? (workingMap.__local__ as RawObject)
      : null) ||
    (workingMap[''] && typeof workingMap[''] === 'object' && !Array.isArray(workingMap[''])
      ? (workingMap[''] as RawObject)
      : null);

  const rawLocalEntryState =
    localEntry?.state && typeof localEntry.state === 'object' && !Array.isArray(localEntry.state)
      ? (localEntry.state as RawObject)
      : null;

  const tplMap = readRawTemplatePrefMap();
  const localTemplatePref =
    tplMap.__local__ && typeof tplMap.__local__ === 'object' && !Array.isArray(tplMap.__local__)
      ? (tplMap.__local__ as RawObject)
      : null;

  return { rawDb, rawLocalEntryState, localTemplatePref };
}

function hasNonEmptyOrder(orderRaw: unknown): boolean {
  if (!orderRaw || typeof orderRaw !== 'object' || Array.isArray(orderRaw)) return false;
  const order = orderRaw as RawObject;
  if (typeof order.clientId === 'string' && order.clientId.trim()) return true;
  if (typeof order.customClientName === 'string' && order.customClientName.trim()) return true;
  if (Array.isArray(order.customItems) && order.customItems.length > 0) return true;
  if (order.quantities && typeof order.quantities === 'object' && !Array.isArray(order.quantities)) {
    const vals = Object.values(order.quantities as Record<string, unknown>);
    if (vals.some((v) => Number(v) > 0)) return true;
  }
  if (
    order.categoryCustomItems &&
    typeof order.categoryCustomItems === 'object' &&
    !Array.isArray(order.categoryCustomItems)
  ) {
    const cats = Object.values(order.categoryCustomItems as Record<string, unknown>);
    if (cats.some((arr) => Array.isArray(arr) && arr.length > 0)) return true;
  }
  if (
    order.stockSaleQuantities &&
    typeof order.stockSaleQuantities === 'object' &&
    !Array.isArray(order.stockSaleQuantities)
  ) {
    const vals = Object.values(order.stockSaleQuantities as Record<string, unknown>);
    if (vals.some((v) => Number(v) > 0)) return true;
  }
  if (typeof order.stockPaymentDate === 'string' && order.stockPaymentDate.trim()) return true;
  return false;
}

function hasNonEmptyBudget(budgetRaw: unknown): boolean {
  if (!budgetRaw || typeof budgetRaw !== 'object' || Array.isArray(budgetRaw)) return false;
  const budget = budgetRaw as RawObject;
  if (typeof budget.clientId === 'string' && budget.clientId.trim()) return true;
  if (typeof budget.customClientName === 'string' && budget.customClientName.trim()) return true;
  if (typeof budget.clientPhone === 'string' && budget.clientPhone.trim()) return true;
  if (typeof budget.serviceTitle === 'string' && budget.serviceTitle.trim()) return true;
  if (typeof budget.serviceValue === 'string' && budget.serviceValue.trim()) return true;
  if (typeof budget.serviceValue === 'number' && budget.serviceValue > 0) return true;
  if (Array.isArray(budget.items) && budget.items.length > 0) return true;
  return false;
}

export function hasMeaningfulPreLoginState(
  rawState: RawObject | null,
  localTemplatePref: RawObject | null = null
): boolean {
  if (localTemplatePref && Boolean(localTemplatePref.isCustomTemplate)) {
    return true;
  }
  if (!rawState) return false;

  if (Array.isArray(rawState.clients) && rawState.clients.length > 0) return true;

  const company =
    rawState.company && typeof rawState.company === 'object' && !Array.isArray(rawState.company)
      ? (rawState.company as RawObject)
      : null;
  if (
    company &&
    ((typeof company.name === 'string' && company.name.trim().length > 0) ||
      (typeof company.phone === 'string' && company.phone.trim().length > 0) ||
      (typeof company.cnpj === 'string' && company.cnpj.trim().length > 0) ||
      (typeof company.pixKey === 'string' && company.pixKey.trim().length > 0) ||
      (typeof company.logo === 'string' && company.logo.length > 0))
  ) {
    return true;
  }

  const route =
    rawState.routePlanner &&
    typeof rawState.routePlanner === 'object' &&
    !Array.isArray(rawState.routePlanner)
      ? (rawState.routePlanner as RawObject)
      : null;
  if (route) {
    if (
      route.statuses &&
      typeof route.statuses === 'object' &&
      Object.keys(route.statuses as object).length > 0
    ) {
      return true;
    }
    if (
      route.customNeighborhoods &&
      typeof route.customNeighborhoods === 'object' &&
      Object.keys(route.customNeighborhoods as object).length > 0
    ) {
      return true;
    }
    if (Array.isArray(route.selectedClientIds)) return true;
  }

  if (
    rawState.deletedClientKeys &&
    typeof rawState.deletedClientKeys === 'object' &&
    Object.keys(rawState.deletedClientKeys as object).length > 0
  ) {
    return true;
  }

  const reminder =
    rawState.reminderSettings &&
    typeof rawState.reminderSettings === 'object' &&
    !Array.isArray(rawState.reminderSettings)
      ? (rawState.reminderSettings as RawObject)
      : null;
  if (reminder) {
    if (Boolean(reminder.isCustomTemplate)) return true;
    if (Boolean(reminder.apiEnabled)) return true;
    if (typeof reminder.apiToken === 'string' && reminder.apiToken.trim().length > 0) return true;
    if (typeof reminder.apiPhoneId === 'string' && reminder.apiPhoneId.trim().length > 0) return true;
    if (typeof reminder.templateUpdatedAt === 'string' && reminder.templateUpdatedAt.trim().length > 0) {
      return true;
    }
  }

  if (Array.isArray(rawState.reminderLogs) && rawState.reminderLogs.length > 0) return true;
  if (Array.isArray(rawState.stockItems) && rawState.stockItems.length > 0) return true;
  if (Array.isArray(rawState.stockClientCharges) && rawState.stockClientCharges.length > 0) return true;
  if (Array.isArray(rawState.orderHistory) && rawState.orderHistory.length > 0) return true;
  if (hasNonEmptyOrder(rawState.currentOrder)) return true;
  if (hasNonEmptyBudget(rawState.currentBudget)) return true;

  return false;
}

export function hasPreLoginLocalData(): boolean {
  const { rawDb, rawLocalEntryState, localTemplatePref } = getPreLoginSources();
  return (
    hasMeaningfulPreLoginState(rawDb, localTemplatePref) ||
    hasMeaningfulPreLoginState(rawLocalEntryState, localTemplatePref)
  );
}

function buildMigrationSnapshotFromRaw(
  rawState: RawObject,
  localTemplatePref: RawObject | null,
  deviceId: string
): CloudSyncSnapshotV1 {
  const nowIso = new Date().toISOString();
  const baseReminder = normalizeReminderSettings(rawState.reminderSettings || {});
  const mergedReminder = localTemplatePref
    ? mergeReminderSettingsByTimestamp(baseReminder, localTemplatePref)
    : baseReminder;

  const reminderLogs = Array.isArray(rawState.reminderLogs)
    ? (rawState.reminderLogs as Array<Record<string, unknown>>)
    : [];
  const reminderLogsUpdatedAt =
    typeof rawState.reminderLogsUpdatedAt === 'string' ? rawState.reminderLogsUpdatedAt : '';

  const stockItems = Array.isArray(rawState.stockItems)
    ? (rawState.stockItems as Array<Record<string, unknown>>)
    : [];
  const stockItemsUpdatedAt =
    typeof rawState.stockItemsUpdatedAt === 'string' ? rawState.stockItemsUpdatedAt : '';

  const stockClientCharges = Array.isArray(rawState.stockClientCharges)
    ? (rawState.stockClientCharges as Array<Record<string, unknown>>)
    : [];
  const stockClientChargesUpdatedAt =
    typeof rawState.stockClientChargesUpdatedAt === 'string' ? rawState.stockClientChargesUpdatedAt : '';

  const hasExtras =
    reminderLogs.length > 0 ||
    Boolean(reminderLogsUpdatedAt) ||
    stockItems.length > 0 ||
    Boolean(stockItemsUpdatedAt) ||
    stockClientCharges.length > 0 ||
    Boolean(stockClientChargesUpdatedAt);

  return normalizeSnapshot(
    {
      schemaVersion: 1,
      app: 'G.M Piscinas Pro',
      updatedAt:
        typeof rawState.updatedAt === 'string' && rawState.updatedAt ? rawState.updatedAt : nowIso,
      lastSyncedByDeviceId: deviceId,
      company: rawState.company || {},
      clients: Array.isArray(rawState.clients) ? rawState.clients : [],
      deletedClientKeys: rawState.deletedClientKeys || {},
      routePlanner: normalizeRoutePlanner(rawState.routePlanner || {}),
      reminderSettings: mergedReminder,
      ...(hasExtras
        ? {
            appExtras: {
              reminderLogs,
              ...(reminderLogsUpdatedAt ? { reminderLogsUpdatedAt } : {}),
              ...(stockItems.length > 0 || stockItemsUpdatedAt ? { stockItems } : {}),
              ...(stockItemsUpdatedAt ? { stockItemsUpdatedAt } : {}),
              ...(stockClientCharges.length > 0 || stockClientChargesUpdatedAt ? { stockClientCharges } : {}),
              ...(stockClientChargesUpdatedAt ? { stockClientChargesUpdatedAt } : {}),
              updatedAt: nowIso,
            },
          }
        : {}),
      devices: [],
    },
    deviceId
  );
}

function cleanupPreLoginKeys(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
  try {
    const map = readRawWorkingStateMap();
    if ('__local__' in map || '' in map) {
      delete map.__local__;
      delete map[''];
      localStorage.setItem(LOCAL_WORKING_STATE_KEY, JSON.stringify(map));
    }
  } catch {
    // Ignore storage update errors
  }
  try {
    const tplMap = readRawTemplatePrefMap();
    if ('__local__' in tplMap) {
      delete tplMap.__local__;
      localStorage.setItem(REMINDER_TEMPLATE_PREF_KEY, JSON.stringify(tplMap));
    }
  } catch {
    // Ignore storage update errors
  }
}

export function seedPreLoginLocalDataForAccount(userEmail: string, deviceId: string): boolean {
  if (typeof localStorage === 'undefined') return false;
  const emailKey = userEmail.trim().toLowerCase();
  if (!emailKey) return false;

  const { rawDb, rawLocalEntryState, localTemplatePref } = getPreLoginSources();
  const dbMeaningful = hasMeaningfulPreLoginState(rawDb, localTemplatePref);
  const entryMeaningful = hasMeaningfulPreLoginState(rawLocalEntryState, null);

  if (!dbMeaningful && !entryMeaningful) {
    cleanupPreLoginKeys();
    return false;
  }

  let preLoginSnap: CloudSyncSnapshotV1 | null = null;
  if (dbMeaningful && rawDb) {
    preLoginSnap = buildMigrationSnapshotFromRaw(rawDb, localTemplatePref, deviceId);
  }
  if (entryMeaningful && rawLocalEntryState) {
    const entrySnap = buildMigrationSnapshotFromRaw(rawLocalEntryState, localTemplatePref, deviceId);
    preLoginSnap = preLoginSnap
      ? mergeCloudSnapshotsByTimestamp(entrySnap, preLoginSnap, deviceId)
      : entrySnap;
  }
  if (!preLoginSnap && localTemplatePref) {
    preLoginSnap = buildMigrationSnapshotFromRaw({}, localTemplatePref, deviceId);
  }
  if (!preLoginSnap) return false;

  const primaryRaw = (dbMeaningful ? rawDb : rawLocalEntryState) || {};
  const secondaryRaw = (dbMeaningful ? rawLocalEntryState : rawDb) || {};

  // Preserve standalone preferences if user hadn't overridden them in shell
  try {
    if (!localStorage.getItem(THEME_PREF_KEY)) {
      const candidateTheme =
        typeof primaryRaw.theme === 'string'
          ? primaryRaw.theme
          : typeof secondaryRaw.theme === 'string'
            ? secondaryRaw.theme
            : '';
      if (candidateTheme) {
        localStorage.setItem(THEME_PREF_KEY, candidateTheme);
      }
    }
  } catch {
    // Ignore theme write errors
  }

  try {
    if (localStorage.getItem(FORECAST_VISIBILITY_PREF_KEY) === null) {
      const candidateHide =
        typeof primaryRaw.hideMonthlyForecast === 'boolean'
          ? primaryRaw.hideMonthlyForecast
          : typeof secondaryRaw.hideMonthlyForecast === 'boolean'
            ? secondaryRaw.hideMonthlyForecast
            : null;
      if (candidateHide !== null) {
        localStorage.setItem(FORECAST_VISIBILITY_PREF_KEY, candidateHide ? '1' : '0');
      }
    }
  } catch {
    // Ignore forecast pref write errors
  }

  // Merge reminder template preference into user's scoped cache
  if (preLoginSnap.reminderSettings) {
    try {
      const tplMap = readRawTemplatePrefMap();
      const existingUserTpl =
        tplMap[emailKey] && typeof tplMap[emailKey] === 'object'
          ? (tplMap[emailKey] as RawObject)
          : null;
      const resolvedTpl = existingUserTpl
        ? mergeReminderSettingsByTimestamp(preLoginSnap.reminderSettings, existingUserTpl)
        : preLoginSnap.reminderSettings;
      if (resolvedTpl.isCustomTemplate || resolvedTpl.templateUpdatedAt) {
        tplMap[emailKey] = {
          template: resolvedTpl.template,
          isCustomTemplate: Boolean(resolvedTpl.isCustomTemplate),
          templateUpdatedAt: resolvedTpl.templateUpdatedAt || '',
        };
        delete tplMap.__local__;
        localStorage.setItem(REMINDER_TEMPLATE_PREF_KEY, JSON.stringify(tplMap));
      }
      preLoginSnap.reminderSettings = resolvedTpl;
    } catch {
      // Ignore reminder template pref write errors
    }
  }

  // Merge with any existing working state for this account
  const workingMap = readRawWorkingStateMap();
  const existingUserEntry =
    workingMap[emailKey] && typeof workingMap[emailKey] === 'object' && !Array.isArray(workingMap[emailKey])
      ? (workingMap[emailKey] as RawObject)
      : null;
  const existingUserState =
    existingUserEntry?.state &&
    typeof existingUserEntry.state === 'object' &&
    !Array.isArray(existingUserEntry.state)
      ? (existingUserEntry.state as RawObject)
      : null;

  let mergedSnapshot = preLoginSnap;
  if (existingUserState) {
    const existingSnap = buildMigrationSnapshotFromRaw(existingUserState, null, deviceId);
    mergedSnapshot = mergeCloudSnapshotsByTimestamp(preLoginSnap, existingSnap, deviceId);
  }

  // Enqueue in offline sync buffer so cloud merge never drops pre-login records
  const existingOffline = getPendingOfflineSyncSnapshot();
  const finalQueuedSnapshot = existingOffline
    ? mergeCloudSnapshotsByTimestamp(mergedSnapshot, existingOffline.snapshot, deviceId)
    : mergedSnapshot;
  enqueueOfflineSyncSnapshot(finalQueuedSnapshot);

  // Build working state combining synced snapshot + strictly local fields (orders, budgets, prefs)
  const localOrderHistory = [
    ...(Array.isArray(existingUserState?.orderHistory) ? existingUserState.orderHistory : []),
    ...(Array.isArray(secondaryRaw.orderHistory) ? secondaryRaw.orderHistory : []),
    ...(Array.isArray(primaryRaw.orderHistory) ? primaryRaw.orderHistory : []),
  ];
  const dedupedOrderHistory: unknown[] = [];
  const seenOrderIds = new Set<string>();
  for (const item of localOrderHistory) {
    const key =
      item && typeof item === 'object' && 'id' in item ? String((item as { id: unknown }).id) : '';
    if (key) {
      if (seenOrderIds.has(key)) continue;
      seenOrderIds.add(key);
    }
    dedupedOrderHistory.push(item);
  }

  const chosenOrder = hasNonEmptyOrder(existingUserState?.currentOrder)
    ? existingUserState?.currentOrder
    : hasNonEmptyOrder(primaryRaw.currentOrder)
      ? primaryRaw.currentOrder
      : secondaryRaw.currentOrder || primaryRaw.currentOrder;

  const chosenBudget = hasNonEmptyBudget(existingUserState?.currentBudget)
    ? existingUserState?.currentBudget
    : hasNonEmptyBudget(primaryRaw.currentBudget)
      ? primaryRaw.currentBudget
      : secondaryRaw.currentBudget || primaryRaw.currentBudget;

  const nextWorkingState: RawObject = {
    ...(existingUserState || {}),
    ...(secondaryRaw || {}),
    ...(primaryRaw || {}),
    onboardingCompleted: Boolean(
      existingUserState?.onboardingCompleted ||
        primaryRaw.onboardingCompleted ||
        secondaryRaw.onboardingCompleted ||
        finalQueuedSnapshot.company.name ||
        finalQueuedSnapshot.company.phone ||
        finalQueuedSnapshot.company.cnpj ||
        finalQueuedSnapshot.company.pixKey ||
        finalQueuedSnapshot.company.logo
    ),
    company: finalQueuedSnapshot.company,
    clients: finalQueuedSnapshot.clients,
    deletedClientKeys: finalQueuedSnapshot.deletedClientKeys,
    routePlanner: finalQueuedSnapshot.routePlanner,
    ...(finalQueuedSnapshot.reminderSettings
      ? { reminderSettings: finalQueuedSnapshot.reminderSettings }
      : {}),
    ...(finalQueuedSnapshot.appExtras?.reminderLogs
      ? {
          reminderLogs: finalQueuedSnapshot.appExtras.reminderLogs,
          reminderLogsUpdatedAt: finalQueuedSnapshot.appExtras.reminderLogsUpdatedAt || '',
        }
      : {}),
    ...(finalQueuedSnapshot.appExtras?.stockItems
      ? {
          stockItems: finalQueuedSnapshot.appExtras.stockItems,
          stockItemsUpdatedAt: finalQueuedSnapshot.appExtras.stockItemsUpdatedAt || '',
        }
      : {}),
    ...(finalQueuedSnapshot.appExtras?.stockClientCharges
      ? {
          stockClientCharges: finalQueuedSnapshot.appExtras.stockClientCharges,
          stockClientChargesUpdatedAt: finalQueuedSnapshot.appExtras.stockClientChargesUpdatedAt || '',
        }
      : {}),
    ...(chosenOrder ? { currentOrder: chosenOrder } : {}),
    ...(chosenBudget ? { currentBudget: chosenBudget } : {}),
    orderHistory: dedupedOrderHistory,
  };

  workingMap[emailKey] = {
    pendingSync: true,
    updatedAt: new Date().toISOString(),
    state: nextWorkingState,
  };
  delete workingMap.__local__;
  delete workingMap[''];

  try {
    localStorage.setItem(LOCAL_WORKING_STATE_KEY, JSON.stringify(workingMap));
  } catch {
    try {
      const compactState = {
        ...nextWorkingState,
        company: {
          ...finalQueuedSnapshot.company,
          logo: null,
        },
      };
      workingMap[emailKey] = {
        pendingSync: true,
        updatedAt: new Date().toISOString(),
        state: compactState,
      };
      localStorage.setItem(LOCAL_WORKING_STATE_KEY, JSON.stringify(workingMap));
    } catch {
      // Offline queue still holds finalQueuedSnapshot
    }
  }

  cleanupPreLoginKeys();
  return true;
}
