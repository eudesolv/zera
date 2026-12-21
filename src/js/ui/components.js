/**
 * Pequenos componentes de interface reutilizados pelas telas.
 * Todos retornam strings HTML.
 */
import { getCategory } from '../config/categories.js';
import { daysBetween } from '../services/finance.js?v=4.4';
import { escapeHtml, formatDate, formatMoney, plural, todayISO } from '../utils.js';
import { icon } from './icons.js';

/** Valor monetário (com classe `.money`, que é borrada no modo privacidade). */
export function money(cents, { sign = false, type = '', className = '' } = {}) {
  const prefix = sign && cents !== 0 ? (cents > 0 ? '+ ' : '− ') : '';
  const value = sign ? Math.abs(cents) : cents;
  return `<span class="money ${type ? `money--${type}` : ''} ${className}">${prefix}${formatMoney(value)}</span>`;
}

export function txMoney(tx) {
  return money(tx.type === 'income' ? tx.amount : -tx.amount, { sign: true, type: tx.type });
}

export function categoryIcon(type, categoryId, size = '') {
  const cat = getCategory(type, categoryId);
  const letter = cat.label.charAt(0);
  return `<span class="cat-icon ${size}" style="--cat:${cat.color}" title="${escapeHtml(cat.label)}">${escapeHtml(letter)}</span>`;
}

export function categoryTag(type, categoryId) {
  const cat = getCategory(type, categoryId);
  return `<span class="cat-tag" style="--cat:${cat.color}"><i></i>${escapeHtml(cat.label)}</span>`;
}

/** Texto amigável sobre o vencimento. */
export function dueText(dueIso, status, today = todayISO()) {
  if (status === 'paid') return 'Pago';
  if (status === 'finished') return 'Quitado';
  const diff = daysBetween(today, dueIso);
  if (diff < 0) return `Venceu há ${plural(-diff, 'dia')}`;
  if (diff === 0) return 'Vence hoje';
  if (diff === 1) return 'Vence amanhã';
  if (diff <= 30) return `Vence em ${diff} dias`;
  return `Vence em ${formatDate(dueIso)}`;
}

const BADGE = {
  paid: ['success', 'Pago', 'check'],
  finished: ['success', 'Quitado', 'checkCircle'],
  overdue: ['danger', 'Vencido', 'alert'],
  'due-soon': ['warning', 'Vence em breve', 'clock'],
  pending: ['neutral', 'Em aberto', 'clock'],
};

export function statusBadge(status, label) {
  const [variant, text, ic] = BADGE[status] ?? BADGE.pending;
  return `<span class="badge badge--${variant}">${icon(ic)}${escapeHtml(label ?? text)}</span>`;
}

export function progressBar(value, { variant = '', label = '' } = {}) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return `<div class="progress ${variant ? `progress--${variant}` : ''}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" ${label ? `aria-label="${escapeHtml(label)}"` : ''}>
    <span style="width:${pct}%"></span>
  </div>`;
}

export function statCard({ label, value, icon: _ic, variant = '', footer = '', hero = false }) {
  return `
    <article class="stat ${variant ? `stat--${variant}` : ''} ${hero ? 'stat--hero' : ''}">
      <div class="stat__head">
        <span class="stat__label">${escapeHtml(label)}</span>
      </div>
      <div class="stat__value">${value}</div>
      ${footer ? `<div class="stat__footer">${footer}</div>` : ''}
    </article>`;
}

export function emptyState({ icon: ic = 'file', title, text = '', actions = '' }) {
  return `
    <div class="empty">
      <div class="empty__icon">${icon(ic)}</div>
      <h3>${escapeHtml(title)}</h3>
      ${text ? `<p>${escapeHtml(text)}</p>` : ''}
      ${actions ? `<div class="empty__actions">${actions}</div>` : ''}
    </div>`;
}

export function pageHeader({ title, subtitle = '', actions = '' }) {
  return `
    <header class="page-header">
      <div>
        <h1 class="page-title">${escapeHtml(title)}</h1>
        ${subtitle ? `<p class="page-subtitle">${subtitle}</p>` : ''}
      </div>
      ${actions ? `<div class="page-actions">${actions}</div>` : ''}
    </header>`;
}

export function button(label, { action, variant = 'primary', ic, attrs = '', size = '' } = {}) {
  return `<button type="button" class="btn btn--${variant} ${size ? `btn--${size}` : ''}" ${action ? `data-action="${action}"` : ''} ${attrs}>
    ${ic ? icon(ic) : ''}<span>${escapeHtml(label)}</span></button>`;
}

export function iconButton(ic, { action, label, attrs = '', variant = '' } = {}) {
  return `<button type="button" class="icon-btn ${variant ? `icon-btn--${variant}` : ''}" data-action="${action}" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}" ${attrs}>${icon(ic)}</button>`;
}
