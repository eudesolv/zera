/**
 * Personalização visual do Zera: cor de destaque e ícone do aplicativo.
 *
 * Este módulo é puro (sem DOM no import) para poder ser usado tanto no
 * navegador quanto pelo script Node que gera os ícones do Android
 * (`scripts/android-icons.mjs`).
 */

/** Cores de destaque disponíveis (planas, sem gradientes decorativos). */
export const ACCENTS = [
  { id: 'verde', label: 'Esmeralda', primary: '#10b981', primary2: '#34d399', grad: ['#059669', '#059669', '#059669'] },
  { id: 'azul', label: 'Cobalto', primary: '#3b82f6', primary2: '#60a5fa', grad: ['#2563eb', '#2563eb', '#2563eb'] },
  { id: 'ciano', label: 'Petróleo', primary: '#0891b2', primary2: '#22d3ee', grad: ['#0e7490', '#0e7490', '#0e7490'] },
  { id: 'laranja', label: 'Âmbar', primary: '#d97706', primary2: '#fbbf24', grad: ['#b45309', '#b45309', '#b45309'] },
  { id: 'dourado', label: 'Ouro velho', primary: '#ca8a04', primary2: '#eab308', grad: ['#a16207', '#a16207', '#a16207'] },
  { id: 'vermelho', label: 'Carmesim', primary: '#dc2626', primary2: '#f87171', grad: ['#b91c1c', '#b91c1c', '#b91c1c'] },
  { id: 'rosa', label: 'Terracota', primary: '#e11d48', primary2: '#fb7185', grad: ['#be123c', '#be123c', '#be123c'] },
  { id: 'roxo', label: 'Índigo', primary: '#6366f1', primary2: '#818cf8', grad: ['#4f46e5', '#4f46e5', '#4f46e5'] },
  { id: 'grafite', label: 'Grafite', primary: '#71717a', primary2: '#a1a1aa', grad: ['#27272a', '#27272a', '#27272a'] },
];

/**
 * Ícones do app (desenhados em um viewBox 24×24, apenas traços).
 * Usam somente comandos explícitos de path para serem compatíveis com
 * VectorDrawable do Android.
 */
export const APP_ICONS = [
  {
    id: 'z',
    label: 'Zera',
    paths: [
      'M5 6.5h14L5 17.5h7.5',
      'M19.3 17.5a1.8 1.8 0 1 0 -3.6 0a1.8 1.8 0 1 0 3.6 0z',
    ],
  },
  {
    id: 'carteira',
    label: 'Carteira',
    paths: [
      'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1',
      'M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4',
    ],
  },
  {
    id: 'cofrinho',
    label: 'Cofrinho',
    paths: [
      'M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-0.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-0.5 1.7-1 2-2h2v-4h-2c0-1-0.5-1.5-1-2V5z',
      'M2 9v1c0 1.1 0.9 2 2 2h1',
      'M16 11h0.01',
    ],
  },
  { id: 'grafico', label: 'Gráfico', paths: ['M22 17L13.5 8.5L8.5 13.5L2 7', 'M16 17h6v-6'] },
  {
    id: 'moeda',
    label: 'Moeda',
    paths: [
      'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0z',
      'M15.5 8.5H11a2 2 0 0 0 0 4h2a2 2 0 0 1 0 4H8.5',
      'M12 6.5v11',
    ],
  },
  {
    id: 'cartao',
    label: 'Cartão',
    paths: ['M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z', 'M2 10h20', 'M6 15h4'],
  },
  {
    id: 'diamante',
    label: 'Diamante',
    paths: ['M6 3h12l4 6L12 22L2 9z', 'M11 3L8 9L12 22L16 9L13 3', 'M2 9h20'],
  },
  {
    id: 'estrela',
    label: 'Estrela',
    paths: ['M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26z'],
  },
];

export const DEFAULT_ACCENT = 'verde';
export const DEFAULT_ICON = 'z';

const HEX = /^#[0-9a-f]{6}$/i;

export const isHexColor = (v) => typeof v === 'string' && HEX.test(v);
export const normalizeAccent = (v) => {
  if (ACCENTS.some((a) => a.id === v)) return v;
  if (isHexColor(v)) return v.toLowerCase();
  return DEFAULT_ACCENT;
};
export const normalizeIcon = (v) => (APP_ICONS.some((i) => i.id === v) ? v : DEFAULT_ICON);

export const getIcon = (id) => APP_ICONS.find((i) => i.id === id) ?? APP_ICONS[0];

/* ------------------------------------------------------------------ */
/* Cálculo de cores                                                    */
/* ------------------------------------------------------------------ */

const hexToRgb = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const rgbToHex = (rgb) => `#${rgb.map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, '0')).join('')}`;
/** Mistura `hex` com `target` (0..1). */
const mix = (hex, target, amount) => {
  const a = hexToRgb(hex);
  const b = hexToRgb(target);
  return rgbToHex(a.map((c, i) => c + (b[i] - c) * amount));
};

/** Resolve o valor salvo (id de preset ou `#hex` personalizado) em uma paleta completa. */
export function resolveAccent(value) {
  const v = normalizeAccent(value);
  const preset = ACCENTS.find((a) => a.id === v);
  if (preset) return { ...preset, rgb: hexToRgb(preset.primary).join(', '), custom: false };
  return {
    id: v,
    label: 'Personalizada',
    primary: v,
    primary2: mix(v, '#ffffff', 0.35),
    grad: [mix(v, '#000000', 0.12), v, mix(v, '#ffffff', 0.38)],
    rgb: hexToRgb(v).join(', '),
    custom: true,
  };
}

/** Preset mais próximo de uma cor personalizada (o ícone do Android só existe nas cores prontas). */
export function nearestPresetAccent(value) {
  const v = normalizeAccent(value);
  if (!isHexColor(v)) return v;
  const [r, g, b] = hexToRgb(v);
  let best = ACCENTS[0];
  let bestDist = Infinity;
  for (const a of ACCENTS) {
    const [r2, g2, b2] = hexToRgb(a.primary);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestDist) {
      bestDist = d;
      best = a;
    }
  }
  return best.id;
}

/** Variáveis CSS aplicadas no `<html>` para a cor de destaque escolhida. */
export function accentCssVars(value) {
  const p = resolveAccent(value);
  return {
    '--primary': p.primary,
    '--primary-2': p.primary2,
    '--primary-rgb': p.rgb,
    '--primary-grad': p.grad[1],
  };
}

/* ------------------------------------------------------------------ */
/* SVG do ícone                                                        */
/* ------------------------------------------------------------------ */

/** Glifo do ícone para uso inline (herda `currentColor` e destaca o marco zero no padrão). */
export function iconGlyphSvg(iconId, { strokeWidth = 2.2, cls = '' } = {}) {
  const ic = getIcon(iconId);
  if (ic.id === 'z') {
    return `<svg ${cls ? `class="${cls}" ` : ''}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ic.paths[0]}"/><circle class="brand__zero" cx="17.5" cy="17.5" r="2.2" fill="var(--primary)" stroke="none"/></svg>`;
  }
  return `<svg ${cls ? `class="${cls}" ` : ''}viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ic.paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
}

/** Ícone completo (fundo plano + glifo) — usado como favicon. */
export function appIconSvg(iconId, accentValue) {
  const ic = getIcon(iconId);
  const p = resolveAccent(accentValue);
  if (ic.id === 'z') {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#141415"/><rect x="1.5" y="1.5" width="61" height="61" rx="14.5" fill="none" stroke="#ededed" stroke-opacity="0.14" stroke-width="1.5"/><path d="M16 18h32L16 46h21" fill="none" stroke="#ededed" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="46" cy="46" r="4.5" fill="${p.primary}"/></svg>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="${p.grad[1]}"/><g transform="translate(14 14) scale(1.5)" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ic.paths.map((d) => `<path d="${d}"/>`).join('')}</g></svg>`;
}

/** Nome do activity-alias do Android correspondente a ícone + cor. */
export const androidAliasName = (iconId, accentValue) =>
  `ZeraIcon_${normalizeIcon(iconId)}_${nearestPresetAccent(accentValue)}`;
