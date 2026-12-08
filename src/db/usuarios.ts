import { desc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { usuarios, type Usuario } from './schema.ts';

export interface UpsertUsuarioInput {
  uid: string;
  email: string;
  nome?: string | null;
}

export async function upsertUsuarioOnLogin(input: UpsertUsuarioInput): Promise<Usuario> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanUid = input.uid.trim();
  const cleanNome = typeof input.nome === 'string' ? input.nome.trim().slice(0, 120) : '';
  const now = new Date();

  try {
    const existingByUid = await db
      .select()
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);

    if (existingByUid.length > 0) {
      const current = existingByUid[0];
      const nextNome = cleanNome || current.nome;
      const updated = await db
        .update(usuarios)
        .set({
          email: normalizedEmail,
          nome: nextNome,
          ultimoLogin: now,
        })
        .where(eq(usuarios.id, current.id))
        .returning();
      return updated[0];
    }

    const existingByEmail = await db
      .select()
      .from(usuarios)
      .where(eq(usuarios.email, normalizedEmail))
      .limit(1);

    if (existingByEmail.length > 0) {
      const current = existingByEmail[0];
      const nextNome = cleanNome || current.nome;
      const updated = await db
        .update(usuarios)
        .set({
          uid: cleanUid,
          nome: nextNome,
          ultimoLogin: now,
        })
        .where(eq(usuarios.id, current.id))
        .returning();
      return updated[0];
    }

    const inserted = await db
      .insert(usuarios)
      .values({
        uid: cleanUid,
        email: normalizedEmail,
        nome: cleanNome,
        ultimoLogin: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: usuarios.uid,
        set: {
          email: normalizedEmail,
          ...(cleanNome ? { nome: cleanNome } : {}),
          ultimoLogin: now,
        },
      })
      .returning();

    return inserted[0];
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

export async function listAllUsuarios(): Promise<Pick<Usuario, 'id' | 'nome' | 'email' | 'ultimoLogin'>[]> {
  try {
    return await db
      .select({
        id: usuarios.id,
        nome: usuarios.nome,
        email: usuarios.email,
        ultimoLogin: usuarios.ultimoLogin,
      })
      .from(usuarios)
      .orderBy(desc(usuarios.ultimoLogin));
  } catch (error) {
    console.error('Database query failed in listAllUsuarios:', error);
    throw new Error('Não foi possível carregar a lista de usuários.', { cause: error });
  }
}
