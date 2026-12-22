/**
 * Gráficos em SVG puro, sem bibliotecas externas.
 * As cores vêm de classes CSS (ou de `color` explícito), então respeitam o tema.
 */
import { escapeHtml, formatMoney, formatMoneyCompact } from '../utils.js';

/** Arredonda o máximo do eixo para um número "bonito". */
function niceMax(value) {
  if (value <= 0) return 100;
  const exp = 10 ** Math.floor(Math.log10(value));
  const n = value / exp;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * exp;
}

/**
 * Gráfico de barras agrupadas.
 * @param {object} o
 * @param {string[]} o.labels
 * @param {{ name: string, className: string, values: number[] }[]} o.series  valores em centavos
 * @param {number} [o.highlight]  índice do grupo destacado
 */
export function barChart({ labels, series, width = 640, height = 240, highlight = -1, className = '' }) {
  const W = width;
  const H = height;
  const pad = { top: 16, right: 8, bottom: 30, left: 64 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const max = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const groupW = plotW / labels.length;
  const barGap = 4;
  const barW = Math.min(26, (groupW * 0.62 - barGap * (series.length - 1)) / series.length);
  const y = (v) => pad.top + plotH - (v / max) * plotH;

  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const gy = y(max * f);
    return `<line class="chart__grid" x1="${pad.left}" x2="${W - pad.right}" y1="${gy}" y2="${gy}"/>
      <text class="chart__axis" x="${pad.left - 10}" y="${gy + 4}" text-anchor="end">${escapeHtml(formatMoneyCompact(max * f))}</text>`;
  }).join('');

  const groups = labels.map((label, i) => {
    const gx = pad.left + i * groupW;
    const totalW = barW * series.length + barGap * (series.length - 1);
    const startX = gx + (groupW - totalW) / 2;
    const bars = series.map((s, j) => {
      const v = s.values[i] ?? 0;
      const h = Math.max(v > 0 ? 3 : 0, (v / max) * plotH);
      const x = startX + j * (barW + barGap);
      return `<rect class="chart__bar ${s.className}" x="${x}" y="${pad.top + plotH - h}" width="${barW}" height="${h}" rx="3">
        <title>${escapeHtml(`${s.name} • ${label}: ${formatMoney(v)}`)}</title></rect>`;
    }).join('');
    return `<g class="chart__group ${i === highlight ? 'is-highlight' : ''}">
      ${i === highlight ? `<rect class="chart__highlight" x="${gx + 4}" y="${pad.top - 6}" width="${groupW - 8}" height="${plotH + 6}" rx="10"/>` : ''}
      ${bars}
      <text class="chart__label" x="${gx + groupW / 2}" y="${H - 8}" text-anchor="middle">${escapeHtml(label)}</text>
    </g>`;
  }).join('');

  return `<svg class="chart chart--bar ${className}" viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet">${grid}${groups}</svg>`;
}

/**
 * Gráfico de rosca (donut).
 * @param {{ label: string, value: number, color: string }[]} items
 */
export function donutChart({ items, size = 200, thickness = 24, centerTitle = '', centerValue = '' }) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const total = items.reduce((acc, i) => acc + i.value, 0);
  const gap = items.length > 1 ? 2.5 : 0;
  let offset = 0;

  const arcs = total > 0
    ? items.map((item) => {
      const len = (item.value / total) * c;
      const visible = Math.max(0, len - gap);
      const arc = `<circle class="chart__arc" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${item.color}"
          stroke-width="${thickness}" stroke-dasharray="${visible} ${c - visible}" stroke-dashoffset="${-offset}" stroke-linecap="butt">
          <title>${escapeHtml(`${item.label}: ${formatMoney(item.value)} (${Math.round((item.value / total) * 100)}%)`)}</title>
        </circle>`;
      offset += len;
      return arc;
    }).join('')
    : '';

  return `
    <div class="donut" style="--size:${size}px">
      <svg class="chart chart--donut" viewBox="0 0 ${size} ${size}" role="img">
        <circle class="chart__track" cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="${thickness}"/>
        <g transform="rotate(-90 ${size / 2} ${size / 2})">${arcs}</g>
      </svg>
      <div class="donut__center">
        <span class="donut__title">${escapeHtml(centerTitle)}</span>
        <strong class="donut__value money">${escapeHtml(centerValue)}</strong>
      </div>
    </div>`;
}

/**
 * Gráfico de área/linha suave para mostrar o declínio das contas até zerarem.
 * @param {object} o
 * @param {string[]} o.labels
 * @param {number[]} o.values  valores em centavos
 * @param {number[]} [o.secondaryValues]  linha tracejada opcional (ex.: total com contas fixas contínuas)
 * @param {number} [o.zeroIndex]  índice onde zera pela 1ª vez (marca bandeira de quitação)
 */
export function areaRunwayChart({ labels, values, secondaryValues = null, height = 225, zeroIndex = -1 }) {
  const W = 580;
  const H = height;
  const pad = { top: 28, right: 18, bottom: 32, left: 62 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const allVals = secondaryValues ? [...values, ...secondaryValues] : values;
  const max = niceMax(Math.max(0, ...allVals));
  const stepX = labels.length > 1 ? plotW / (labels.length - 1) : plotW;
  const xAt = (i) => pad.left + i * stepX;
  const yAt = (v) => pad.top + plotH - (v / max) * plotH;

  const grid = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const gy = yAt(max * f);
    return `<line class="chart__grid" x1="${pad.left}" x2="${W - pad.right}" y1="${gy}" y2="${gy}"/>
      <text class="chart__axis" x="${pad.left - 8}" y="${gy + 4}" text-anchor="end">${escapeHtml(formatMoneyCompact(max * f))}</text>`;
  }).join('');

  const pts = values.map((v, i) => [xAt(i), yAt(v)]);
  const linePath = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const baseY = yAt(0).toFixed(1);
  const areaPath = pts.length
    ? `${linePath} L${pts[pts.length - 1][0].toFixed(1)},${baseY} L${pts[0][0].toFixed(1)},${baseY} Z`
    : '';

  let secLine = '';
  if (secondaryValues?.length) {
    const sPts = secondaryValues.map((v, i) => `${i === 0 ? 'M' : 'L'}${xAt(i).toFixed(1)},${yAt(v).toFixed(1)}`).join(' ');
    secLine = `<path class="chart__line chart__line--secondary" d="${sPts}" fill="none"/>`;
  }

  // evita sobrepor rótulos quando o horizonte é longo (ex.: 24-48 meses)
  const labelStride = Math.max(1, Math.ceil(labels.length / 8));
  const xLabels = labels.map((lb, i) => {
    if (i % labelStride !== 0 && i !== labels.length - 1 && i !== zeroIndex) return '';
    return `<text class="chart__label ${i === zeroIndex ? 'is-free' : ''}" x="${xAt(i)}" y="${H - 8}" text-anchor="middle">${escapeHtml(lb)}</text>`;
  }).join('');

  const dots = pts.map(([x, y], i) => {
    const isZero = i === zeroIndex;
    return `<circle class="chart__dot ${isZero ? 'is-free' : ''}" cx="${x}" cy="${y}" r="${isZero ? 6 : 3.8}">
      <title>${escapeHtml(`${labels[i]}: ${formatMoney(values[i])}`)}</title>
    </circle>`;
  }).join('');

  const flag = zeroIndex >= 0 && zeroIndex < pts.length ? (() => {
    const [fx, fy] = pts[zeroIndex];
    const badgeX = Math.min(W - pad.right - 44, Math.max(pad.left + 44, fx)) - fx;
    const lineH = Math.min(36, Math.max(16, fy - pad.top + 8));
    return `<g class="chart__milestone" transform="translate(${fx}, ${fy})">
      <line x1="0" y1="0" x2="${badgeX}" y2="${-lineH + 14}" stroke="var(--income)" stroke-width="1.5" stroke-dasharray="3 3"/>
      <rect x="${badgeX - 44}" y="${-lineH - 8}" width="88" height="22" rx="6" fill="var(--income)"/>
      <text x="${badgeX}" y="${-lineH + 7}" text-anchor="middle" fill="var(--income-fg)" font-family="var(--font-mono)" font-size="11" font-weight="500">Zero dívidas</text>
    </g>`;
  })() : '';

  return `<svg class="chart chart--area" viewBox="0 0 ${W} ${H}" role="img" preserveAspectRatio="xMidYMid meet">
    <defs>
      <linearGradient id="runwayGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--primary)" stop-opacity="0.22"/>
        <stop offset="100%" stop-color="var(--primary)" stop-opacity="0.0"/>
      </linearGradient>
    </defs>
    ${grid}
    ${secLine}
    <path d="${areaPath}" fill="url(#runwayGrad)"/>
    <path class="chart__line" d="${linePath}" fill="none"/>
    ${dots}
    ${flag}
    ${xLabels}
  </svg>`;
}
