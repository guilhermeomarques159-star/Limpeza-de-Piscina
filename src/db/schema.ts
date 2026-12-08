import {
  boolean,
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
    ativo: boolean('ativo').notNull().default(true),
    ultimoAcesso: timestamp('ultimo_acesso', { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('usuario_dispositivos_usuario_device_idx').on(table.usuarioId, table.deviceId),
  ]
);

export type Usuario = typeof usuarios.$inferSelect;
export type NewUsuario = typeof usuarios.$inferInsert;
export type UsuarioDispositivo = typeof usuarioDispositivos.$inferSelect;
