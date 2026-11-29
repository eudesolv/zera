/**
 * Funções utilitárias puras: formatação de moeda, datas e helpers gerais.
 * Valores monetários são SEMPRE armazenados em centavos (inteiros) para
 * evitar erros de ponto flutuante.
 */

const pad = (n) => String(n).padStart(2, '0');
const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------- Identificadores ---------- */

export function uid() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

/* ---------- Dinheiro ---------- */

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const compactCurrency = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Formata centavos como moeda brasileira: 123456 -> "R$ 1.234,56" */
export const formatMoney = (cents = 0) => currency.format((cents || 0) / 100);

/** Formato curto para eixos de gráfico: 250000 -> "R$ 2,5 mil" */
export const formatMoneyCompact = (cents = 0) => compactCurrency.format((cents || 0) / 100);

const inputNumber = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/**
 * Converte o texto digitado pelo usuário em centavos.
 * Aceita "10.000.000", "1.234,56", "1234,56", "1.234" e "1234.56". Retorna NaN se inválido.
 */
export function toCents(value) {
  if (typeof value === 'number') return Math.round(value * 100);
  const raw = String(value ?? '').trim().replace(/\s|R\$/g, '');
  if (!raw) return NaN;
  let normalized;
  if (raw.includes(',')) {
    normalized = raw.replace(/\./g, '').replace(',', '.');
  } else if (/\.\d{3}(\.|$)/.test(raw)) {
    normalized = raw.replace(/\./g, '');
  } else {
    normalized = raw;
  }
  const n = Number(normalized);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
}

const integerBR = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

/** Centavos -> valor formatado pt-BR para preencher um <input> ("1.500" ou "1.234,56"). */
export function centsToInput(cents) {
  if (!cents) return '';
  if (cents % 100 === 0) return integerBR.format(cents / 100);
  return inputNumber.format(cents / 100);
}

/**
 * Formata automaticamente dezenas, centenas e milhares com pontos "."
 * enquanto o usuário digita, preservando centavos opcionais após ",".
 * Ex.: "10000000" -> "10.000.000" | "1500,50" -> "1.500,50".
 */
export function maskMoneyInput(raw) {
  const cleaned = String(raw ?? '').replace(/[^\d,]/g, '');
  if (!cleaned) return '';
  const hasComma = cleaned.includes(',');
  const [intRaw, ...decParts] = cleaned.split(',');
  const intDigits = intRaw.replace(/^0+(?=\d)/, '').slice(0, 12);
  const formattedInt = intDigits ? integerBR.format(Number(intDigits)) : (hasComma ? '0' : '');
  if (!hasComma) return formattedInt;
  const decDigits = decParts.join('').slice(0, 2);
  return `${formattedInt},${decDigits}`;
}

/* ---------- Datas (sempre no fuso local) ---------- */

export const toISODate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => toISODate(new Date());

/** Chave de mês no formato "AAAA-MM". */
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

export function parseMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return { y, m };
}

export function addMonths(key, n) {
  const { y, m } = parseMonth(key);
  return monthKey(new Date(y, m - 1 + n, 1));
}

/** Quantidade de meses entre `a` e `b` (b - a). */
export function monthDiff(a, b) {
  const A = parseMonth(a);
  const B = parseMonth(b);
  return (B.y - A.y) * 12 + (B.m - A.m);
}

export function daysInMonth(key) {
  const { y, m } = parseMonth(key);
  return new Date(y, m, 0).getDate();
}

/** Data de vencimento em um mês, ajustando dias inexistentes (ex.: 31 em fevereiro). */
export function dueDateFor(key, day) {
  const d = Math.min(Math.max(1, Number(day) || 1), daysInMonth(key));
  return `${key}-${pad(d)}`;
}

export function parseISODate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Dias até a data (negativo = já passou). */
export function daysUntil(iso) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((parseISODate(iso) - today) / 86_400_000);
}

export function monthLabel(key) {
  const { y, m } = parseMonth(key);
  return capitalize(new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
}

/** "2026-11" -> "Nov/26" */
export function monthShort(key) {
  const { y, m } = parseMonth(key);
  const mon = new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '');
  return `${capitalize(mon)}/${String(y).slice(2)}`;
}

/** "2026-11-29" -> "29/11/2026" */
export function formatDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

/** "2026-11-29" -> "Domingo, 29 de novembro" */
export function formatDayHeader(iso) {
  return capitalize(
    parseISODate(iso).toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: 'long' }),
  );
}

/** "2026-11-29" -> { day: "29", month: "NOV" } */
export function dayAndMonth(iso) {
  const d = parseISODate(iso);
  return {
    day: pad(d.getDate()),
    month: d.toLocaleDateString('pt-BR', { month: 'short' }).replace('.', '').toUpperCase(),
  };
}

/* ---------- Diversos ---------- */

export function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[c]);
}

export const sum = (list, fn = (x) => x) => list.reduce((acc, item) => acc + fn(item), 0);

export function plural(n, singular, pluralForm = `${singular}s`) {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

export function downloadFile(filename, content, type = 'application/json') {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
