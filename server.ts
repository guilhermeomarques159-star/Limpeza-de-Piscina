import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '4mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    aiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    whatsappConfigured: isWhatsAppConfigured(),
  });
});

function isWhatsAppConfigured(): boolean {
  const token = (process.env.WHATSAPP_ACCESS_TOKEN || '').trim();
  const phoneId = (process.env.WHATSAPP_PHONE_NUMBER_ID || '').trim();
  return Boolean(token && /^\d+$/.test(phoneId));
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
    // Custom header requires CORS preflight, which this server intentionally does not grant cross-origin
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

    const data = await metaResp.json().catch(() => ({})) as {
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

app.post('/api/direct', async (req, res) => {
  try {
    const {
      productName,
      pitch,
      script,
      aspectRatio,
      pacing,
      ctaUrl,
      language,
    } = req.body ?? {};

    if (!pitch || typeof pitch !== 'string' || !pitch.trim()) {
      res.status(400).json({ error: 'Please provide a short product pitch before directing scenes.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Gemini API key is not configured in Settings > Secrets. You can still build and edit scenes directly with the Instant Draft builder.',
      });
      return;
    }

    const targetRatio = aspectRatio === '9:16' ? '9:16 vertical social reel' : '16:9 widescreen web hero clip';
    const targetPacing = pacing === 'snappy' ? 'fast and punchy (2.4s–3.2s per scene)' : pacing === 'cinematic' ? 'deliberate and airy (3.5s–4.8s per scene)' : 'energetic and rhythmic (2.8s–3.8s per scene)';

    const prompt = [
      `Direct a product-launch motion-graphics video teaser for: ${productName || 'the product'}.`,
      `Target format: ${targetRatio}.`,
      `Pacing: ${targetPacing}.`,
      `Write all copy in the same language as the product pitch and script${language ? ` (detected preference: ${language})` : ''}.`,
      `Product Pitch:\n${pitch.trim()}`,
      script && typeof script === 'string' && script.trim()
        ? `Voiceover / Teaser Script:\n${script.trim()}`
        : 'No full script provided — derive crisp on-screen voiceover/caption beats directly from the pitch.',
      ctaUrl ? `Closing URL / Handle: ${ctaUrl}` : '',
      '',
      'Create exactly 5 or 6 distinct scenes that flow like a real Apple/Linear/Stripe-caliber launch teaser:',
      '- Scene 1 should use template "hook" with a bold 3–6 word headline.',
      '- Include at least one "problem" or "feature_list" scene.',
      '- Include at least one "showcase" scene highlighting the real product interface with concrete UI labels (uiTitle, uiPrimaryLabel, uiPrimaryValue, uiSecondaryLabel, uiItems).',
      '- Optionally include a "metrics" scene with 3 concrete, realistic or pitch-derived highlights (value + short label — never invent fake percentages if none are implied; use crisp qualitative/numeric labels like "16:9", "1-Click", "PDF", "30s", "100%").',
      '- Final scene MUST use template "cta" with a strong action headline and short URL/handle.',
      'Keep headlines ultra-punchy (max 7 words) so they fit cleanly on both 16:9 and 9:16 frames without overflowing.',
      'Keep captions/scriptLine concise (1 short sentence per scene, ideal for subtitles).',
    ]
      .filter(Boolean)
      .join('\n\n');

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction:
          'You are an executive motion-graphics creative director specializing in SaaS, mobile app, and product-launch video teasers. Return clean, valid JSON matching the exact schema. Never use hashtags, emojis, or code syntax in headlines.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestedTheme: {
              type: Type.STRING,
              description: 'One of: aqua, obsidian, solar, swiss, emerald',
            },
            hookSummary: {
              type: Type.STRING,
              description: 'One short sentence describing the creative direction chosen.',
            },
            scenes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  template: {
                    type: Type.STRING,
                    description: 'One of: hook, problem, showcase, feature_list, metrics, cta',
                  },
                  duration: {
                    type: Type.NUMBER,
                    description: 'Duration in seconds between 2.2 and 5.5',
                  },
                  kicker: {
                    type: Type.STRING,
                    description: 'Short 1-3 word eyebrow label in plain title case',
                  },
                  headline: {
                    type: Type.STRING,
                    description: 'Bold kinetic headline, max 7 words',
                  },
                  subline: {
                    type: Type.STRING,
                    description: 'Concise supporting line, max 14 words',
                  },
                  scriptLine: {
                    type: Type.STRING,
                    description: 'Subtitle / voiceover line timed to this scene',
                  },
                  transition: {
                    type: Type.STRING,
                    description: 'One of: fade, slide_up, wipe, zoom',
                  },
                  bullets: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description: 'Up to 3 short items for feature_list or problem scenes (max 6 words each)',
                  },
                  metrics: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        value: { type: Type.STRING },
                        label: { type: Type.STRING },
                      },
                      required: ['value', 'label'],
                    },
                    description: 'Exactly 3 short metric pairs for metrics scenes',
                  },
                  uiCard: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      primaryLabel: { type: Type.STRING },
                      primaryValue: { type: Type.STRING },
                      progress: { type: Type.NUMBER },
                      rows: {
                        type: Type.ARRAY,
                        items: {
                          type: Type.OBJECT,
                          properties: {
                            label: { type: Type.STRING },
                            meta: { type: Type.STRING },
                            status: { type: Type.STRING },
                          },
                          required: ['label', 'meta', 'status'],
                        },
                      },
                    },
                  },
                },
                required: ['template', 'duration', 'kicker', 'headline', 'subline', 'scriptLine', 'transition'],
              },
            },
          },
          required: ['suggestedTheme', 'hookSummary', 'scenes'],
        },
      },
    });

    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'The model returned an empty storyboard. Please try again.' });
      return;
    }

    const parsed = JSON.parse(rawText);
    res.json(parsed);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error directing storyboard.';
    console.error('[api/direct] error:', message);
    const status = message.includes('429') || message.includes('RESOURCE_EXHAUSTED')
      ? 429
      : message.includes('403') || message.includes('PERMISSION_DENIED') || message.includes('API_KEY_INVALID')
        ? 403
        : 500;
    res.status(status).json({ error: message });
  }
});

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  // Serve public/ assets (including attached HTML product files)
  app.use(express.static(path.resolve(__dirname, 'public')));

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ReelCut Studio running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
