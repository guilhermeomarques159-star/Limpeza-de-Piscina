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

export async function listAllUsuarios(): Promise<Usuario[]> {
  try {
    return await db
      .select()
      .from(usuarios)
      .orderBy(desc(usuarios.ultimoLogin));
  } catch (error) {
    console.error('Database query failed in listAllUsuarios:', error);
    throw new Error('Não foi possível carregar a lista de usuários.', { cause: error });
  }
}
