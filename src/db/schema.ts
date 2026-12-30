import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const usuarios = pgTable('usuarios', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  nome: text('nome').notNull().default(''),
  email: text('email').notNull().unique(),
  fotoUrl: text('foto_url').notNull().default(''),
  deviceId: text('device_id').notNull().default(''),
  deviceFingerprint: text('device_fingerprint').notNull().default(''),
  acessosCount: integer('acessos_count').notNull().default(1),
  ultimoLogin: timestamp('ultimo_login', { withTimezone: true }).notNull().defaultNow(),
  deslogado: boolean('deslogado').notNull().default(false),
  ultimoLogout: timestamp('ultimo_logout', { withTimezone: true }),
  dadosApp: jsonb('dados_app').$type<Record<string, unknown> | null>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const usuarioDispositivos = pgTable(
  'usuario_dispositivos',
  {
    id: serial('id').primaryKey(),
    usuarioId: integer('usuario_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    deviceId: text('device_id').notNull(),
    deviceFingerprint: text('device_fingerprint').notNull().default(''),
    deviceName: text('device_name').notNull().default(''),
    platform: text('platform').notNull().default('Web'),
    provider: text('provider').notNull().default('cloud'),
    lastSyncAt: timestamp('last_sync_at', { withTimezone: true }),
    syncEnabled: boolean('sync_enabled').notNull().default(false),
    ativo: boolean('ativo').notNull().default(true),
    ultimoAcesso: timestamp('ultimo_acesso', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('usuario_dispositivos_usuario_device_idx').on(table.usuarioId, table.deviceId),
    uniqueIndex('usuario_dispositivos_usuario_fp_idx')
      .on(table.usuarioId, table.deviceFingerprint)
      .where(sql`device_fingerprint <> ''`),
  ]
);

export const acessosDispositivos = pgTable(
  'acessos_dispositivos',
  {
    id: serial('id').primaryKey(),
    deviceId: text('device_id').notNull().unique(),
    deviceFingerprint: text('device_fingerprint').notNull().default(''),
    platform: text('platform').notNull().default('Web'),
    firstUserId: integer('first_user_id').references(() => usuarios.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    lastSeenAt: timestamp('last_seen_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('acessos_dispositivos_fp_idx').on(table.deviceFingerprint)]
);

export const clientes = pgTable(
  'clientes',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => usuarios.id, { onDelete: 'cascade' }),
    clientKey: text('client_key').notNull(),
    nome: text('nome').notNull(),
    telefone: text('telefone').notNull().default(''),
    email: text('email').notNull().default(''),
    valorMensal: doublePrecision('valor_mensal').notNull().default(0),
    vencimento: text('vencimento').notNull().default(''),
    vencimentoInicial: text('vencimento_inicial').notNull().default(''),
    dataCadastro: text('data_cadastro').notNull().default(''),
    lembretesWhatsapp: boolean('lembretes_whatsapp').notNull().default(false),
    roteiro: text('roteiro').notNull().default(''),
    observacoes: text('observacoes').notNull().default(''),
    pagamentos: jsonb('pagamentos').$type<Array<Record<string, unknown>>>().notNull().default([]),
    paymentCooldownClearedAt: doublePrecision('payment_cooldown_cleared_at'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('clientes_user_client_key_idx').on(table.userId, table.clientKey),
    index('clientes_user_id_idx').on(table.userId),
  ]
);

export const contasExcluidas = pgTable('contas_excluidas', {
  uid: text('uid').primaryKey(),
  email: text('email').notNull(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Usuario = typeof usuarios.$inferSelect;
export type NewUsuario = typeof usuarios.$inferInsert;
export type UsuarioDispositivo = typeof usuarioDispositivos.$inferSelect;
export type AcessoDispositivo = typeof acessosDispositivos.$inferSelect;
export type Cliente = typeof clientes.$inferSelect;
export type NewCliente = typeof clientes.$inferInsert;
export type ContaExcluida = typeof contasExcluidas.$inferSelect;
