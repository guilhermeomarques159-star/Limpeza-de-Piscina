import municipalDb from '../data/brazilMunicipalHolidays.json' with { type: 'json' };

export type HolidayType = 'nacional' | 'estadual' | 'municipal' | 'facultativo';

export interface HolidayItem {
  date: string; // YYYY-MM-DD
  name: string;
  type: HolidayType;
  scope?: string; // e.g., "SP", "São Paulo - SP"
}

type MunicipalTuple = [number, number, string]; // [month, day, name]
const EXTENDED_MUNICIPAL = (municipalDb.holidays || {}) as unknown as Record<string, MunicipalTuple[]>;
const MUNICIPAL_CORPUS_CHRISTI = new Set<string>(Array.isArray(municipalDb.corpusChristi) ? municipalDb.corpusChristi : []);

interface FixedHolidayRule {
  month: number; // 1-12
  day: number; // 1-31
  name: string;
}

const VALID_UFS = new Set([
  'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR',
  'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
]);

const STATE_NAME_TO_UF: Record<string, string> = {
  'acre': 'AC',
  'alagoas': 'AL',
  'amazonas': 'AM',
  'amapa': 'AP',
  'bahia': 'BA',
  'ceara': 'CE',
  'distrito federal': 'DF',
  'espirito santo': 'ES',
  'goias': 'GO',
  'maranhao': 'MA',
  'minas gerais': 'MG',
  'mato grosso do sul': 'MS',
  'mato grosso': 'MT',
  'para': 'PA',
  'paraiba': 'PB',
  'pernambuco': 'PE',
  'piaui': 'PI',
  'parana': 'PR',
  'rio de janeiro': 'RJ',
  'rio grande do norte': 'RN',
  'rondonia': 'RO',
  'roraima': 'RR',
  'rio grande do sul': 'RS',
  'santa catarina': 'SC',
  'sergipe': 'SE',
  'sao paulo': 'SP',
  'tocantins': 'TO',
};

export function normalizeTextKey(value: string): string {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeBrazilianUF(raw: string | null | undefined): string {
  const cleaned = normalizeTextKey(raw || '').replace(/^br[\s-]+/, '');
  const upper = cleaned.toUpperCase();
  if (VALID_UFS.has(upper)) return upper;
  return STATE_NAME_TO_UF[cleaned] || '';
}

function normalizeCityKey(rawCity: string, uf: string): string {
  let cleaned = normalizeTextKey(rawCity || '')
    .replace(/^(?:municipio|cidade|prefeitura)\s+(?:de|do|da|dos|das)\s+/, '');
  if (uf) {
    const ufLower = uf.toLowerCase();
    cleaned = cleaned.replace(new RegExp(`\\s+${ufLower}$`), '').trim();
  }
  return cleaned;
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatISO(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function addDaysUTC(date: Date, days: number): Date {
  const copy = new Date(date.getTime());
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function dateToISO(date: Date): string {
  return formatISO(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

// Meeus/Jones/Butcher Gregorian Easter calculation
function computeEasterSundayUTC(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function firstSundayAfter(year: number, month: number, day: number): Date {
  const d = new Date(Date.UTC(year, month - 1, day));
  const dow = d.getUTCDay();
  const add = dow === 0 ? 0 : 7 - dow;
  return addDaysUTC(d, add);
}

// Official Brazilian National Holidays (including Lei 14.759/2023 - Consciência Negra)
const NATIONAL_FIXED: FixedHolidayRule[] = [
  { month: 1, day: 1, name: 'Ano Novo' },
  { month: 4, day: 21, name: 'Tiradentes' },
  { month: 5, day: 1, name: 'Dia do Trabalho' },
  { month: 9, day: 7, name: 'Independência do Brasil' },
  { month: 10, day: 12, name: 'Nossa Senhora Aparecida' },
  { month: 11, day: 2, name: 'Finados' },
  { month: 11, day: 15, name: 'Proclamação da República' },
  { month: 11, day: 20, name: 'Dia da Consciência Negra' },
  { month: 12, day: 25, name: 'Natal' },
];

// Official Federal Optional Holidays (Pontos Facultativos)
const OPTIONAL_FIXED: FixedHolidayRule[] = [
  { month: 10, day: 28, name: 'Dia do Servidor Público' },
];

// Official Brazilian State Holidays (all 27 UFs)
const STATE_FIXED: Record<string, FixedHolidayRule[]> = {
  AC: [
    { month: 1, day: 23, name: 'Dia do Evangélico' },
    { month: 3, day: 8, name: 'Dia Internacional da Mulher' },
    { month: 6, day: 15, name: 'Aniversário do Acre' },
    { month: 9, day: 5, name: 'Dia da Amazônia' },
    { month: 11, day: 17, name: 'Assinatura do Tratado de Petrópolis' },
  ],
  AL: [
    { month: 6, day: 24, name: 'São João' },
    { month: 6, day: 29, name: 'São Pedro' },
    { month: 9, day: 16, name: 'Emancipação Política de Alagoas' },
  ],
  AM: [
    { month: 9, day: 5, name: 'Elevação do Amazonas à Província' },
  ],
  AP: [
    { month: 3, day: 19, name: 'Dia de São José' },
    { month: 9, day: 13, name: 'Criação do Território do Amapá' },
  ],
  BA: [
    { month: 7, day: 2, name: 'Independência da Bahia' },
  ],
  CE: [
    { month: 3, day: 19, name: 'Dia de São José' },
    { month: 3, day: 25, name: 'Data Magna do Ceará' },
  ],
  DF: [
    { month: 4, day: 21, name: 'Fundação de Brasília' },
    { month: 11, day: 30, name: 'Dia do Evangélico' },
  ],
  ES: [],
  GO: [],
  MA: [
    { month: 7, day: 28, name: 'Adesão do Maranhão à Independência' },
  ],
  MG: [
    { month: 4, day: 21, name: 'Data Magna de Minas Gerais' },
  ],
  MS: [
    { month: 10, day: 11, name: 'Criação do Estado de MS' },
  ],
  MT: [],
  PA: [
    { month: 8, day: 15, name: 'Adesão do Pará à Independência' },
  ],
  PB: [
    { month: 8, day: 5, name: 'Fundação da Paraíba' },
  ],
  PE: [
    { month: 3, day: 6, name: 'Revolução Pernambucana' },
    { month: 6, day: 24, name: 'São João' },
  ],
  PI: [
    { month: 10, day: 19, name: 'Dia do Piauí' },
  ],
  PR: [
    { month: 12, day: 19, name: 'Emancipação Política do Paraná' },
  ],
  RJ: [
    { month: 4, day: 23, name: 'Dia de São Jorge' },
  ],
  RN: [
    { month: 10, day: 3, name: 'Mártires de Cunhaú e Uruaçu' },
  ],
  RO: [
    { month: 1, day: 4, name: 'Criação do Estado de Rondônia' },
    { month: 6, day: 18, name: 'Dia do Evangélico' },
  ],
  RR: [
    { month: 10, day: 5, name: 'Criação do Estado de Roraima' },
  ],
  RS: [
    { month: 9, day: 20, name: 'Revolução Farroupilha' },
  ],
  SC: [
    { month: 8, day: 11, name: 'Dia de Santa Catarina' },
  ],
  SE: [
    { month: 7, day: 8, name: 'Emancipação Política de Sergipe' },
  ],
  SP: [
    { month: 7, day: 9, name: 'Revolução Constitucionalista' },
  ],
  TO: [
    { month: 9, day: 8, name: 'Nossa Senhora da Natividade' },
    { month: 10, day: 5, name: 'Criação do Estado do Tocantins' },
  ],
};

// Municipal holidays keyed by "UF:normalized_city"
const MUNICIPAL_FIXED: Record<string, FixedHolidayRule[]> = {
  // SP
  'SP:sao paulo': [
    { month: 1, day: 25, name: 'Aniversário de São Paulo' },
  ],
  'SP:guarulhos': [
    { month: 12, day: 8, name: 'Aniversário de Guarulhos' },
  ],
  'SP:campinas': [
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'SP:sao bernardo do campo': [
    { month: 8, day: 20, name: 'Aniversário de São Bernardo' },
  ],
  'SP:santo andre': [
    { month: 4, day: 8, name: 'Aniversário de Santo André' },
  ],
  'SP:sao jose dos campos': [
    { month: 3, day: 19, name: 'Dia de São José' },
    { month: 7, day: 27, name: 'Aniversário de SJC' },
  ],
  'SP:osasco': [
    { month: 2, day: 19, name: 'Aniversário de Osasco' },
    { month: 6, day: 13, name: 'Santo Antônio' },
  ],
  'SP:ribeirao preto': [
    { month: 1, day: 20, name: 'São Sebastião' },
    { month: 6, day: 19, name: 'Aniversário de Ribeirão Preto' },
  ],
  'SP:sorocaba': [
    { month: 8, day: 15, name: 'Aniversário de Sorocaba' },
  ],
  'SP:santos': [
    { month: 1, day: 26, name: 'Aniversário de Santos' },
    { month: 9, day: 8, name: 'Nossa Sra. do Monte Serrat' },
  ],
  'SP:bauru': [
    { month: 8, day: 1, name: 'Aniversário de Bauru' },
  ],
  'SP:jundiai': [
    { month: 8, day: 15, name: 'Nossa Senhora do Desterro' },
  ],
  'SP:piracicaba': [
    { month: 6, day: 13, name: 'Santo Antônio' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'SP:sao jose do rio preto': [
    { month: 3, day: 19, name: 'São José' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'SP:mogi das cruzes': [
    { month: 7, day: 26, name: 'Sant\'Ana' },
    { month: 9, day: 1, name: 'Aniversário de Mogi das Cruzes' },
  ],
  'SP:franca': [
    { month: 11, day: 28, name: 'Aniversário de Franca' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'SP:taubate': [
    { month: 10, day: 4, name: 'São Francisco das Chagas' },
    { month: 12, day: 5, name: 'Aniversário de Taubaté' },
  ],
  'SP:diadema': [
    { month: 12, day: 8, name: 'Aniversário de Diadema' },
  ],
  'SP:maua': [
    { month: 12, day: 8, name: 'Aniversário de Mauá' },
  ],
  'SP:limeira': [
    { month: 9, day: 15, name: 'Aniversário de Limeira' },
  ],
  'SP:suzano': [
    { month: 1, day: 20, name: 'São Sebastião' },
    { month: 4, day: 2, name: 'Emancipação de Suzano' },
  ],
  'SP:barueri': [
    { month: 3, day: 26, name: 'Aniversário de Barueri' },
    { month: 6, day: 24, name: 'São João Batista' },
  ],
  'SP:praia grande': [
    { month: 1, day: 19, name: 'Aniversário de Praia Grande' },
    { month: 6, day: 29, name: 'São Pedro' },
  ],
  // RJ
  'RJ:rio de janeiro': [
    { month: 1, day: 20, name: 'São Sebastião' },
  ],
  'RJ:sao goncalo': [
    { month: 9, day: 22, name: 'Aniversário de São Gonçalo' },
  ],
  'RJ:duque de caxias': [
    { month: 6, day: 13, name: 'Santo Antônio' },
  ],
  'RJ:nova iguacu': [
    { month: 6, day: 13, name: 'Santo Antônio' },
  ],
  'RJ:niteroi': [
    { month: 6, day: 24, name: 'São João Batista' },
    { month: 11, day: 22, name: 'Aniversário de Niterói' },
  ],
  // MG
  'MG:belo horizonte': [
    { month: 8, day: 15, name: 'Assunção de Nossa Senhora' },
    { month: 12, day: 8, name: 'Imaculada Conceição' },
  ],
  'MG:uberlandia': [
    { month: 8, day: 15, name: 'Nossa Senhora da Abadia' },
    { month: 8, day: 31, name: 'Aniversário de Uberlândia' },
  ],
  'MG:contagem': [
    { month: 8, day: 30, name: 'Aniversário de Contagem' },
  ],
  'MG:juiz de fora': [
    { month: 6, day: 13, name: 'Santo Antônio' },
  ],
  'MG:betim': [
    { month: 7, day: 16, name: 'Nossa Senhora do Carmo' },
    { month: 12, day: 17, name: 'Aniversário de Betim' },
  ],
  'MG:montes claros': [
    { month: 7, day: 3, name: 'Aniversário de Montes Claros' },
    { month: 8, day: 15, name: 'Nossa Senhora da Conceição' },
  ],
  'MG:uberaba': [
    { month: 3, day: 2, name: 'Aniversário de Uberaba' },
    { month: 8, day: 15, name: 'Nossa Senhora da Abadia' },
  ],
  'MG:governador valadares': [
    { month: 1, day: 30, name: 'Aniversário de Gov. Valadares' },
    { month: 6, day: 13, name: 'Santo Antônio' },
  ],
  // Other Capitals & Major Cities
  'BA:salvador': [
    { month: 6, day: 24, name: 'São João' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição da Praia' },
  ],
  'BA:feira de santana': [
    { month: 7, day: 26, name: 'Senhora Sant\'Ana' },
    { month: 9, day: 18, name: 'Emancipação de Feira de Santana' },
  ],
  'BA:vitoria da conquista': [
    { month: 8, day: 15, name: 'Nossa Senhora das Vitórias' },
    { month: 11, day: 9, name: 'Aniversário de Vitória da Conquista' },
  ],
  'CE:fortaleza': [
    { month: 4, day: 13, name: 'Aniversário de Fortaleza' },
    { month: 8, day: 15, name: 'Nossa Senhora da Assunção' },
  ],
  'CE:caucaia': [
    { month: 8, day: 15, name: 'Nossa Senhora dos Prazeres' },
    { month: 10, day: 15, name: 'Aniversário de Caucaia' },
  ],
  'PR:curitiba': [
    { month: 9, day: 8, name: 'Nossa Senhora da Luz dos Pinhais' },
  ],
  'PR:londrina': [
    { month: 6, day: 19, name: 'Sagrado Coração de Jesus' },
    { month: 12, day: 10, name: 'Aniversário de Londrina' },
  ],
  'PR:maringa': [
    { month: 8, day: 15, name: 'Nossa Senhora da Glória' },
  ],
  'PR:ponta grossa': [
    { month: 7, day: 26, name: 'Sant\'Ana' },
    { month: 9, day: 15, name: 'Aniversário de Ponta Grossa' },
  ],
  'PR:cascavel': [
    { month: 11, day: 14, name: 'Aniversário de Cascavel' },
  ],
  'PE:recife': [
    { month: 7, day: 16, name: 'Nossa Senhora do Carmo' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'PE:jaboatao dos guararapes': [
    { month: 5, day: 4, name: 'Aniversário de Jaboatão' },
  ],
  'PE:caruaru': [
    { month: 5, day: 18, name: 'Aniversário de Caruaru' },
    { month: 6, day: 29, name: 'São Pedro' },
    { month: 9, day: 15, name: 'Nossa Senhora das Dores' },
  ],
  'PE:petrolina': [
    { month: 8, day: 15, name: 'Nossa Senhora Rainha dos Anjos' },
    { month: 9, day: 21, name: 'Aniversário de Petrolina' },
  ],
  'RS:porto alegre': [
    { month: 2, day: 2, name: 'Nossa Senhora dos Navegantes' },
  ],
  'RS:caxias do sul': [
    { month: 5, day: 26, name: 'Nossa Senhora de Caravaggio' },
  ],
  'RS:pelotas': [
    { month: 2, day: 2, name: 'Nossa Senhora dos Navegantes' },
    { month: 7, day: 7, name: 'Aniversário de Pelotas' },
  ],
  'RS:canoas': [
    { month: 2, day: 2, name: 'Nossa Senhora dos Navegantes' },
  ],
  'AM:manaus': [
    { month: 10, day: 24, name: 'Aniversário de Manaus' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'PA:belem': [
    { month: 1, day: 12, name: 'Aniversário de Belém' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'PA:ananindeua': [
    { month: 1, day: 3, name: 'Aniversário de Ananindeua' },
  ],
  'GO:goiania': [
    { month: 5, day: 24, name: 'Nossa Sra. Auxiliadora' },
    { month: 10, day: 24, name: 'Aniversário de Goiânia' },
  ],
  'GO:aparecida de goiania': [
    { month: 5, day: 11, name: 'Aniversário de Aparecida de Goiânia' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'MA:sao luis': [
    { month: 6, day: 29, name: 'São Pedro' },
    { month: 9, day: 8, name: 'Aniversário de São Luís' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'AL:maceio': [
    { month: 8, day: 27, name: 'Nossa Senhora dos Prazeres' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'MS:campo grande': [
    { month: 6, day: 13, name: 'Santo Antônio' },
    { month: 8, day: 26, name: 'Aniversário de Campo Grande' },
  ],
  'RN:natal': [
    { month: 1, day: 6, name: 'Santos Reis' },
    { month: 11, day: 21, name: 'Nossa Senhora da Apresentação' },
  ],
  'PI:teresina': [
    { month: 8, day: 16, name: 'Aniversário de Teresina' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'PB:joao pessoa': [
    { month: 6, day: 24, name: 'São João' },
    { month: 8, day: 5, name: 'Aniversário de João Pessoa' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'SE:aracaju': [
    { month: 3, day: 17, name: 'Aniversário de Aracaju' },
    { month: 6, day: 24, name: 'São João' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'MT:cuiaba': [
    { month: 4, day: 8, name: 'Aniversário de Cuiabá' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'SC:florianopolis': [
    { month: 3, day: 23, name: 'Aniversário de Florianópolis' },
  ],
  'SC:joinville': [
    { month: 3, day: 9, name: 'Aniversário de Joinville' },
  ],
  'SC:blumenau': [
    { month: 9, day: 2, name: 'Aniversário de Blumenau' },
  ],
  'ES:vitoria': [
    { month: 9, day: 8, name: 'Nossa Senhora da Vitória' },
  ],
  'ES:vila velha': [
    { month: 5, day: 23, name: 'Colonização do Solo Espírito-Santense' },
  ],
  'ES:serra': [
    { month: 6, day: 29, name: 'São Pedro' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
    { month: 12, day: 26, name: 'Dia do Serrano' },
  ],
  'RO:porto velho': [
    { month: 1, day: 24, name: 'Instalação de Porto Velho' },
    { month: 10, day: 2, name: 'Aniversário de Porto Velho' },
  ],
  'AP:macapa': [
    { month: 2, day: 4, name: 'Aniversário de Macapá' },
  ],
  'TO:palmas': [
    { month: 3, day: 19, name: 'São José' },
    { month: 5, day: 20, name: 'Aniversário de Palmas' },
  ],
  'RR:boa vista': [
    { month: 1, day: 20, name: 'São Sebastião' },
    { month: 6, day: 29, name: 'São Pedro' },
    { month: 7, day: 9, name: 'Aniversário de Boa Vista' },
    { month: 12, day: 8, name: 'Nossa Senhora da Conceição' },
  ],
  'AC:rio branco': [
    { month: 12, day: 28, name: 'Aniversário de Rio Branco' },
  ],
};

function getYearHolidays(year: number, uf: string, city: string): HolidayItem[] {
  const results: HolidayItem[] = [];
  const seen = new Set<string>();

  const pushUnique = (item: HolidayItem) => {
    const key = `${item.date}|${item.type}|${normalizeTextKey(item.name)}`;
    if (seen.has(key)) return;
    seen.add(key);
    results.push(item);
  };

  // Fixed National
  for (const h of NATIONAL_FIXED) {
    pushUnique({
      date: formatISO(year, h.month, h.day),
      name: h.name,
      type: 'nacional',
      scope: 'Brasil',
    });
  }

  // Easter-based movable dates
  const easter = computeEasterSundayUTC(year);
  pushUnique({
    date: dateToISO(addDaysUTC(easter, -48)),
    name: 'Carnaval (Segunda)',
    type: 'facultativo',
    scope: 'Brasil',
  });
  pushUnique({
    date: dateToISO(addDaysUTC(easter, -47)),
    name: 'Carnaval (Terça)',
    type: 'facultativo',
    scope: 'Brasil',
  });
  pushUnique({
    date: dateToISO(addDaysUTC(easter, -46)),
    name: 'Quarta-feira de Cinzas',
    type: 'facultativo',
    scope: 'Brasil',
  });
  pushUnique({
    date: dateToISO(addDaysUTC(easter, -2)),
    name: 'Sexta-feira Santa',
    type: 'nacional',
    scope: 'Brasil',
  });
  pushUnique({
    date: dateToISO(addDaysUTC(easter, 60)),
    name: 'Corpus Christi',
    type: 'facultativo',
    scope: 'Brasil',
  });

  // Fixed Federal Optional
  for (const h of OPTIONAL_FIXED) {
    pushUnique({
      date: formatISO(year, h.month, h.day),
      name: h.name,
      type: 'facultativo',
      scope: 'Brasil',
    });
  }

  // State Holidays
  const normUF = normalizeBrazilianUF(uf);
  if (normUF) {
    const stateList = STATE_FIXED[normUF] || [];
    for (const h of stateList) {
      pushUnique({
        date: formatISO(year, h.month, h.day),
        name: h.name,
        type: 'estadual',
        scope: normUF,
      });
    }
    if (normUF === 'ES') {
      pushUnique({
        date: dateToISO(addDaysUTC(easter, 8)),
        name: 'Nossa Senhora da Penha',
        type: 'estadual',
        scope: 'ES',
      });
    }
  }

  // Municipal Holidays (curated list + full 3,826-municipality dataset)
  if (normUF && city) {
    const normalizedCity = normalizeCityKey(city, normUF);
    const cityKey = `${normUF}:${normalizedCity}`;
    const coveredMunDates = new Set<string>();
    const munList = MUNICIPAL_FIXED[cityKey] || [];
    for (const h of munList) {
      coveredMunDates.add(`${h.month}|${h.day}`);
      pushUnique({
        date: formatISO(year, h.month, h.day),
        name: h.name,
        type: 'municipal',
        scope: `${city} - ${normUF}`,
      });
    }
    const extList = EXTENDED_MUNICIPAL[cityKey] || [];
    for (const entry of extList) {
      if (!Array.isArray(entry) || entry.length < 3) continue;
      const month = Number(entry[0]);
      const day = Number(entry[1]);
      const name = String(entry[2] || 'Feriado Municipal').trim();
      if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
      const mdKey = `${month}|${day}`;
      if (coveredMunDates.has(mdKey)) continue;
      coveredMunDates.add(mdKey);
      pushUnique({
        date: formatISO(year, month, day),
        name: name || 'Feriado Municipal',
        type: 'municipal',
        scope: `${city} - ${normUF}`,
      });
    }
    if (MUNICIPAL_CORPUS_CHRISTI.has(cityKey)) {
      pushUnique({
        date: dateToISO(addDaysUTC(easter, 60)),
        name: 'Corpus Christi',
        type: 'municipal',
        scope: `${city} - ${normUF}`,
      });
    }
    // Special movable municipal holidays
    if (cityKey === 'PB:campina grande') {
      pushUnique({
        date: dateToISO(firstSundayAfter(year, 10, 11)),
        name: 'Aniversário de Campina Grande',
        type: 'municipal',
        scope: 'Campina Grande - PB',
      });
    }
  }

  return results;
}

const TYPE_PRIORITY: Record<HolidayType, number> = {
  nacional: 0,
  estadual: 1,
  municipal: 2,
  facultativo: 3,
};

export function getUpcomingBrazilianHolidays(params: {
  fromDateISO: string;
  uf?: string;
  city?: string;
  limit?: number;
}): HolidayItem[] {
  const fromISO = /^\d{4}-\d{2}-\d{2}$/.test(params.fromDateISO)
    ? params.fromDateISO
    : new Date().toISOString().slice(0, 10);
  const startYear = Number(fromISO.slice(0, 4)) || new Date().getFullYear();
  const normUF = normalizeBrazilianUF(params.uf || '');
  const cleanCity = String(params.city || '').trim();
  const limit = Math.max(1, Math.min(120, Number(params.limit) || 60));

  const all = [
    ...getYearHolidays(startYear, normUF, cleanCity),
    ...getYearHolidays(startYear + 1, normUF, cleanCity),
  ];

  // Group by date:
  // - If a date has a Nacional holiday, keep ONLY the Nacional holiday (no others on that date).
  // - Otherwise, keep state & municipal (and optional) holidays, deduplicating only identical names.
  const byDate = new Map<string, HolidayItem[]>();
  for (const h of all) {
    if (h.date < fromISO) continue;
    if (normalizeTextKey(h.name).startsWith('vespera')) continue;
    const list = byDate.get(h.date) || [];
    list.push(h);
    byDate.set(h.date, list);
  }

  const finalItems: HolidayItem[] = [];
  for (const [, dateItems] of byDate) {
    const nationals = dateItems.filter((h) => h.type === 'nacional');
    if (nationals.length > 0) {
      finalItems.push(nationals[0]);
      continue;
    }
    const byName = new Map<string, HolidayItem>();
    for (const h of dateItems) {
      const nameKey = normalizeTextKey(h.name);
      const existing = byName.get(nameKey);
      if (!existing || TYPE_PRIORITY[h.type] < TYPE_PRIORITY[existing.type]) {
        byName.set(nameKey, h);
      }
    }
    finalItems.push(...byName.values());
  }

  return finalItems
    .sort((a, b) => {
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return TYPE_PRIORITY[a.type] - TYPE_PRIORITY[b.type];
    })
    .slice(0, limit);
}
