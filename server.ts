import 'dotenv/config';
import express from 'express';
import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isAdminEmail, requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getUniqueDevicesAccessCount,
  getUsuarioById,
  getUsuarioDataByUid,
  listAllUsuarios,
  listUsuarioDevicesByUid,
  markContaExcluidaAndDeleteUsuarioById,
  markUsuarioLoggedOutByUid,
  registerUniqueDeviceAccess,
  removeUsuarioDeviceByUid,
  saveUsuarioDataByUid,
  upsertUsuarioDeviceSettings,
  upsertUsuarioOnLogin,
} from './src/db/usuarios.ts';
import {
  deleteClienteForUser,
  getUsuarioIdByUid,
  listClientesByUserId,
  syncClientesBulkForUser,
  upsertClienteForUser,
} from './src/db/clientes.ts';
import {
  getUpcomingBrazilianHolidays,
  normalizeBrazilianUF,
} from './src/lib/brazilHolidays.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const adminUsersEvents = new EventEmitter();
adminUsersEvents.setMaxListeners(100);
const userSessionEvents = new EventEmitter();
userSessionEvents.setMaxListeners(500);

app.use(express.json({ limit: '8mb' }));

function isWhatsAppConfigured(): boolean {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  return Boolean(token && /^\d+$/.test(phoneId));
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    whatsappConfigured: isWhatsAppConfigured(),
  });
});

function readPublishedBuildVersion(): string | null {
  try {
    const versionFile = path.resolve(__dirname, 'dist', 'build-version.json');
    if (fs.existsSync(versionFile)) {
      const parsed = JSON.parse(fs.readFileSync(versionFile, 'utf8')) as { version?: string };
      if (typeof parsed?.version === 'string' && parsed.version.trim()) {
        return parsed.version.trim();
      }
    }
  } catch {
    // Ignore read errors
  }
  return null;
}

const SERVER_BUILD_VERSION = process.env.NODE_ENV === 'production' ? readPublishedBuildVersion() : null;

app.get('/api/version', (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.json({
    ok: true,
    version: SERVER_BUILD_VERSION,
  });
});

app.post('/api/access/register', async (req, res) => {
  if (!isSameOriginRequest(req)) {
    res.status(403).json({ ok: false, error: 'Origem não autorizada.' });
    return;
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
    .split(',')[0]
    .trim();
  if (!checkAccessRegisterRateLimit(clientIp)) {
    res.status(429).json({ ok: false, error: 'Muitas tentativas em sequência.' });
    return;
  }

  try {
    const rawDeviceId =
      typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 100) : '';
    const rawFingerprint =
      typeof req.body?.deviceFingerprint === 'string'
        ? req.body.deviceFingerprint.trim().slice(0, 100)
        : '';
    const rawPlatform =
      typeof req.body?.platform === 'string' ? req.body.platform.trim().slice(0, 30) : '';

    const cleanDeviceId = rawDeviceId.replace(/[^a-zA-Z0-9._:-]/g, '');
    if (cleanDeviceId.length < 8) {
      res.status(400).json({ ok: false, error: 'Identificador de dispositivo inválido.' });
      return;
    }

    const result = await registerUniqueDeviceAccess({
      deviceId: cleanDeviceId,
      deviceFingerprint: rawFingerprint,
      platform: rawPlatform,
    });

    if (result.counted) {
      adminUsersEvents.emit('changed');
    }

    res.json({
      ok: true,
      counted: result.counted,
      alreadyRegistered: result.alreadyRegistered,
      totalUniqueDevices: result.totalUniqueDevices,
    });
  } catch (error: unknown) {
    console.error('[api/access/register] failed:', error);
    const message =
      error instanceof Error ? error.message : 'Erro ao registrar dispositivo.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const email = req.user?.email;
    if (!uid || !email) {
      res.status(400).json({ ok: false, error: 'Conta sem e-mail verificado.' });
      return;
    }

    const bodyNome = typeof req.body?.nome === 'string' ? req.body.nome.trim().slice(0, 120) : '';
    const bodyDeviceId =
      typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 100) : '';
    const bodyDeviceFingerprint =
      typeof req.body?.deviceFingerprint === 'string'
        ? req.body.deviceFingerprint.trim().slice(0, 100)
        : '';
    const bodyDeviceName =
      typeof req.body?.deviceName === 'string' ? req.body.deviceName.trim().slice(0, 80) : '';
    const bodyPlatform =
      typeof req.body?.platform === 'string' ? req.body.platform.trim().slice(0, 30) : '';
    const bodyProvider =
      typeof req.body?.provider === 'string' ? req.body.provider.trim().slice(0, 30) : '';
    const tokenNome = typeof req.user?.name === 'string' ? req.user.name.trim().slice(0, 120) : '';
    const tokenPicture =
      typeof req.user?.picture === 'string' ? req.user.picture.trim().slice(0, 512) : '';
    const bodyFotoUrl =
      typeof req.body?.fotoUrl === 'string' ? req.body.fotoUrl.trim().slice(0, 512) : '';

    const usuario = await upsertUsuarioOnLogin({
      uid,
      email,
      nome: bodyNome,
      fallbackNome: tokenNome,
      fotoUrl: tokenPicture || bodyFotoUrl,
      deviceId: bodyDeviceId,
      deviceFingerprint: bodyDeviceFingerprint,
      deviceName: bodyDeviceName,
      platform: bodyPlatform,
      provider: bodyProvider,
    });
    adminUsersEvents.emit('changed');
    res.json({
      ok: true,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
        foto_url: usuario.fotoUrl || '',
        ultimo_login: usuario.ultimoLogin instanceof Date
          ? usuario.ultimoLogin.toISOString()
          : String(usuario.ultimoLogin),
      },
      isAdmin: isAdminEmail(email),
    });
  } catch (error: unknown) {
    console.error('[api/auth/sync] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao sincronizar usuário.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.post('/api/auth/logout', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }
    const bodyDeviceId =
      typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 100) : '';
    const bodyDeviceFingerprint =
      typeof req.body?.deviceFingerprint === 'string'
        ? req.body.deviceFingerprint.trim().slice(0, 100)
        : '';
    await markUsuarioLoggedOutByUid(uid, bodyDeviceId, bodyDeviceFingerprint);
    adminUsersEvents.emit('changed');
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('[api/auth/logout] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao registrar saída.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.get('/api/auth/session-stream', requireAuth, (req: AuthRequest, res) => {
  const uid = req.user?.uid;
  if (!uid) {
    res.status(401).json({ ok: false, error: 'Sessão inválida.' });
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform, must-revalidate');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  const onDeleted = (deletedUid: string) => {
    if (deletedUid !== uid) return;
    try {
      res.write(`event: account-deleted\ndata: ${JSON.stringify({ reason: 'deleted' })}\n\n`);
      res.end();
    } catch {
      // Ignore write errors on closed socket
    }
  };

  const onClientesChanged = (payload: { uid: string; originDeviceId?: string }) => {
    if (payload.uid !== uid) return;
    try {
      res.write(
        `event: clientes-changed\ndata: ${JSON.stringify({ originDeviceId: payload.originDeviceId || '' })}\n\n`
      );
    } catch {
      // Ignore write errors on closed socket
    }
  };

  const onAppDataChanged = (payload: { uid: string; originDeviceId?: string }) => {
    if (payload.uid !== uid) return;
    try {
      res.write(
        `event: appdata-changed\ndata: ${JSON.stringify({ originDeviceId: payload.originDeviceId || '' })}\n\n`
      );
    } catch {
      // Ignore write errors on closed socket
    }
  };

  const onDevicesChanged = (payload: { uid: string; originDeviceId?: string }) => {
    if (payload.uid !== uid) return;
    try {
      res.write(
        `event: devices-changed\ndata: ${JSON.stringify({ originDeviceId: payload.originDeviceId || '' })}\n\n`
      );
    } catch {
      // Ignore write errors on closed socket
    }
  };

  userSessionEvents.on('deleted', onDeleted);
  userSessionEvents.on('clientes-changed', onClientesChanged);
  userSessionEvents.on('appdata-changed', onAppDataChanged);
  userSessionEvents.on('devices-changed', onDevicesChanged);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      // Ignore write errors on closed socket
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    userSessionEvents.off('deleted', onDeleted);
    userSessionEvents.off('clientes-changed', onClientesChanged);
    userSessionEvents.off('appdata-changed', onAppDataChanged);
    userSessionEvents.off('devices-changed', onDevicesChanged);
    res.end();
  });
});

app.get('/api/auth/session-check', requireAuth, (_req: AuthRequest, res) => {
  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.json({ ok: true });
});

async function resolveAuthenticatedUserId(req: AuthRequest): Promise<number | null> {
  const uid = req.user?.uid;
  const email = req.user?.email;
  if (!uid || !email) return null;

  const existingId = await getUsuarioIdByUid(uid);
  if (existingId !== null) return existingId;

  const created = await upsertUsuarioOnLogin({
    uid,
    email,
    fallbackNome: typeof req.user?.name === 'string' ? req.user.name : '',
    fotoUrl: typeof req.user?.picture === 'string' ? req.user.picture : '',
  });
  adminUsersEvents.emit('changed');
  return created.id;
}

app.get('/api/clientes', requireAuth, async (req: AuthRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const userId = await resolveAuthenticatedUserId(req);
    if (!userId) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }
    const rows = await listClientesByUserId(userId);
    res.json({ ok: true, clientes: rows });
  } catch (error: unknown) {
    console.error('[api/clientes GET] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao carregar clientes.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.post('/api/clientes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const userId = await resolveAuthenticatedUserId(req);
    if (!uid || !userId) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }

    const rawCliente =
      req.body?.cliente && typeof req.body.cliente === 'object' ? req.body.cliente : req.body;
    if (!rawCliente || typeof rawCliente !== 'object' || Array.isArray(rawCliente)) {
      res.status(400).json({ ok: false, error: 'Dados do cliente inválidos.' });
      return;
    }

    const saved = await upsertClienteForUser(userId, rawCliente as Record<string, unknown>);
    const originDeviceId =
      typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 100) : '';
    userSessionEvents.emit('clientes-changed', { uid, originDeviceId });

    res.json({ ok: true, cliente: saved });
  } catch (error: unknown) {
    console.error('[api/clientes POST] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao salvar cliente.';
    res.status(400).json({ ok: false, error: message });
  }
});

app.post('/api/clientes/bulk', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const userId = await resolveAuthenticatedUserId(req);
    if (!uid || !userId) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }

    const mode = req.body?.mode === 'replace' ? 'replace' : 'merge';
    const rawList = Array.isArray(req.body?.clientes) ? req.body.clientes : null;
    if (!rawList) {
      res.status(400).json({ ok: false, error: 'Lista de clientes inválida.' });
      return;
    }

    const updatedList = await syncClientesBulkForUser(
      userId,
      rawList as Array<Record<string, unknown>>,
      mode
    );
    const originDeviceId =
      typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 100) : '';
    userSessionEvents.emit('clientes-changed', { uid, originDeviceId });

    res.json({ ok: true, clientes: updatedList });
  } catch (error: unknown) {
    console.error('[api/clientes/bulk POST] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao sincronizar clientes.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.put('/api/clientes/:clientKey', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const userId = await resolveAuthenticatedUserId(req);
    if (!uid || !userId) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }

    const clientKey = String(req.params.clientKey || '').trim();
    if (!clientKey) {
      res.status(400).json({ ok: false, error: 'Identificador do cliente inválido.' });
      return;
    }

    const rawCliente =
      req.body?.cliente && typeof req.body.cliente === 'object' ? req.body.cliente : req.body;
    if (!rawCliente || typeof rawCliente !== 'object' || Array.isArray(rawCliente)) {
      res.status(400).json({ ok: false, error: 'Dados do cliente inválidos.' });
      return;
    }

    const saved = await upsertClienteForUser(
      userId,
      rawCliente as Record<string, unknown>,
      clientKey
    );
    const originDeviceId =
      typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 100) : '';
    userSessionEvents.emit('clientes-changed', { uid, originDeviceId });

    res.json({ ok: true, cliente: saved });
  } catch (error: unknown) {
    console.error('[api/clientes PUT] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao atualizar cliente.';
    res.status(400).json({ ok: false, error: message });
  }
});

app.delete('/api/clientes/:clientKey', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const userId = await resolveAuthenticatedUserId(req);
    if (!uid || !userId) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }

    const clientKey = String(req.params.clientKey || '').trim();
    if (!clientKey) {
      res.status(400).json({ ok: false, error: 'Identificador do cliente inválido.' });
      return;
    }

    const deleted = await deleteClienteForUser(userId, clientKey);
    const originDeviceId =
      typeof req.query?.deviceId === 'string'
        ? req.query.deviceId.trim().slice(0, 100)
        : typeof req.body?.deviceId === 'string'
          ? req.body.deviceId.trim().slice(0, 100)
          : '';
    userSessionEvents.emit('clientes-changed', { uid, originDeviceId });

    res.json({ ok: true, deleted });
  } catch (error: unknown) {
    console.error('[api/clientes DELETE] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao excluir cliente.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.get('/api/user/data', requireAuth, async (req: AuthRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }
    const data = await getUsuarioDataByUid(uid);
    res.json({ ok: true, data });
  } catch (error: unknown) {
    console.error('[api/user/data GET] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao carregar dados.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.put('/api/user/data', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    const email = req.user?.email;
    if (!uid || !email) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }

    const payload = req.body?.data;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      res.status(400).json({ ok: false, error: 'Formato de dados inválido.' });
      return;
    }

    const { clients: _ignoredClients, ...cleanPayload } = payload as Record<string, unknown>;
    await saveUsuarioDataByUid(uid, cleanPayload);
    const originDeviceId =
      typeof req.body?.deviceId === 'string' ? req.body.deviceId.trim().slice(0, 100) : '';
    userSessionEvents.emit('appdata-changed', { uid, originDeviceId });
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('[api/user/data PUT] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao salvar dados.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.get('/api/sync/devices', requireAuth, async (req: AuthRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }
    const currentDeviceId =
      typeof req.query?.deviceId === 'string' ? req.query.deviceId.trim().slice(0, 100) : '';
    const devices = await listUsuarioDevicesByUid(uid, currentDeviceId);
    res.json({ ok: true, devices });
  } catch (error: unknown) {
    console.error('[api/sync/devices GET] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao carregar dispositivos.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.put('/api/sync/device', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }

    const targetDeviceId =
      typeof req.body?.targetDeviceId === 'string'
        ? req.body.targetDeviceId.trim().slice(0, 100)
        : typeof req.body?.deviceId === 'string'
          ? req.body.deviceId.trim().slice(0, 100)
          : '';
    const currentDeviceId =
      typeof req.body?.currentDeviceId === 'string'
        ? req.body.currentDeviceId.trim().slice(0, 100)
        : targetDeviceId;

    if (!targetDeviceId) {
      res.status(400).json({ ok: false, error: 'Identificador do dispositivo obrigatório.' });
      return;
    }

    const devices = await upsertUsuarioDeviceSettings(
      uid,
      {
        deviceId: targetDeviceId,
        deviceName: typeof req.body?.deviceName === 'string' ? req.body.deviceName : undefined,
        platform: typeof req.body?.platform === 'string' ? req.body.platform : undefined,
        provider: typeof req.body?.provider === 'string' ? req.body.provider : undefined,
        syncEnabled:
          typeof req.body?.syncEnabled === 'boolean' ? req.body.syncEnabled : undefined,
        lastSyncAt:
          typeof req.body?.lastSyncAt === 'string' ? req.body.lastSyncAt : undefined,
        markSyncedNow: Boolean(req.body?.markSyncedNow),
      },
      currentDeviceId
    );

    userSessionEvents.emit('devices-changed', { uid, originDeviceId: currentDeviceId });
    adminUsersEvents.emit('changed');
    res.json({ ok: true, devices });
  } catch (error: unknown) {
    console.error('[api/sync/device PUT] failed:', error);
    const message =
      error instanceof Error ? error.message : 'Erro ao atualizar configuração do dispositivo.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.delete('/api/sync/device/:deviceId', requireAuth, async (req: AuthRequest, res) => {
  try {
    const uid = req.user?.uid;
    if (!uid) {
      res.status(401).json({ ok: false, error: 'Sessão inválida.' });
      return;
    }
    const targetDeviceId = String(req.params.deviceId || '').trim().slice(0, 100);
    const currentDeviceId =
      typeof req.query?.currentDeviceId === 'string'
        ? req.query.currentDeviceId.trim().slice(0, 100)
        : '';

    if (!targetDeviceId) {
      res.status(400).json({ ok: false, error: 'Identificador do dispositivo inválido.' });
      return;
    }

    const devices = await removeUsuarioDeviceByUid(uid, targetDeviceId, currentDeviceId);
    userSessionEvents.emit('devices-changed', { uid, originDeviceId: currentDeviceId });
    adminUsersEvents.emit('changed');
    res.json({ ok: true, devices });
  } catch (error: unknown) {
    console.error('[api/sync/device DELETE] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao remover dispositivo.';
    res.status(500).json({ ok: false, error: message });
  }
});

function mapAdminUsuarioRow(row: Awaited<ReturnType<typeof listAllUsuarios>>[number]) {
  return {
    id: row.id,
    nome: row.nome,
    email: row.email,
    foto_url: row.fotoUrl || '',
    ultimo_login: row.ultimoLogin instanceof Date
      ? row.ultimoLogin.toISOString()
      : String(row.ultimoLogin),
    deslogado: Boolean(row.deslogado),
    dispositivos_conectados: Number(row.dispositivosConectados ?? 0),
    acessos_count: Number(row.acessosCount ?? 1),
  };
}

app.get('/api/admin/usuarios', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    const [rows, uniqueDevicesCount] = await Promise.all([
      listAllUsuarios(),
      getUniqueDevicesAccessCount(),
    ]);
    res.json({
      ok: true,
      uniqueDevicesCount,
      usuarios: rows.map(mapAdminUsuarioRow),
    });
  } catch (error: unknown) {
    console.error('[api/admin/usuarios] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao carregar usuários.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.get('/api/admin/usuarios/stream', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-store, no-transform, must-revalidate');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();
  res.write(': connected\n\n');

  const onChanged = () => {
    try {
      res.write(`event: usuarios-changed\ndata: ${JSON.stringify({ ts: Date.now() })}\n\n`);
    } catch {
      // Ignore write errors on closed socket
    }
  };

  adminUsersEvents.on('changed', onChanged);
  const heartbeat = setInterval(() => {
    try {
      res.write(': ping\n\n');
    } catch {
      // Ignore write errors on closed socket
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    adminUsersEvents.off('changed', onChanged);
    res.end();
  });
});

app.delete('/api/admin/usuarios/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  const rawId = Number(req.params.id);
  if (!Number.isInteger(rawId) || rawId <= 0) {
    res.status(400).json({ ok: false, error: 'ID de usuário inválido.' });
    return;
  }

  try {
    const target = await getUsuarioById(rawId);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Usuário não encontrado.' });
      return;
    }

    const currentEmail = String(req.user?.email || '').trim().toLowerCase();
    if (target.uid === req.user?.uid || target.email.trim().toLowerCase() === currentEmail) {
      res.status(400).json({
        ok: false,
        error: 'Você não pode excluir sua própria conta de administrador.',
      });
      return;
    }

    // 1. Delete from PostgreSQL (usuarios + cascade usuario_dispositivos) and record pre-deletion revocation
    await markContaExcluidaAndDeleteUsuarioById(target.id);

    // 2. Kick out all currently open devices for this UID and return updated Admin counts
    userSessionEvents.emit('deleted', target.uid);
    adminUsersEvents.emit('changed');

    const [rows, uniqueDevicesCount] = await Promise.all([
      listAllUsuarios(),
      getUniqueDevicesAccessCount(),
    ]);

    res.json({
      ok: true,
      deletedId: target.id,
      email: target.email,
      usuarios: rows.map(mapAdminUsuarioRow),
      uniqueDevicesCount,
    });
  } catch (error: unknown) {
    console.error('[api/admin/usuarios DELETE] failed:', error);
    const message =
      error instanceof Error ? error.message : 'Não foi possível excluir a conta do usuário.';
    res.status(500).json({ ok: false, error: message });
  }
});

const accessRateBuckets = new Map<string, number[]>();
const ACCESS_RATE_WINDOW_MS = 60_000;
const ACCESS_RATE_MAX_PER_MIN = 60;

function checkAccessRegisterRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const recent = (accessRateBuckets.get(ipKey) || []).filter(
    (ts) => now - ts < ACCESS_RATE_WINDOW_MS
  );
  if (recent.length >= ACCESS_RATE_MAX_PER_MIN) {
    accessRateBuckets.set(ipKey, recent);
    return false;
  }
  recent.push(now);
  accessRateBuckets.set(ipKey, recent);
  return true;
}

const waRateBuckets = new Map<string, number[]>();
const WA_RATE_WINDOW_MS = 60_000;
const WA_RATE_MAX_PER_MIN = 60;

function checkWhatsAppRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const recent = (waRateBuckets.get(ipKey) || []).filter((ts) => now - ts < WA_RATE_WINDOW_MS);
  if (recent.length >= WA_RATE_MAX_PER_MIN) {
    waRateBuckets.set(ipKey, recent);
    return false;
  }
  recent.push(now);
  waRateBuckets.set(ipKey, recent);
  return true;
}

function isSameOriginRequest(req: express.Request): boolean {
  const fetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (fetchSite === 'same-origin') {
    return true;
  }
  const origin = req.headers.origin;
  if (!origin) {
    return req.headers['x-requested-with'] === 'XMLHttpRequest';
  }
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
    const directHost = String(req.headers.host || '').split(',')[0].trim();
    if ((forwardedHost && originHost === forwardedHost) || (directHost && originHost === directHost)) {
      return true;
    }
    if (req.headers['x-requested-with'] === 'XMLHttpRequest' && (!fetchSite || fetchSite === 'same-site')) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function formatMetaWhatsAppError(code: number | undefined, fallbackMessage?: string): string {
  switch (code) {
    case 190:
      return 'Token da API do WhatsApp expirado ou inválido.';
    case 131030:
      return 'Número não autorizado na lista de testes da Meta.';
    case 131047:
      return 'Fora da janela de 24h do WhatsApp Business (use envio manual ou modelo aprovado).';
    case 131026:
      return 'Número não possui WhatsApp ativo ou não pôde receber a mensagem.';
    case 100:
      return 'ID do telefone ou parâmetro da API do WhatsApp inválido.';
    case 130429:
    case 80007:
      return 'Limite de envios da API do WhatsApp atingido. Tente novamente em instantes.';
    default:
      return fallbackMessage || 'Falha ao entregar mensagem pela API do WhatsApp.';
  }
}

app.get('/api/whatsapp/status', (_req, res) => {
  res.json({ configured: isWhatsAppConfigured() });
});

app.post('/api/whatsapp/send', async (req, res) => {
  if (!isSameOriginRequest(req)) {
    res.status(403).json({ ok: false, error: 'Origem não autorizada.' });
    return;
  }

  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local').split(',')[0].trim();
  if (!checkWhatsAppRateLimit(clientIp)) {
    res.status(429).json({ ok: false, error: 'Limite de envios por minuto atingido.' });
    return;
  }

  const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  if (!token || !/^\d+$/.test(phoneId)) {
    res.status(503).json({
      ok: false,
      configured: false,
      error: 'API do WhatsApp Business não configurada em Settings > Secrets.',
    });
    return;
  }

  const rawTo = req.body?.to;
  const rawMessage = req.body?.message;

  if (typeof rawTo !== 'string' || typeof rawMessage !== 'string') {
    res.status(400).json({ ok: false, error: 'Dados de envio inválidos.' });
    return;
  }

  const normalizedTo = rawTo.replace(/\D/g, '');
  const trimmedMessage = rawMessage.trim();

  if (!/^\d{10,15}$/.test(normalizedTo)) {
    res.status(400).json({ ok: false, error: 'Número de WhatsApp inválido.' });
    return;
  }
  if (!trimmedMessage || trimmedMessage.length > 4096) {
    res.status(400).json({ ok: false, error: 'Mensagem vazia ou acima do limite permitido.' });
    return;
  }

  try {
    const endpoint = `https://graph.facebook.com/v20.0/${phoneId}/messages`;
    const metaResp = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: normalizedTo,
        type: 'text',
        text: {
          preview_url: false,
          body: trimmedMessage,
        },
      }),
    });

    const data = (await metaResp.json().catch(() => ({}))) as {
      messages?: Array<{ id?: string }>;
      error?: { code?: number; message?: string };
    };

    if (!metaResp.ok) {
      const errorCode = data?.error?.code;
      console.error('[api/whatsapp/send] Meta API error status:', metaResp.status, 'code:', errorCode);
      res.status(metaResp.status >= 400 && metaResp.status < 500 ? 400 : 502).json({
        ok: false,
        configured: true,
        errorCode: errorCode || null,
        error: formatMetaWhatsAppError(errorCode, data?.error?.message),
      });
      return;
    }

    res.json({
      ok: true,
      configured: true,
      messageId: data?.messages?.[0]?.id || null,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro de conexão com o WhatsApp.';
    console.error('[api/whatsapp/send] network error:', msg);
    res.status(502).json({ ok: false, configured: true, error: 'Erro de conexão com a API do WhatsApp.' });
  }
});

// =========================================================================
// BRAZILIAN HOLIDAYS (AUTOMATIC REGION DETECTION)
// =========================================================================

interface GeoRegionCacheEntry {
  expiresAt: number;
  uf: string;
  city: string;
}

const geoRegionCache = new Map<string, GeoRegionCacheEntry>();
const GEO_CACHE_TTL_MS = 30 * 60 * 1000;
const holidayRateMap = new Map<string, { count: number; resetAt: number }>();

function checkHolidayRateLimit(ipKey: string): boolean {
  const now = Date.now();
  const entry = holidayRateMap.get(ipKey);
  if (!entry || now > entry.resetAt) {
    holidayRateMap.set(ipKey, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 40) return false;
  entry.count += 1;
  return true;
}

function isPrivateOrLocalIp(ip: string): boolean {
  const clean = ip.replace(/^::ffff:/i, '').trim();
  if (!clean) return true;
  if (clean === '127.0.0.1' || clean === '::1' || clean === 'localhost') return true;
  if (/^(10\.|192\.168\.|169\.254\.)/.test(clean)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(clean)) return true;
  if (/^(fc|fd|fe80):/i.test(clean)) return true;
  return false;
}

function getBrazilTodayISO(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fallback below
  }
  return new Date().toISOString().slice(0, 10);
}

async function fetchJsonWithTimeout(
  url: string,
  timeoutMs = 3500,
  extraHeaders?: Record<string, string>
): Promise<Record<string, unknown> | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'application/json', ...(extraHeaders || {}) },
    });
    if (!resp.ok) return null;
    const json = await resp.json();
    return json && typeof json === 'object' ? (json as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function reverseGeocodeBrazil(lat: number, lon: number): Promise<{ uf: string; city: string } | null> {
  const cacheKey = `gps:${lat.toFixed(2)},${lon.toFixed(2)}`;
  const cached = geoRegionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.uf ? { uf: cached.uf, city: cached.city } : null;
  }

  let uf = '';
  let city = '';
  let outsideBrazil = false;

  const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(String(lat))}&longitude=${encodeURIComponent(String(lon))}&localityLanguage=pt`;
  const data = await fetchJsonWithTimeout(bdcUrl, 4000);
  if (data) {
    const countryCode = typeof data.countryCode === 'string' ? data.countryCode.toUpperCase() : '';
    if (countryCode && countryCode !== 'BR') {
      outsideBrazil = true;
    } else if (countryCode === 'BR') {
      const subCode = typeof data.principalSubdivisionCode === 'string' ? data.principalSubdivisionCode : '';
      const subName = typeof data.principalSubdivision === 'string' ? data.principalSubdivision : '';
      uf = normalizeBrazilianUF(subCode) || normalizeBrazilianUF(subName);
      city =
        (typeof data.city === 'string' && data.city.trim()) ||
        (typeof data.locality === 'string' && data.locality.trim()) ||
        '';
    }
  }

  if (!outsideBrazil && (!uf || !city)) {
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(String(lat))}&lon=${encodeURIComponent(String(lon))}&zoom=10&addressdetails=1&accept-language=pt-BR`;
    const nom = await fetchJsonWithTimeout(nomUrl, 4500, {
      'User-Agent': 'GMPiscinasPro/1.0 (holiday-region-lookup)',
    });
    const addr = nom && typeof nom.address === 'object' && nom.address !== null
      ? (nom.address as Record<string, unknown>)
      : null;
    if (addr) {
      const countryCode = typeof addr.country_code === 'string' ? addr.country_code.toUpperCase() : '';
      if (countryCode && countryCode !== 'BR') {
        outsideBrazil = true;
      } else if (countryCode === 'BR') {
        const isoState = typeof addr['ISO3166-2-lvl4'] === 'string' ? addr['ISO3166-2-lvl4'] : '';
        const stateName = typeof addr.state === 'string' ? addr.state : '';
        uf = uf || normalizeBrazilianUF(isoState) || normalizeBrazilianUF(stateName);
        city =
          city ||
          (typeof addr.city === 'string' && addr.city.trim()) ||
          (typeof addr.town === 'string' && addr.town.trim()) ||
          (typeof addr.municipality === 'string' && addr.municipality.trim()) ||
          (typeof addr.village === 'string' && addr.village.trim()) ||
          '';
      }
    }
  }

  if (outsideBrazil) {
    geoRegionCache.set(cacheKey, { expiresAt: Date.now() + GEO_CACHE_TTL_MS, uf: '', city: '' });
    return null;
  }

  if (uf) {
    geoRegionCache.set(cacheKey, {
      expiresAt: Date.now() + GEO_CACHE_TTL_MS,
      uf,
      city: city.slice(0, 100),
    });
    return { uf, city: city.slice(0, 100) };
  }
  return null;
}

async function lookupBrazilRegionByIp(ip: string): Promise<{ uf: string; city: string } | null> {
  const cleanIp = ip.replace(/^::ffff:/i, '').trim();
  if (isPrivateOrLocalIp(cleanIp)) return null;

  const cacheKey = `ip:${cleanIp}`;
  const cached = geoRegionCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.uf ? { uf: cached.uf, city: cached.city } : null;
  }

  let uf = '';
  let city = '';
  let outsideBrazil = false;

  const geoJs = await fetchJsonWithTimeout(
    `https://get.geojs.io/v1/ip/geo/${encodeURIComponent(cleanIp)}.json`,
    3500
  );
  if (geoJs) {
    const countryCode = typeof geoJs.country_code === 'string' ? geoJs.country_code.toUpperCase() : '';
    if (countryCode && countryCode !== 'BR') {
      outsideBrazil = true;
    } else if (countryCode === 'BR') {
      uf = normalizeBrazilianUF(typeof geoJs.region === 'string' ? geoJs.region : '');
      city = typeof geoJs.city === 'string' ? geoJs.city.trim().slice(0, 100) : '';
    }
  }

  if (!outsideBrazil && (!uf || !city)) {
    const ipWho = await fetchJsonWithTimeout(
      `https://ipwho.is/${encodeURIComponent(cleanIp)}`,
      3500
    );
    if (ipWho && ipWho.success !== false) {
      const countryCode = typeof ipWho.country_code === 'string' ? ipWho.country_code.toUpperCase() : '';
      if (countryCode && countryCode !== 'BR') {
        outsideBrazil = true;
      } else if (countryCode === 'BR') {
        const regCode = typeof ipWho.region_code === 'string' ? ipWho.region_code : '';
        const regName = typeof ipWho.region === 'string' ? ipWho.region : '';
        uf = uf || normalizeBrazilianUF(regCode) || normalizeBrazilianUF(regName);
        city = city || (typeof ipWho.city === 'string' ? ipWho.city.trim().slice(0, 100) : '');
      }
    }
  }

  if (outsideBrazil) {
    geoRegionCache.set(cacheKey, { expiresAt: Date.now() + GEO_CACHE_TTL_MS, uf: '', city: '' });
    return null;
  }

  if (uf) {
    geoRegionCache.set(cacheKey, { expiresAt: Date.now() + GEO_CACHE_TTL_MS, uf, city });
    return { uf, city };
  }
  return null;
}

app.get('/api/feriados', async (req, res) => {
  const clientIp = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'local')
    .split(',')[0]
    .trim();
  if (!checkHolidayRateLimit(clientIp)) {
    res.status(429).json({ ok: false, error: 'Limite de consultas atingido.' });
    return;
  }

  const rawDate = typeof req.query.date === 'string' ? req.query.date.trim() : '';
  const fromDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : getBrazilTodayISO();

  const rawLat = typeof req.query.lat === 'string' ? Number(req.query.lat) : NaN;
  const rawLon = typeof req.query.lon === 'string' ? Number(req.query.lon) : NaN;
  const hasValidCoords =
    Number.isFinite(rawLat) &&
    Number.isFinite(rawLon) &&
    rawLat >= -90 &&
    rawLat <= 90 &&
    rawLon >= -180 &&
    rawLon <= 180;

  const rawUf = typeof req.query.uf === 'string' ? req.query.uf.trim().slice(0, 40) : '';
  const rawCity = typeof req.query.city === 'string' ? req.query.city.trim().slice(0, 100) : '';
  const queryUf = normalizeBrazilianUF(rawUf);

  let uf = '';
  let city = '';
  let source: 'gps' | 'query' | 'ip' | 'none' = 'none';

  if (hasValidCoords) {
    const gpsRegion = await reverseGeocodeBrazil(rawLat, rawLon);
    if (gpsRegion) {
      uf = gpsRegion.uf;
      city = gpsRegion.city;
      source = 'gps';
    }
  }

  if (!uf && queryUf) {
    uf = queryUf;
    city = rawCity;
    source = 'query';
  }

  if (!uf) {
    const ipRegion = await lookupBrazilRegionByIp(clientIp);
    if (ipRegion) {
      uf = ipRegion.uf;
      city = ipRegion.city;
      source = 'ip';
    }
  }

  const holidays = getUpcomingBrazilianHolidays({
    fromDateISO: fromDate,
    uf,
    city,
    limit: 12,
  });

  const label = uf ? (city ? `${city} - ${uf}` : uf) : '';

  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.json({
    ok: true,
    fromDate,
    region: {
      uf,
      city,
      label,
      source,
    },
    needsClientGeo: !uf || !city,
    holidays,
  });
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  app.use(
    express.static(path.resolve(__dirname, 'public'), {
      setHeaders: (res, filePath) => {
        if (/(?:\.html$|manifest\.json|service-worker\.js|apple-touch-icon|pwa-|favicon)/i.test(path.basename(filePath))) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })
  );

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('.html') || path.basename(filePath) === 'build-version.json') {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          }
        },
      })
    );
    app.get('/{*splat}', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`G.M Piscinas Pro running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
