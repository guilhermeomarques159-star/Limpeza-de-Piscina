import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { isAdminEmail, requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  getUsuarioDataByUid,
  listAllUsuarios,
  markUsuarioLoggedOutByUid,
  saveUsuarioDataByUid,
  upsertUsuarioOnLogin,
} from './src/db/usuarios.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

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
    const tokenNome = typeof req.user?.name === 'string' ? req.user.name.trim().slice(0, 120) : '';

    const usuario = await upsertUsuarioOnLogin({
      uid,
      email,
      nome: bodyNome,
      fallbackNome: tokenNome,
      deviceId: bodyDeviceId,
    });
    res.json({
      ok: true,
      usuario: {
        id: usuario.id,
        nome: usuario.nome,
        email: usuario.email,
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
    await markUsuarioLoggedOutByUid(uid, bodyDeviceId);
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('[api/auth/logout] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao registrar saída.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.get('/api/user/data', requireAuth, async (req: AuthRequest, res) => {
  try {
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

    await saveUsuarioDataByUid(uid, payload as Record<string, unknown>);
    res.json({ ok: true });
  } catch (error: unknown) {
    console.error('[api/user/data PUT] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao salvar dados.';
    res.status(500).json({ ok: false, error: message });
  }
});

app.get('/api/admin/usuarios', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const rows = await listAllUsuarios();
    res.json({
      ok: true,
      usuarios: rows.map((row) => ({
        id: row.id,
        nome: row.nome,
        email: row.email,
        ultimo_login: row.ultimoLogin instanceof Date
          ? row.ultimoLogin.toISOString()
          : String(row.ultimoLogin),
        deslogado: Boolean(row.deslogado),
        dispositivos_conectados: Number(row.dispositivosConectados ?? 0),
      })),
    });
  } catch (error: unknown) {
    console.error('[api/admin/usuarios] failed:', error);
    const message = error instanceof Error ? error.message : 'Erro ao carregar usuários.';
    res.status(500).json({ ok: false, error: message });
  }
});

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
