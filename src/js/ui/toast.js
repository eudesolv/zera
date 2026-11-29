/**
 * Notificações rápidas (toasts) no canto da tela.
 */
import { escapeHtml } from '../utils.js';
import { icon } from './icons.js';

const ICONS = { success: 'checkCircle', error: 'alert', info: 'info' };

function container() {
  let el = document.getElementById('toasts');
  if (!el) {
    el = Object.assign(document.createElement('div'), { id: 'toasts', className: 'toasts' });
    el.setAttribute('aria-live', 'polite');
    document.body.append(el);
  }
  return el;
}

/**
 * @param {string} message
 * @param {{ type?: 'success'|'error'|'info', action?: { label: string, onClick: Function }, duration?: number }} options
 */
export function toast(message, { type = 'success', action, duration = 4000 } = {}) {
  const el = document.createElement('div');
  el.className = `toast toast--${type}`;
  el.innerHTML = `
    ${icon(ICONS[type] ?? 'info')}
    <span class="toast__msg">${escapeHtml(message)}</span>
    ${action ? `<button class="toast__action" type="button">${escapeHtml(action.label)}</button>` : ''}
  `;
  const close = () => {
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), 250);
  };
  el.querySelector('.toast__action')?.addEventListener('click', () => {
    action.onClick();
    close();
  });
  container().append(el);
  setTimeout(close, duration);
}
