import { jsonb, pgTable, serial, text, timestamp } from 'drizzle-orm/pg-core';

export const usuarios = pgTable('usuarios', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  nome: text('nome').notNull().default(''),
  email: text('email').notNull().unique(),
  ultimoLogin: timestamp('ultimo_login', { withTimezone: true }).notNull().defaultNow(),
  dadosApp: jsonb('dados_app').$type<Record<string, unknown> | null>(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export type Usuario = typeof usuarios.$inferSelect;
export type NewUsuario = typeof usuarios.$inferInsert;
