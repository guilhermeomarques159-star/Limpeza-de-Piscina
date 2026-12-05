import type { BriefPreset, PacingId, Scene, SceneTemplate, TransitionType } from '../types';

export const ATTACHED_APP_PATH = '/assets/aistudio/piscinapro_gest_o_para_piscineiros_b1a8ddcf.html';

export const BRIEF_PRESETS: BriefPreset[] = [
  {
    id: 'gm-piscinas-pro',
    label: 'G.M Piscinas Pro',
    tag: 'Attached HTML app',
    productName: 'G.M Piscinas Pro',
    ctaUrl: 'gmpiscinaspro.app',
    themeId: 'aqua',
    recommendedRatio: '9:16',
    pitch:
      'G.M Piscinas Pro é o aplicativo de gestão feito sob medida para piscineiros e empresas de manutenção de piscinas. Acompanhe a previsão mensal em tempo real, gerencie vencimentos de clientes, dispare lembretes de cobrança pelo WhatsApp em 1 clique e gere pedidos profissionais de produtos químicos em PDF com o logotipo da sua empresa.',
    script:
      'Cansado de perder o controle das mensalidades das piscinas?\nCadernos, planilhas soltas e cobranças esquecidas ficam no passado.\nConheça o G.M Piscinas Pro: seu painel completo na palma da mão.\nVeja a previsão mensal, quem está em dia e dispare lembretes no WhatsApp em 1 clique.\nMonte pedidos de pacotes, garrafas, baldes e materiais e envie o PDF pronto com sua marca.\nMais cuidado com piscinas. Mais controle da sua empresa.',
    scenes: [
      {
        id: 'gm-1',
        template: 'hook',
        duration: 3.0,
        kicker: 'Lançamento',
        headline: 'Mais cuidado com piscinas. Mais controle.',
        subline: 'Gestão completa para piscineiros na palma da mão.',
        scriptLine: 'Conheça o G.M Piscinas Pro: seu painel completo na palma da mão.',
        transition: 'zoom',
      },
      {
        id: 'gm-2',
        template: 'problem',
        duration: 3.0,
        kicker: 'Antes do Pro',
        headline: 'Chega de cobranças esquecidas.',
        subline: 'Deixe cadernos e mensagens perdidas no passado.',
        scriptLine: 'Cansado de perder o controle das mensalidades das piscinas?',
        transition: 'slide_up',
        bullets: [
          'Mensalidades anotadas no papel',
          'Atrasos descobertos tarde demais',
          'Pedidos de produtos sem padrão',
        ],
      },
      {
        id: 'gm-3',
        template: 'showcase',
        duration: 4.0,
        kicker: 'Painel em tempo real',
        headline: 'Sua previsão mensal, clara.',
        subline: 'Acompanhe recebimentos, clientes em dia e atrasos em segundos.',
        scriptLine: 'Veja a previsão mensal, quem está em dia e controle vencimentos automaticamente.',
        transition: 'wipe',
        uiCard: {
          title: 'G.M Piscinas Pro',
          primaryLabel: 'Previsão Mensal',
          primaryValue: 'R$ 8.450,00',
          progress: 78,
          rows: [
            { label: 'Residência Costa Azul', meta: 'R$ 380,00 · Venc. 10/12', status: 'Em dia' },
            { label: 'Condomínio Maré Alta', meta: 'R$ 950,00 · Venc. 04/12', status: 'Hoje' },
            { label: 'Clube Solar Sul', meta: 'R$ 620,00 · 2d em atraso', status: 'Cobrar' },
          ],
        },
      },
      {
        id: 'gm-4',
        template: 'feature_list',
        duration: 3.5,
        kicker: 'Rotina simplificada',
        headline: 'Tudo o que o piscineiro usa.',
        subline: 'Do lembrete no WhatsApp ao PDF profissional com seu logotipo.',
        scriptLine: 'Dispare lembretes no WhatsApp em 1 clique e gere pedidos em PDF com sua marca.',
        transition: 'slide_up',
        bullets: [
          'Lembretes automáticos no WhatsApp',
          'Pedidos em PDF: Pacotes, Garrafas e Baldes',
          'Modo Claro, Escuro e marca personalizada',
        ],
      },
      {
        id: 'gm-5',
        template: 'metrics',
        duration: 3.0,
        kicker: 'Feito para agilidade',
        headline: 'Rápido no campo. Seguro.',
        subline: 'Funciona direto no celular, pronto para o dia a dia.',
        scriptLine: 'Organize clientes, cobranças e estoque sem complicação.',
        transition: 'fade',
        metrics: [
          { value: '1-Clique', label: 'Cobrança WhatsApp' },
          { value: 'PDF', label: 'Pedido com logo' },
          { value: '4 Abas', label: 'Painel intuitivo' },
        ],
      },
      {
        id: 'gm-6',
        template: 'cta',
        duration: 3.5,
        kicker: 'Comece hoje',
        headline: 'G.M Piscinas Pro',
        subline: 'Água cristalina todos os dias. Recebimentos sempre em dia.',
        scriptLine: 'Mais cuidado com piscinas. Mais controle da sua empresa.',
        transition: 'zoom',
      },
    ],
  },
  {
    id: 'northstar-ledger',
    label: 'Northstar Ledger',
    tag: 'B2B SaaS · 16:9',
    productName: 'Northstar Ledger',
    ctaUrl: 'northstarledger.io',
    themeId: 'obsidian',
    recommendedRatio: '16:9',
    pitch:
      'Northstar Ledger automates month-end invoice reconciliation for modern finance teams. Connect bank feeds, match multi-currency receipts automatically, and close your books in hours instead of weeks.',
    script:
      'Month-end close shouldn’t stall your entire finance team.\nSpreadsheets break when volume doubles.\nMeet Northstar Ledger — live reconciliation built for speed.\nEvery payout, receipt, and tax line matches automatically across 40 currencies.\nClose your books in a single afternoon.\nStart free at northstarledger.io.',
    scenes: [
      {
        id: 'ns-1',
        template: 'hook',
        duration: 3.0,
        kicker: 'Introducing',
        headline: 'Close your books before dinner.',
        subline: 'Automated reconciliation for high-velocity finance teams.',
        scriptLine: 'Month-end close shouldn’t stall your entire finance team.',
        transition: 'zoom',
      },
      {
        id: 'ns-2',
        template: 'showcase',
        duration: 3.8,
        kicker: 'Live matching',
        headline: 'Every ledger line verified.',
        subline: 'Multi-currency payouts matched against invoices in real time.',
        scriptLine: 'Every payout, receipt, and tax line matches automatically across 40 currencies.',
        transition: 'wipe',
        uiCard: {
          title: 'Northstar · Q4 Close',
          primaryLabel: 'Reconciled Volume',
          primaryValue: '$1,428,900',
          progress: 94,
          rows: [
            { label: 'Stripe EU Settlement', meta: '€84,210 · Auto-matched', status: 'Verified' },
            { label: 'AWS Cloud Services', meta: '$12,480 · Receipt linked', status: 'Verified' },
            { label: 'Payroll Batch #19', meta: '$164,000 · Pending sign-off', status: 'Review' },
          ],
        },
      },
      {
        id: 'ns-3',
        template: 'feature_list',
        duration: 3.2,
        kicker: 'Built for control',
        headline: 'Zero spreadsheet gymnastics.',
        subline: 'Full audit trail from bank feed to signed PDF report.',
        scriptLine: 'Spreadsheets break when volume doubles. Northstar keeps every trail intact.',
        transition: 'slide_up',
        bullets: [
          'Direct bank and ERP sync',
          'Anomaly flags before payout',
          'One-click auditor packet export',
        ],
      },
      {
        id: 'ns-4',
        template: 'metrics',
        duration: 2.8,
        kicker: 'Engineered for scale',
        headline: 'Speed without blind spots.',
        subline: 'Designed for lean controllers and global entities.',
        scriptLine: 'Close your books in a single afternoon.',
        transition: 'fade',
        metrics: [
          { value: '40+', label: 'Currencies' },
          { value: '4 hrs', label: 'Typical close' },
          { value: '100%', label: 'Audit trace' },
        ],
      },
      {
        id: 'ns-5',
        template: 'cta',
        duration: 3.2,
        kicker: 'Now available',
        headline: 'Northstar Ledger',
        subline: 'Bring calm, continuous accounting to your team.',
        scriptLine: 'Start free at northstarledger.io.',
        transition: 'fade',
      },
    ],
  },
  {
    id: 'kova-lamp',
    label: 'Kova Arc Lamp',
    tag: 'Hardware · 16:9',
    productName: 'Kova Arc',
    ctaUrl: 'kovastudio.co',
    themeId: 'solar',
    recommendedRatio: '16:9',
    pitch:
      'Kova Arc is a milled-aluminum architectural desk lamp with daylight-synced color temperature, glare-free asymmetric optics, and a machined brass dimmer dial built for deep focus.',
    script:
      'Your desk light shapes how long you stay in flow.\nHarsh overhead glare drains focus by noon.\nMeet Kova Arc — solid anodized aluminum and asymmetric studio optics.\nWarm amber at dusk. Crisp daylight at dawn. One silent brass dial.\nPre-order Edition 01 today.',
    scenes: [
      {
        id: 'kv-1',
        template: 'hook',
        duration: 3.2,
        kicker: 'Edition 01',
        headline: 'Light carved for deep focus.',
        subline: 'Architectural desk lighting with zero screen glare.',
        scriptLine: 'Your desk light shapes how long you stay in flow.',
        transition: 'fade',
      },
      {
        id: 'kv-2',
        template: 'feature_list',
        duration: 3.5,
        kicker: 'Craftsmanship',
        headline: 'Solid aluminum. Silent brass.',
        subline: 'Balanced counterweights and precision optical diffusion.',
        scriptLine: 'Meet Kova Arc — solid anodized aluminum and asymmetric studio optics.',
        transition: 'slide_up',
        bullets: [
          'Asymmetric zero-glare lens beam',
          '2700K to 5600K circadian drift',
          'Knurled solid brass rotary dimmer',
        ],
      },
      {
        id: 'kv-3',
        template: 'metrics',
        duration: 3.0,
        kicker: 'Optical spec',
        headline: 'True studio color fidelity.',
        subline: 'Built for designers, writers, and late-night makers.',
        scriptLine: 'Warm amber at dusk. Crisp daylight at dawn. One silent brass dial.',
        transition: 'wipe',
        metrics: [
          { value: 'CRI 98', label: 'Color accuracy' },
          { value: '1200 lx', label: 'Peak desk output' },
          { value: '50k hrs', label: 'Rated LED life' },
        ],
      },
      {
        id: 'kv-4',
        template: 'cta',
        duration: 3.3,
        kicker: 'Pre-order open',
        headline: 'Kova Arc',
        subline: 'Ships worldwide this spring.',
        scriptLine: 'Pre-order Edition 01 today at kovastudio.co.',
        transition: 'zoom',
      },
    ],
  },
];

export function formatTimecode(seconds: number): string {
  const safe = Math.max(0, seconds);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export function getTotalDuration(scenes: Scene[]): number {
  return scenes.reduce((sum, s) => sum + Math.max(1, Number(s.duration) || 3), 0);
}

export function getSceneBounds(scenes: Scene[]): Array<{ scene: Scene; start: number; end: number; index: number }> {
  let cursor = 0;
  return scenes.map((scene, index) => {
    const dur = Math.max(1, Number(scene.duration) || 3);
    const start = cursor;
    const end = cursor + dur;
    cursor = end;
    return { scene, start, end, index };
  });
}

function formatSrtTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const ms = Math.round((safe - Math.floor(safe)) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export function buildSrtContent(scenes: Scene[]): string {
  const bounds = getSceneBounds(scenes);
  return bounds
    .map(({ scene, start, end, index }) => {
      const line = (scene.scriptLine || scene.headline).trim();
      return `${index + 1}\n${formatSrtTime(start)} --> ${formatSrtTime(end)}\n${line}\n`;
    })
    .join('\n');
}

export function buildLocalDraftScenes(params: {
  productName: string;
  pitch: string;
  script: string;
  pacing: PacingId;
}): Scene[] {
  const name = params.productName.trim() || 'Your Product';
  const baseDur = params.pacing === 'snappy' ? 2.6 : params.pacing === 'cinematic' ? 4.0 : 3.2;

  const rawLines = (params.script.trim() || params.pitch.trim())
    .split(/[\n]+|(?<=[.!?])\s+/)
    .map((l) => l.trim())
    .filter((l) => l.length > 3);

  const pitchSentences = params.pitch
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const clampWords = (text: string, maxWords: number) => {
    const words = text.replace(/\s+/g, ' ').trim().split(' ');
    if (words.length <= maxWords) return text.trim();
    return words.slice(0, maxWords).join(' ').replace(/[,:;]$/, '') + '.';
  };

  const line0 = rawLines[0] || `Introducing ${name}.`;
  const line1 = rawLines[1] || pitchSentences[0] || 'Built to replace manual busywork.';
  const line2 = rawLines[2] || pitchSentences[1] || 'Everything connected in one clear workspace.';
  const line3 = rawLines[3] || 'Fast setup, zero clutter, ready on day one.';
  const line4 = rawLines[rawLines.length - 1] || `Try ${name} today.`;

  const bullets = rawLines.slice(1, 4).map((l) => clampWords(l, 6));
  while (bullets.length < 3) {
    bullets.push(['Instant setup', 'Real-time overview', 'Export-ready output'][bullets.length]);
  }

  const mkId = (i: number) => `draft_${Date.now()}_${i}`;

  const scenes: Scene[] = [
    {
      id: mkId(1),
      template: 'hook' as SceneTemplate,
      duration: baseDur,
      kicker: 'Launch',
      headline: clampWords(line0, 6),
      subline: clampWords(pitchSentences[0] || line1, 12),
      scriptLine: line0,
      transition: 'zoom' as TransitionType,
    },
    {
      id: mkId(2),
      template: 'problem' as SceneTemplate,
      duration: baseDur,
      kicker: 'Why now',
      headline: clampWords(line1, 6),
      subline: 'Replace scattered workflows with one focused flow.',
      scriptLine: line1,
      transition: 'slide_up' as TransitionType,
      bullets,
    },
    {
      id: mkId(3),
      template: 'showcase' as SceneTemplate,
      duration: +(baseDur + 0.6).toFixed(1),
      kicker: 'Inside the app',
      headline: `Meet ${clampWords(name, 4)}`,
      subline: clampWords(line2, 12),
      scriptLine: line2,
      transition: 'wipe' as TransitionType,
      uiCard: {
        title: name,
        primaryLabel: 'Active Overview',
        primaryValue: '100% Ready',
        progress: 86,
        rows: [
          { label: bullets[0] || 'Core workflow', meta: 'Automated step', status: 'Active' },
          { label: bullets[1] || 'Live tracking', meta: 'Updated just now', status: 'Synced' },
          { label: bullets[2] || 'Instant export', meta: 'Share-ready', status: 'Ready' },
        ],
      },
    },
    {
      id: mkId(4),
      template: 'feature_list' as SceneTemplate,
      duration: baseDur,
      kicker: 'Highlights',
      headline: clampWords(line3, 6),
      subline: 'Designed for speed from the first click.',
      scriptLine: line3,
      transition: 'slide_up' as TransitionType,
      bullets,
    },
    {
      id: mkId(5),
      template: 'cta' as SceneTemplate,
      duration: +(baseDur + 0.2).toFixed(1),
      kicker: 'Available now',
      headline: name,
      subline: clampWords(line4, 12),
      scriptLine: line4,
      transition: 'fade' as TransitionType,
    },
  ];

  return scenes;
}
