import { and, desc, eq, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  acessosDispositivos,
  contasExcluidas,
  usuarioDispositivos,
  usuarios,
  type Usuario,
} from './schema.ts';

export interface UpsertUsuarioInput {
  uid: string;
  email: string;
  nome?: string | null;
  fallbackNome?: string | null;
  fotoUrl?: string | null;
  deviceId?: string | null;
  deviceFingerprint?: string | null;
  deviceName?: string | null;
  platform?: string | null;
  provider?: string | null;
}

export interface SyncedDeviceDTO {
  id: number;
  deviceId: string;
  deviceName: string;
  platform: 'iOS' | 'Android' | 'Web';
  provider: 'icloud' | 'google_drive' | 'cloud';
  lastSyncAt: string | null;
  syncEnabled: boolean;
  ativo: boolean;
  ultimoAcesso: string;
  isCurrentDevice: boolean;
}

export interface AdminUsuarioRow
  extends Pick<Usuario, 'id' | 'nome' | 'email' | 'fotoUrl' | 'ultimoLogin' | 'deslogado'> {
  dispositivosConectados: number;
  acessosCount: number;
}

export interface RegisterUniqueDeviceAccessResult {
  counted: boolean;
  alreadyRegistered: boolean;
  totalUniqueDevices: number;
}

function sanitizeDeviceId(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 100);
  return cleaned.length >= 8 ? cleaned : '';
}

function sanitizeFingerprint(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 100);
  return cleaned.length >= 8 ? cleaned : '';
}

function sanitizePlatform(raw?: string | null): 'iOS' | 'Android' | 'Web' {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'ios' || s === 'iphone' || s === 'ipad') return 'iOS';
  if (s === 'android') return 'Android';
  return 'Web';
}

function sanitizeProvider(raw?: string | null): 'icloud' | 'google_drive' | 'cloud' {
  const s = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (s === 'icloud') return 'icloud';
  if (s === 'google_drive') return 'google_drive';
  return 'cloud';
}

function sanitizeDeviceName(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, 80);
}

function sanitizeFotoUrl(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const cleaned = raw.trim();
  if (!cleaned || cleaned.length > 512) return '';
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol !== 'https:') return '';
    return parsed.toString().slice(0, 512);
  } catch {
    return '';
  }
}

export async function getUniqueDevicesAccessCount(): Promise<number> {
  try {
    const rows = await db
      .select({ count: sql<number>`count(distinct ${usuarioDispositivos.deviceId})::int` })
      .from(usuarioDispositivos)
      .innerJoin(usuarios, eq(usuarios.id, usuarioDispositivos.usuarioId));
    return Number(rows[0]?.count ?? 0);
  } catch (error) {
    console.error('Database query failed in getUniqueDevicesAccessCount:', error);
    return 0;
  }
}

export async function registerUniqueDeviceAccess(input: {
  deviceId?: string | null;
  deviceFingerprint?: string | null;
  platform?: string | null;
  usuarioId?: number | null;
}): Promise<RegisterUniqueDeviceAccessResult> {
  const cleanDeviceId = sanitizeDeviceId(input.deviceId);
  const cleanFp = sanitizeFingerprint(input.deviceFingerprint);
  if (!cleanDeviceId) {
    return {
      counted: false,
      alreadyRegistered: false,
      totalUniqueDevices: await getUniqueDevicesAccessCount(),
    };
  }

  const platform = sanitizePlatform(input.platform);
  const now = new Date();
  const validUserId =
    typeof input.usuarioId === 'number' && Number.isInteger(input.usuarioId) && input.usuarioId > 0
      ? input.usuarioId
      : null;

  try {
    const inserted = await db
      .insert(acessosDispositivos)
      .values({
        deviceId: cleanDeviceId,
        deviceFingerprint: cleanFp,
        platform,
        firstUserId: validUserId,
        createdAt: now,
        lastSeenAt: now,
      })
      .onConflictDoNothing({ target: acessosDispositivos.deviceId })
      .returning({ id: acessosDispositivos.id });

    if (inserted.length === 0) {
      await db
        .update(acessosDispositivos)
        .set({
          lastSeenAt: now,
          ...(cleanFp ? { deviceFingerprint: cleanFp } : {}),
          ...(validUserId
            ? {
                firstUserId: sql`COALESCE(${acessosDispositivos.firstUserId}, ${validUserId})`,
              }
            : {}),
        })
        .where(eq(acessosDispositivos.deviceId, cleanDeviceId));

      return {
        counted: false,
        alreadyRegistered: true,
        totalUniqueDevices: await getUniqueDevicesAccessCount(),
      };
    }

    return {
      counted: true,
      alreadyRegistered: false,
      totalUniqueDevices: await getUniqueDevicesAccessCount(),
    };
  } catch (error) {
    console.error('Database query failed in registerUniqueDeviceAccess:', error);
    throw new Error('Não foi possível registrar o acesso do dispositivo.', { cause: error });
  }
}

async function touchUsuarioDevice(
  usuarioId: number,
  deviceId: string,
  deviceFingerprint: string,
  now: Date,
  meta?: { deviceName?: string; platform?: 'iOS' | 'Android' | 'Web'; provider?: 'icloud' | 'google_drive' | 'cloud' }
): Promise<void> {
  if (!deviceId && !deviceFingerprint) return;
  const platform = meta?.platform || 'Web';
  const defaultProvider = platform === 'iOS' ? 'icloud' : 'google_drive';
  const provider = meta?.provider || defaultProvider;
  const deviceName = meta?.deviceName || '';

  await db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${`ud:${usuarioId}`}))`);

    const matchCondition =
      deviceId && deviceFingerprint
        ? or(
            eq(usuarioDispositivos.deviceId, deviceId),
            eq(usuarioDispositivos.deviceFingerprint, deviceFingerprint)
          )
        : deviceId
          ? eq(usuarioDispositivos.deviceId, deviceId)
          : eq(usuarioDispositivos.deviceFingerprint, deviceFingerprint);

    const matches = await tx
      .select()
      .from(usuarioDispositivos)
      .where(and(eq(usuarioDispositivos.usuarioId, usuarioId), matchCondition));

    if (matches.length > 0) {
      const byDeviceId = deviceId ? matches.find((m) => m.deviceId === deviceId) : undefined;
      const current = byDeviceId || matches[0];
      const fpTakenByOther = Boolean(
        deviceFingerprint &&
          matches.some((m) => m.id !== current.id && m.deviceFingerprint === deviceFingerprint)
      );

      await tx
        .update(usuarioDispositivos)
        .set({
          ativo: true,
          ultimoAcesso: now,
          ...(deviceFingerprint && !current.deviceFingerprint && !fpTakenByOther
            ? { deviceFingerprint }
            : {}),
          ...(meta?.platform ? { platform } : {}),
        })
        .where(eq(usuarioDispositivos.id, current.id));
    } else if (deviceId) {
      await tx
        .insert(usuarioDispositivos)
        .values({
          usuarioId,
          deviceId,
          deviceFingerprint,
          deviceName,
          platform,
          provider,
          syncEnabled: true,
          ativo: true,
          ultimoAcesso: now,
        })
        .onConflictDoNothing();
    }

    const totalDevicesRows = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(usuarioDispositivos)
      .where(eq(usuarioDispositivos.usuarioId, usuarioId));

    const uniqueUserDevicesCount = Math.max(1, Number(totalDevicesRows[0]?.count ?? 1));
    await tx
      .update(usuarios)
      .set({
        ...(deviceId ? { deviceId } : {}),
        ...(deviceFingerprint ? { deviceFingerprint } : {}),
        acessosCount: uniqueUserDevicesCount,
      })
      .where(eq(usuarios.id, usuarioId));
  });
}

export async function upsertUsuarioOnLogin(input: UpsertUsuarioInput): Promise<Usuario> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanUid = input.uid.trim();
  const explicitNome = typeof input.nome === 'string' ? input.nome.trim().slice(0, 120) : '';
  const fallbackNome =
    typeof input.fallbackNome === 'string' ? input.fallbackNome.trim().slice(0, 120) : '';
  const initialNome = explicitNome || fallbackNome;
  const cleanFotoUrl = sanitizeFotoUrl(input.fotoUrl);
  const cleanDeviceId = sanitizeDeviceId(input.deviceId);
  const cleanFp = sanitizeFingerprint(input.deviceFingerprint);
  const platform = sanitizePlatform(input.platform);
  const now = new Date();

  try {
    let usuario: Usuario;

    const existingByUid = await db
      .select()
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (existingByUid.length > 0) {
      const current = existingByUid[0];
      const nextNome = explicitNome || current.nome || fallbackNome;
      const updated = await db
        .update(usuarios)
        .set({
          email: normalizedEmail,
          nome: nextNome,
          ultimoLogin: now,
          deslogado: false,
          ...(cleanFotoUrl ? { fotoUrl: cleanFotoUrl } : {}),
          ...(cleanDeviceId && !current.deviceId ? { deviceId: cleanDeviceId } : {}),
          ...(cleanFp && !current.deviceFingerprint ? { deviceFingerprint: cleanFp } : {}),
        })
        .where(eq(usuarios.id, current.id))
        .returning();
      usuario = updated[0];
    } else {
      const existingByEmail = await db
        .select()
        .from(usuarios)
        .where(eq(usuarios.email, normalizedEmail))
        .limit(1);

      if (existingByEmail.length > 0) {
        const current = existingByEmail[0];
        const nextNome = explicitNome || current.nome || fallbackNome;
        const updated = await db
          .update(usuarios)
          .set({
            uid: cleanUid,
            nome: nextNome,
            ultimoLogin: now,
            deslogado: false,
            ...(cleanFotoUrl ? { fotoUrl: cleanFotoUrl } : {}),
            ...(cleanDeviceId && !current.deviceId ? { deviceId: cleanDeviceId } : {}),
            ...(cleanFp && !current.deviceFingerprint ? { deviceFingerprint: cleanFp } : {}),
          })
          .where(eq(usuarios.id, current.id))
          .returning();
        usuario = updated[0];
      } else {
        const inserted = await db
          .insert(usuarios)
          .values({
            uid: cleanUid,
            email: normalizedEmail,
            nome: initialNome,
            fotoUrl: cleanFotoUrl,
            deviceId: cleanDeviceId,
            deviceFingerprint: cleanFp,
            acessosCount: 1,
            ultimoLogin: now,
            deslogado: false,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: usuarios.uid,
            set: {
              email: normalizedEmail,
              ...(explicitNome ? { nome: explicitNome } : {}),
              ...(cleanFotoUrl ? { fotoUrl: cleanFotoUrl } : {}),
              ultimoLogin: now,
              deslogado: false,
            },
          })
          .returning();
        usuario = inserted[0];
      }
    }

    if (cleanDeviceId) {
      await registerUniqueDeviceAccess({
        deviceId: cleanDeviceId,
        deviceFingerprint: cleanFp,
        platform,
        usuarioId: usuario.id,
      });
    }

    if (cleanDeviceId || cleanFp) {
      await touchUsuarioDevice(usuario.id, cleanDeviceId, cleanFp, now, {
        deviceName: sanitizeDeviceName(input.deviceName),
        platform,
        provider: input.provider ? sanitizeProvider(input.provider) : undefined,
      });
    }

    return usuario;
  } catch (error) {
    console.error('Database query failed in upsertUsuarioOnLogin:', error);
    throw new Error('Não foi possível registrar o acesso do usuário.', { cause: error });
  }
}

export async function getUsuarioDataByUid(uid: string): Promise<Record<string, unknown> | null> {
  const cleanUid = uid.trim();
  try {
    const rows = await db
      .select({ dadosApp: usuarios.dadosApp })
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (rows.length === 0) return null;
    const raw = rows[0].dadosApp;
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : null;
  } catch (error) {
    console.error('Database query failed in getUsuarioDataByUid:', error);
    throw new Error('Não foi possível carregar os dados da sua conta.', { cause: error });
  }
}

export async function saveUsuarioDataByUid(
  uid: string,
  data: Record<string, unknown>
): Promise<void> {
  const cleanUid = uid.trim();
  try {
    await db
      .update(usuarios)
      .set({
        dadosApp: data,
        updatedAt: new Date(),
      })
      .where(eq(usuarios.uid, cleanUid));
  } catch (error) {
    console.error('Database query failed in saveUsuarioDataByUid:', error);
    throw new Error('Não foi possível salvar os dados da sua conta.', { cause: error });
  }
}

export async function markUsuarioLoggedOutByUid(
  uid: string,
  deviceId?: string | null,
  deviceFingerprint?: string | null
): Promise<void> {
  const cleanUid = uid.trim();
  if (!cleanUid) return;
  const cleanDeviceId = sanitizeDeviceId(deviceId);
  const cleanFp = sanitizeFingerprint(deviceFingerprint);
  const now = new Date();

  try {
    const found = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (found.length === 0) return;
    const usuarioId = found[0].id;

    if (cleanDeviceId || cleanFp) {
      const deviceMatch =
        cleanDeviceId && cleanFp
          ? or(
              eq(usuarioDispositivos.deviceId, cleanDeviceId),
              eq(usuarioDispositivos.deviceFingerprint, cleanFp)
            )
          : cleanDeviceId
            ? eq(usuarioDispositivos.deviceId, cleanDeviceId)
            : eq(usuarioDispositivos.deviceFingerprint, cleanFp);

      await db
        .update(usuarioDispositivos)
        .set({ ativo: false, ultimoAcesso: now })
        .where(and(eq(usuarioDispositivos.usuarioId, usuarioId), deviceMatch));

      const remainingRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(usuarioDispositivos)
        .where(
          and(eq(usuarioDispositivos.usuarioId, usuarioId), eq(usuarioDispositivos.ativo, true))
        );
      const remaining = Number(remainingRows[0]?.count ?? 0);

      await db
        .update(usuarios)
        .set({
          deslogado: remaining === 0,
          ultimoLogout: now,
        })
        .where(eq(usuarios.id, usuarioId));
    } else {
      await db
        .update(usuarioDispositivos)
        .set({ ativo: false, ultimoAcesso: now })
        .where(eq(usuarioDispositivos.usuarioId, usuarioId));

      await db
        .update(usuarios)
        .set({
          deslogado: true,
          ultimoLogout: now,
        })
        .where(eq(usuarios.id, usuarioId));
    }
  } catch (error) {
    console.error('Database query failed in markUsuarioLoggedOutByUid:', error);
    throw new Error('Não foi possível registrar a saída do usuário.', { cause: error });
  }
}

export async function listAllUsuarios(): Promise<AdminUsuarioRow[]> {
  try {
    const rows = await db
      .select({
        id: usuarios.id,
        nome: usuarios.nome,
        email: usuarios.email,
        fotoUrl: usuarios.fotoUrl,
        ultimoLogin: usuarios.ultimoLogin,
        deslogado: usuarios.deslogado,
        acessosCount: usuarios.acessosCount,
        dispositivosConectados: sql<number>`count(distinct ${usuarioDispositivos.id})::int`,
      })
      .from(usuarios)
      .leftJoin(
        usuarioDispositivos,
        and(eq(usuarioDispositivos.usuarioId, usuarios.id), eq(usuarioDispositivos.ativo, true))
      )
      .groupBy(usuarios.id)
      .orderBy(desc(usuarios.ultimoLogin));

    return rows.map((row) => ({
      ...row,
      acessosCount: Number(row.acessosCount ?? 1),
      dispositivosConectados: Number(row.dispositivosConectados ?? 0),
    }));
  } catch (error) {
    console.error('Database query failed in listAllUsuarios:', error);
    throw new Error('Não foi possível carregar a lista de usuários.', { cause: error });
  }
}

export interface DeletedUsuarioInfo {
  id: number;
  uid: string;
  email: string;
  nome: string;
}

export async function getUsuarioById(id: number): Promise<DeletedUsuarioInfo | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  try {
    const rows = await db
      .select({
        id: usuarios.id,
        uid: usuarios.uid,
        email: usuarios.email,
        nome: usuarios.nome,
      })
      .from(usuarios)
      .where(eq(usuarios.id, id))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Database query failed in getUsuarioById:', error);
    throw new Error('Não foi possível localizar o usuário.', { cause: error });
  }
}

export async function markContaExcluidaAndDeleteUsuarioById(
  id: number
): Promise<DeletedUsuarioInfo | null> {
  if (!Number.isInteger(id) || id <= 0) return null;
  const now = new Date();
  try {
    return await db.transaction(async (tx) => {
      const found = await tx
        .select({
          id: usuarios.id,
          uid: usuarios.uid,
          email: usuarios.email,
          nome: usuarios.nome,
        })
        .from(usuarios)
        .where(eq(usuarios.id, id))
        .limit(1);

      if (found.length === 0) return null;
      const target = found[0];

      await tx
        .insert(contasExcluidas)
        .values({
          uid: target.uid,
          email: target.email,
          deletedAt: now,
        })
        .onConflictDoUpdate({
          target: contasExcluidas.uid,
          set: {
            email: target.email,
            deletedAt: now,
          },
        });

      await tx.delete(usuarios).where(eq(usuarios.id, target.id));
      return target;
    });
  } catch (error) {
    console.error('Database query failed in markContaExcluidaAndDeleteUsuarioById:', error);
    throw new Error('Não foi possível excluir o usuário do banco de dados.', { cause: error });
  }
}

export async function isTokenBlockedByAccountDeletion(
  uid: string,
  authTimeSeconds?: number,
  email?: string | null
): Promise<boolean> {
  const cleanUid = uid.trim();
  const cleanEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!cleanUid && !cleanEmail) return false;
  try {
    const conditions = [];
    if (cleanUid) conditions.push(eq(contasExcluidas.uid, cleanUid));
    if (cleanEmail) conditions.push(eq(contasExcluidas.email, cleanEmail));

    const rows = await db
      .select({ deletedAt: contasExcluidas.deletedAt })
      .from(contasExcluidas)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions));

    if (rows.length === 0) return false;

    let maxDeletedAtMs = 0;
    for (const row of rows) {
      const deletedAtMs =
        row.deletedAt instanceof Date
          ? row.deletedAt.getTime()
          : new Date(row.deletedAt).getTime();
      if (Number.isFinite(deletedAtMs) && deletedAtMs > maxDeletedAtMs) {
        maxDeletedAtMs = deletedAtMs;
      }
    }
    if (maxDeletedAtMs <= 0) return false;

    const authTimeMs =
      typeof authTimeSeconds === 'number' && Number.isFinite(authTimeSeconds)
        ? authTimeSeconds * 1000
        : 0;

    return authTimeMs <= maxDeletedAtMs;
  } catch (error) {
    console.error('Database query failed in isTokenBlockedByAccountDeletion:', error);
    return false;
  }
}

function mapDeviceRowToDTO(
  row: typeof usuarioDispositivos.$inferSelect,
  currentDeviceId?: string
): SyncedDeviceDTO {
  const platform = sanitizePlatform(row.platform);
  const provider = sanitizeProvider(row.provider);
  const fallbackName =
    platform === 'iOS' ? 'iPhone / iPad' : platform === 'Android' ? 'Celular Android' : 'Navegador Web';
  return {
    id: row.id,
    deviceId: row.deviceId,
    deviceName: row.deviceName && row.deviceName.trim() ? row.deviceName.trim() : fallbackName,
    platform,
    provider,
    lastSyncAt:
      row.lastSyncAt instanceof Date
        ? row.lastSyncAt.toISOString()
        : row.lastSyncAt
          ? String(row.lastSyncAt)
          : null,
    syncEnabled: Boolean(row.syncEnabled),
    ativo: Boolean(row.ativo),
    ultimoAcesso:
      row.ultimoAcesso instanceof Date ? row.ultimoAcesso.toISOString() : String(row.ultimoAcesso),
    isCurrentDevice: Boolean(currentDeviceId && row.deviceId === currentDeviceId),
  };
}

export async function listUsuarioDevicesByUid(
  uid: string,
  currentDeviceId?: string | null
): Promise<SyncedDeviceDTO[]> {
  const cleanUid = uid.trim();
  const cleanCurrent = sanitizeDeviceId(currentDeviceId);
  if (!cleanUid) return [];

  try {
    const userRows = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (userRows.length === 0) return [];
    const usuarioId = userRows[0].id;

    const rows = await db
      .select()
      .from(usuarioDispositivos)
      .where(eq(usuarioDispositivos.usuarioId, usuarioId))
      .orderBy(desc(usuarioDispositivos.lastSyncAt), desc(usuarioDispositivos.ultimoAcesso));

    return rows.map((row) => mapDeviceRowToDTO(row, cleanCurrent));
  } catch (error) {
    console.error('Database query failed in listUsuarioDevicesByUid:', error);
    throw new Error('Não foi possível carregar os dispositivos sincronizados.', { cause: error });
  }
}

export interface UpdateDeviceSyncInput {
  deviceId: string;
  deviceName?: string;
  platform?: string;
  provider?: string;
  syncEnabled?: boolean;
  lastSyncAt?: string | null;
  markSyncedNow?: boolean;
}

export async function upsertUsuarioDeviceSettings(
  uid: string,
  input: UpdateDeviceSyncInput,
  currentDeviceId?: string | null
): Promise<SyncedDeviceDTO[]> {
  const cleanUid = uid.trim();
  const targetDeviceId = sanitizeDeviceId(input.deviceId);
  const cleanCurrent = sanitizeDeviceId(currentDeviceId || targetDeviceId);
  if (!cleanUid || !targetDeviceId) {
    throw new Error('Identificador de dispositivo inválido.');
  }

  const now = new Date();
  let parsedLastSync: Date | undefined;
  if (input.markSyncedNow) {
    parsedLastSync = now;
  } else if (typeof input.lastSyncAt === 'string' && input.lastSyncAt.trim()) {
    const d = new Date(input.lastSyncAt);
    if (!Number.isNaN(d.getTime())) parsedLastSync = d;
  }

  try {
    const userRows = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (userRows.length === 0) {
      throw new Error('Usuário autenticado não encontrado.');
    }
    const usuarioId = userRows[0].id;

    const existing = await db
      .select()
      .from(usuarioDispositivos)
      .where(
        and(
          eq(usuarioDispositivos.usuarioId, usuarioId),
          eq(usuarioDispositivos.deviceId, targetDeviceId)
        )
      )
      .limit(1);

    if (existing.length === 0) {
      const platform = sanitizePlatform(input.platform);
      const provider = input.provider
        ? sanitizeProvider(input.provider)
        : platform === 'iOS'
          ? 'icloud'
          : 'google_drive';
      const deviceName = sanitizeDeviceName(input.deviceName);
      await db.insert(usuarioDispositivos).values({
        usuarioId,
        deviceId: targetDeviceId,
        deviceName,
        platform,
        provider,
        syncEnabled: input.syncEnabled !== undefined ? Boolean(input.syncEnabled) : true,
        lastSyncAt: parsedLastSync ?? null,
        ativo: true,
        ultimoAcesso: now,
      });
    } else {
      const updateFields: Partial<typeof usuarioDispositivos.$inferInsert> = {
        ultimoAcesso: now,
      };
      if (input.deviceName !== undefined) {
        updateFields.deviceName = sanitizeDeviceName(input.deviceName);
      }
      if (input.platform !== undefined) {
        updateFields.platform = sanitizePlatform(input.platform);
      }
      if (input.provider !== undefined) {
        updateFields.provider = sanitizeProvider(input.provider);
      }
      if (input.syncEnabled !== undefined) {
        updateFields.syncEnabled = Boolean(input.syncEnabled);
      }
      if (parsedLastSync) {
        updateFields.lastSyncAt = parsedLastSync;
      }

      await db
        .update(usuarioDispositivos)
        .set(updateFields)
        .where(eq(usuarioDispositivos.id, existing[0].id));
    }

    return await listUsuarioDevicesByUid(cleanUid, cleanCurrent);
  } catch (error) {
    console.error('Database query failed in upsertUsuarioDeviceSettings:', error);
    throw new Error('Não foi possível atualizar as configurações do dispositivo.', { cause: error });
  }
}

export async function removeUsuarioDeviceByUid(
  uid: string,
  targetDeviceId: string,
  currentDeviceId?: string | null
): Promise<SyncedDeviceDTO[]> {
  const cleanUid = uid.trim();
  const cleanTarget = sanitizeDeviceId(targetDeviceId);
  const cleanCurrent = sanitizeDeviceId(currentDeviceId);
  if (!cleanUid || !cleanTarget) {
    throw new Error('Dispositivo inválido.');
  }

  try {
    const userRows = await db
      .select({ id: usuarios.id, deviceId: usuarios.deviceId })
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (userRows.length === 0) return [];
    const usuarioId = userRows[0].id;

    await db
      .delete(usuarioDispositivos)
      .where(
        and(
          eq(usuarioDispositivos.usuarioId, usuarioId),
          eq(usuarioDispositivos.deviceId, cleanTarget)
        )
      );

    const remainingDevices = await listUsuarioDevicesByUid(cleanUid, cleanCurrent);
    await db
      .update(usuarios)
      .set({
        acessosCount: remainingDevices.length,
        ...(userRows[0].deviceId === cleanTarget
          ? { deviceId: remainingDevices[0]?.deviceId || '' }
          : {}),
      })
      .where(eq(usuarios.id, usuarioId));

    return remainingDevices;
  } catch (error) {
    console.error('Database query failed in removeUsuarioDeviceByUid:', error);
    throw new Error('Não foi possível remover o dispositivo.', { cause: error });
  }
}
