import { and, asc, eq } from 'drizzle-orm';
import { db } from './index.ts';
import { clientes, usuarios, type Cliente } from './schema.ts';

export interface AppClientDTO {
  id: string;
  dbId?: number;
  name: string;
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
  updatedAt?: string;
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizeClientKey(raw: unknown): string {
  const s = clampString(raw, 120).replace(/[^a-zA-Z0-9._:-]/g, '');
  if (s) return s;
  return `cli_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeDateStr(raw: unknown, fallback = ''): string {
  const s = clampString(raw, 20);
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return fallback;
}

function sanitizePayments(raw: unknown): Array<Record<string, unknown>> {
  if (!Array.isArray(raw)) return [];
  const out: Array<Record<string, unknown>> = [];
  for (const item of raw.slice(-500)) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    const clean: Record<string, unknown> = {
      id: clampString(obj.id, 80) || `pay_${Date.now()}`,
      date: sanitizeDateStr(obj.date, ''),
      amount: Number.isFinite(Number(obj.amount)) ? Math.max(0, Number(obj.amount)) : 0,
      method: clampString(obj.method, 60) || 'Pix',
      status: clampString(obj.status, 40) || 'Pago',
    };
    if (typeof obj.recordedAt === 'number' && Number.isFinite(obj.recordedAt)) {
      clean.recordedAt = obj.recordedAt;
    }
    if (typeof obj.previousDueDate === 'string' && obj.previousDueDate) {
      clean.previousDueDate = sanitizeDateStr(obj.previousDueDate, '');
    }
    out.push(clean);
  }
  return out;
}

function sanitizeClientPayload(raw: Record<string, unknown>, overrideKey?: string) {
  const clientKey = overrideKey ? sanitizeClientKey(overrideKey) : sanitizeClientKey(raw.id);
  const nome = clampString(raw.name ?? raw.nome, 200);
  const telefone = clampString(raw.whatsapp ?? raw.telefone, 40);
  const email = clampString(raw.email, 160).toLowerCase();
  const rawVal = Number(raw.monthlyValue ?? raw.valorMensal ?? 0);
  const valorMensal = Number.isFinite(rawVal) && rawVal >= 0 ? Math.round(rawVal * 100) / 100 : 0;
  const vencimento = sanitizeDateStr(raw.dueDate ?? raw.vencimento, '');
  const vencimentoInicial = sanitizeDateStr(
    raw.initialDueDate ?? raw.vencimentoInicial ?? vencimento,
    vencimento
  );
  const dataCadastro = sanitizeDateStr(
    raw.registeredAt ?? raw.dataCadastro ?? vencimentoInicial,
    vencimentoInicial
  );
  const lembretesWhatsapp = Boolean(raw.whatsappReminders ?? raw.lembretesWhatsapp);
  const roteiro = clampString(raw.notes ?? raw.roteiro, 1500);
  const observacoes = clampString(raw.observations ?? raw.observacoes, 3000);
  const pagamentos = sanitizePayments(raw.payments ?? raw.pagamentos);
  const cooldownRaw = raw.paymentCooldownClearedAt;
  const paymentCooldownClearedAt =
    typeof cooldownRaw === 'number' && Number.isFinite(cooldownRaw) && cooldownRaw > 0
      ? cooldownRaw
      : null;

  let clientUpdatedAt: Date | null = null;
  if (typeof raw.updatedAt === 'string' && raw.updatedAt.trim()) {
    const parsed = new Date(raw.updatedAt);
    if (!Number.isNaN(parsed.getTime()) && parsed.getTime() <= Date.now() + 60_000) {
      clientUpdatedAt = parsed;
    }
  }

  return {
    clientKey,
    nome,
    telefone,
    email,
    valorMensal,
    vencimento,
    vencimentoInicial,
    dataCadastro,
    lembretesWhatsapp,
    roteiro,
    observacoes,
    pagamentos,
    paymentCooldownClearedAt,
    clientUpdatedAt,
  };
}

export function mapClienteRowToDTO(row: Cliente): AppClientDTO {
  const dto: AppClientDTO = {
    id: row.clientKey,
    dbId: row.id,
    name: row.nome,
    whatsapp: row.telefone || '',
    email: row.email || '',
    monthlyValue: Number(row.valorMensal || 0),
    dueDate: row.vencimento || '',
    initialDueDate: row.vencimentoInicial || row.vencimento || '',
    registeredAt: row.dataCadastro || row.vencimentoInicial || row.vencimento || '',
    whatsappReminders: Boolean(row.lembretesWhatsapp),
    notes: row.roteiro || '',
    observations: row.observacoes || '',
    payments: Array.isArray(row.pagamentos) ? row.pagamentos : [],
    createdAt: row.createdAt instanceof Date ? row.createdAt.toISOString() : String(row.createdAt),
    updatedAt: row.updatedAt instanceof Date ? row.updatedAt.toISOString() : String(row.updatedAt),
  };
  if (
    typeof row.paymentCooldownClearedAt === 'number' &&
    Number.isFinite(row.paymentCooldownClearedAt) &&
    row.paymentCooldownClearedAt > 0
  ) {
    dto.paymentCooldownClearedAt = row.paymentCooldownClearedAt;
  }
  return dto;
}

export async function getUsuarioIdByUid(uid: string): Promise<number | null> {
  const cleanUid = uid.trim();
  if (!cleanUid) return null;
  try {
    const rows = await db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(eq(usuarios.uid, cleanUid))
      .limit(1);
    return rows[0]?.id ?? null;
  } catch (error) {
    console.error('Database query failed in getUsuarioIdByUid:', error);
    throw new Error('Não foi possível identificar a conta autenticada.', { cause: error });
  }
}

export async function listClientesByUserId(userId: number): Promise<AppClientDTO[]> {
  try {
    const rows = await db
      .select()
      .from(clientes)
      .where(eq(clientes.userId, userId))
      .orderBy(asc(clientes.createdAt), asc(clientes.id));

    return rows.map(mapClienteRowToDTO);
  } catch (error) {
    console.error('Database query failed in listClientesByUserId:', error);
    throw new Error('Não foi possível carregar os clientes da nuvem.', { cause: error });
  }
}

export async function upsertClienteForUser(
  userId: number,
  rawClient: Record<string, unknown>,
  overrideKey?: string
): Promise<AppClientDTO> {
  const clean = sanitizeClientPayload(rawClient, overrideKey);
  if (!clean.nome) {
    throw new Error('O nome do cliente é obrigatório.');
  }
  const now = new Date();
  const effectiveUpdatedAt = clean.clientUpdatedAt || now;

  try {
    const rows = await db
      .insert(clientes)
      .values({
        userId,
        clientKey: clean.clientKey,
        nome: clean.nome,
        telefone: clean.telefone,
        email: clean.email,
        valorMensal: clean.valorMensal,
        vencimento: clean.vencimento,
        vencimentoInicial: clean.vencimentoInicial,
        dataCadastro: clean.dataCadastro,
        lembretesWhatsapp: clean.lembretesWhatsapp,
        roteiro: clean.roteiro,
        observacoes: clean.observacoes,
        pagamentos: clean.pagamentos,
        paymentCooldownClearedAt: clean.paymentCooldownClearedAt,
        createdAt: now,
        updatedAt: effectiveUpdatedAt,
      })
      .onConflictDoUpdate({
        target: [clientes.userId, clientes.clientKey],
        set: {
          nome: clean.nome,
          telefone: clean.telefone,
          email: clean.email,
          valorMensal: clean.valorMensal,
          vencimento: clean.vencimento,
          vencimentoInicial: clean.vencimentoInicial,
          dataCadastro: clean.dataCadastro,
          lembretesWhatsapp: clean.lembretesWhatsapp,
          roteiro: clean.roteiro,
          observacoes: clean.observacoes,
          pagamentos: clean.pagamentos,
          paymentCooldownClearedAt: clean.paymentCooldownClearedAt,
          updatedAt: effectiveUpdatedAt,
        },
      })
      .returning();

    return mapClienteRowToDTO(rows[0]);
  } catch (error) {
    console.error('Database query failed in upsertClienteForUser:', error);
    throw new Error('Não foi possível salvar o cliente na nuvem.', { cause: error });
  }
}

export async function deleteClienteForUser(
  userId: number,
  rawClientKey: string
): Promise<boolean> {
  const cleanKey = clampString(rawClientKey, 120).replace(/[^a-zA-Z0-9._:-]/g, '');
  if (!cleanKey) return false;
  try {
    const deleted = await db
      .delete(clientes)
      .where(and(eq(clientes.userId, userId), eq(clientes.clientKey, cleanKey)))
      .returning({ id: clientes.id });

    return deleted.length > 0;
  } catch (error) {
    console.error('Database query failed in deleteClienteForUser:', error);
    throw new Error('Não foi possível excluir o cliente da nuvem.', { cause: error });
  }
}

export async function syncClientesBulkForUser(
  userId: number,
  rawList: Array<Record<string, unknown>>,
  mode: 'replace' | 'merge'
): Promise<AppClientDTO[]> {
  const sanitized = rawList
    .filter((item) => item && typeof item === 'object' && !Array.isArray(item))
    .map((item) => sanitizeClientPayload(item))
    .filter((item) => Boolean(item.nome));

  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      if (mode === 'replace') {
        await tx.delete(clientes).where(eq(clientes.userId, userId));
      }

      for (const clean of sanitized) {
        const effectiveUpdatedAt = clean.clientUpdatedAt || now;
        await tx
          .insert(clientes)
          .values({
            userId,
            clientKey: clean.clientKey,
            nome: clean.nome,
            telefone: clean.telefone,
            email: clean.email,
            valorMensal: clean.valorMensal,
            vencimento: clean.vencimento,
            vencimentoInicial: clean.vencimentoInicial,
            dataCadastro: clean.dataCadastro,
            lembretesWhatsapp: clean.lembretesWhatsapp,
            roteiro: clean.roteiro,
            observacoes: clean.observacoes,
            pagamentos: clean.pagamentos,
            paymentCooldownClearedAt: clean.paymentCooldownClearedAt,
            createdAt: now,
            updatedAt: effectiveUpdatedAt,
          })
          .onConflictDoUpdate({
            target: [clientes.userId, clientes.clientKey],
            set: {
              nome: clean.nome,
              telefone: clean.telefone,
              email: clean.email,
              valorMensal: clean.valorMensal,
              vencimento: clean.vencimento,
              vencimentoInicial: clean.vencimentoInicial,
              dataCadastro: clean.dataCadastro,
              lembretesWhatsapp: clean.lembretesWhatsapp,
              roteiro: clean.roteiro,
              observacoes: clean.observacoes,
              pagamentos: clean.pagamentos,
              paymentCooldownClearedAt: clean.paymentCooldownClearedAt,
              updatedAt: effectiveUpdatedAt,
            },
          });
      }
    });

    return await listClientesByUserId(userId);
  } catch (error) {
    console.error('Database query failed in syncClientesBulkForUser:', error);
    throw new Error('Não foi possível sincronizar os clientes na nuvem.', { cause: error });
  }
}
