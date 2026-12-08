import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { usuarioDispositivos, usuarios, type Usuario } from './schema.ts';

export interface UpsertUsuarioInput {
  uid: string;
  email: string;
  nome?: string | null;
  fallbackNome?: string | null;
  deviceId?: string | null;
}

export interface AdminUsuarioRow
  extends Pick<Usuario, 'id' | 'nome' | 'email' | 'ultimoLogin' | 'deslogado'> {
  dispositivosConectados: number;
}

function sanitizeDeviceId(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().replace(/[^a-zA-Z0-9._:-]/g, '').slice(0, 100);
}

async function touchUsuarioDevice(usuarioId: number, deviceId: string, now: Date): Promise<void> {
  if (!deviceId) return;
  await db
    .insert(usuarioDispositivos)
    .values({
      usuarioId,
      deviceId,
      ativo: true,
      ultimoAcesso: now,
    })
    .onConflictDoUpdate({
      target: [usuarioDispositivos.usuarioId, usuarioDispositivos.deviceId],
      set: {
        ativo: true,
        ultimoAcesso: now,
      },
    });
}

export async function upsertUsuarioOnLogin(input: UpsertUsuarioInput): Promise<Usuario> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanUid = input.uid.trim();
  const explicitNome = typeof input.nome === 'string' ? input.nome.trim().slice(0, 120) : '';
  const fallbackNome =
    typeof input.fallbackNome === 'string' ? input.fallbackNome.trim().slice(0, 120) : '';
  const initialNome = explicitNome || fallbackNome;
  const cleanDeviceId = sanitizeDeviceId(input.deviceId);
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
            ultimoLogin: now,
            deslogado: false,
            updatedAt: now,
          })
          .onConflictDoUpdate({
            target: usuarios.uid,
            set: {
              email: normalizedEmail,
              ...(explicitNome ? { nome: explicitNome } : {}),
              ultimoLogin: now,
              deslogado: false,
            },
          })
          .returning();
        usuario = inserted[0];
      }
    }

    if (cleanDeviceId) {
      await touchUsuarioDevice(usuario.id, cleanDeviceId, now);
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

export async function markUsuarioLoggedOutByUid(uid: string, deviceId?: string | null): Promise<void> {
  const cleanUid = uid.trim();
  if (!cleanUid) return;
  const cleanDeviceId = sanitizeDeviceId(deviceId);
  const now = new Date();

  try {
    const found = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (found.length === 0) return;
    const usuarioId = found[0].id;

    if (cleanDeviceId) {
      await db
        .update(usuarioDispositivos)
        .set({ ativo: false, ultimoAcesso: now })
        .where(
          and(
            eq(usuarioDispositivos.usuarioId, usuarioId),
            eq(usuarioDispositivos.deviceId, cleanDeviceId)
          )
        );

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
        ultimoLogin: usuarios.ultimoLogin,
        deslogado: usuarios.deslogado,
        dispositivosConectados: sql<number>`count(${usuarioDispositivos.id})::int`,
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
      dispositivosConectados: Number(row.dispositivosConectados ?? 0),
    }));
  } catch (error) {
    console.error('Database query failed in listAllUsuarios:', error);
    throw new Error('Não foi possível carregar a lista de usuários.', { cause: error });
  }
}
