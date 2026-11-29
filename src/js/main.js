/**
 * Ponto de entrada do Zera.
 * Responsável por: autenticação multi-contas (com login salvo),
 * modo Administrador, roteamento por hash, seletor de mês, tema,
 * atalhos de teclado e delegação de eventos para as telas.
 */
import { buildSampleData } from './data/sample.js';
import { createAuth } from './services/auth.js';
import { createStore, storageKeyForUser } from './store.js';
import { openTransactionForm } from './ui/dialogs.js';
import { icon } from './ui/icons.js';
import { confirmDialog } from './ui/modal.js';
import { toast } from './ui/toast.js';
import {
  addMonths, escapeHtml, monthKey, monthLabel, todayISO,
} from './utils.js';
import { adminView, bindAuthScreen, renderAuthScreen } from './views/auth.js';
import { billsView } from './views/bills.js';
import { dashboardView } from './views/dashboard.js';
import { horizonView } from './views/horizon.js';
import { installmentsView } from './views/installments.js';
import { settingsView } from './views/settings.js';
import { transactionsView } from './views/transactions.js';

const ROUTES = {
  '/': dashboardView,
  '/lancamentos': transactionsView,
  '/contas': billsView,
  '/parcelas': installmentsView,
  '/horizonte': horizonView,
  '/config': settingsView,
  '/admin': adminView,
};

const auth = createAuth(window.localStorage);
await auth.init();

const initialAuth = auth.getContext();
const store = createStore(
  window.localStorage,
  storageKeyForUser(initialAuth.viewingUser?.id),
);

const appShell = document.querySelector('.app');
const authHost = document.getElementById('auth-root');
const viewEl = document.getElementById('view');
const adminBannerEl = document.getElementById('admin-banner');
let currentMonth = sessionStorage.getItem('zera:month') || monthKey();

const currentRoute = () => {
  const path = window.location.hash.replace(/^#/, '') || '/';
  return ROUTES[path] ? path : '/';
};
const currentView = () => ROUTES[currentRoute()];

/* ------------------------------------------------------------------ */
/* Contexto passado às telas                                           */
/* ------------------------------------------------------------------ */

function setMonth(key) {
  currentMonth = key;
  sessionStorage.setItem('zera:month', key);
  render();
}

async function loadSample() {
  const s = store.getState();
  const hasData = s.transactions.length || s.bills.length || s.installments.length;
  if (hasData) {
    const ok = await confirmDialog({
      title: 'Carregar dados de exemplo?',
      message: 'Os dados desta conta serão substituídos pelo conjunto de exemplo.',
      confirmLabel: 'Substituir',
    });
    if (!ok) return;
  }
  store.replaceAll(buildSampleData());
  currentMonth = monthKey();
  toast('Dados de exemplo carregados. Explore à vontade!');
}

function context() {
  const today = todayISO();
  return {
    auth,
    store,
    state: store.getState(),
    month: currentMonth,
    today,
    setMonth,
    rerender: render,
    loadSample,
    defaultDate: () => (currentMonth === today.slice(0, 7) ? today : `${currentMonth}-01`),
  };
}

/* ------------------------------------------------------------------ */
/* Renderização                                                        */
/* ------------------------------------------------------------------ */

function applySettings({ theme, privacy }) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('privacy', privacy);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#0b0d17' : '#f5f6fb');
  document.querySelectorAll('[data-action="toggle-theme"].icon-btn').forEach((b) => {
    b.innerHTML = icon(theme === 'dark' ? 'sun' : 'moon');
    b.title = theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro';
  });
  document.querySelectorAll('[data-action="toggle-privacy"].icon-btn').forEach((b) => {
    b.innerHTML = icon(privacy ? 'eyeOff' : 'eye');
    b.title = privacy ? 'Mostrar valores' : 'Ocultar valores';
    b.setAttribute('aria-pressed', String(privacy));
  });
}

function renderChrome(view, authCtx) {
  const route = currentRoute();
  document.querySelectorAll('[data-route]').forEach((a) => {
    const active = a.dataset.route === route;
    a.classList.toggle('is-active', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });

  // Link do Painel Admin aparece na sidebar apenas para o admin
  document.querySelectorAll('[data-admin-only]').forEach((el) => {
    el.hidden = !authCtx.isAdmin;
  });

  // Crachá do usuário logado na barra lateral
  const userBadge = document.getElementById('sidebar-user');
  if (userBadge && authCtx.user) {
    userBadge.innerHTML = `
      <span class="user-chip__avatar">${icon(authCtx.isAdmin ? 'shield' : 'user')}</span>
      <span class="user-chip__info">
        <strong>${escapeHtml(authCtx.viewingUser.name)}</strong>
        <small>@${escapeHtml(authCtx.viewingUser.username)}${authCtx.impersonating ? ' • via Admin' : ''}</small>
      </span>
      <button type="button" class="icon-btn" data-action="logout" title="Sair / Trocar conta" aria-label="Sair">${icon('logOut')}</button>`;
  }

  // Faixa de aviso quando o admin está inspecionando a conta de outra pessoa
  if (adminBannerEl) {
    if (authCtx.impersonating) {
      adminBannerEl.hidden = false;
      adminBannerEl.innerHTML = `
        <span>${icon('shield')} Modo Administrador: visualizando a conta de <strong>${escapeHtml(authCtx.viewingUser.name)}</strong> (@${escapeHtml(authCtx.viewingUser.username)})</span>
        <div class="admin-banner__actions">
          <a class="btn btn--ghost btn--sm" href="#/admin">Trocar conta</a>
          <button type="button" class="btn btn--soft btn--sm" data-action="exit-impersonation">Voltar ao Admin</button>
        </div>`;
    } else {
      adminBannerEl.hidden = true;
      adminBannerEl.innerHTML = '';
    }
  }

  const picker = document.getElementById('month-picker');
  picker.hidden = !view.usesMonth;
  document.getElementById('month-label').textContent = monthLabel(currentMonth);
  document.getElementById('month-today').hidden = currentMonth === monthKey();
  document.title = `${view.title} • Zera`;
}

function render() {
  const authCtx = auth.getContext();

  if (!authCtx.authenticated) {
    appShell.hidden = true;
    authHost.hidden = false;
    document.title = 'Entrar • Zera';
    authHost.innerHTML = renderAuthScreen(auth);
    bindAuthScreen(authHost, auth, render);
    return;
  }

  // Sincroniza o store com a conta em visualização (própria ou inspecionada pelo admin)
  store.switchKey(storageKeyForUser(authCtx.viewingUser.id));

  authHost.hidden = true;
  authHost.innerHTML = '';
  appShell.hidden = false;

  const view = currentView();
  const ctx = context();
  applySettings(ctx.state.settings);
  renderChrome(view, authCtx);
  viewEl.innerHTML = view.render(ctx);
}

/* ------------------------------------------------------------------ */
/* Eventos                                                             */
/* ------------------------------------------------------------------ */

const GLOBAL_ACTIONS = {
  'prev-month': () => setMonth(addMonths(currentMonth, -1)),
  'next-month': () => setMonth(addMonths(currentMonth, 1)),
  'today-month': () => setMonth(monthKey()),
  'toggle-theme': () => store.updateSettings({ theme: store.getState().settings.theme === 'dark' ? 'light' : 'dark' }),
  'toggle-privacy': () => store.updateSettings({ privacy: !store.getState().settings.privacy }),
  'quick-add': () => openTransactionForm(store, { date: context().defaultDate() }),
  logout: () => {
    auth.logout();
    toast('Sessão encerrada.', { type: 'info' });
  },
  'exit-impersonation': () => {
    const { user } = auth.getContext();
    if (user) auth.switchViewingUser(user.id);
    window.location.hash = '#/admin';
  },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.closest('dialog')) return;
  const { action } = el.dataset;
  const view = currentView();
  if (viewEl.contains(el) && view.actions?.[action]) {
    view.actions[action](el, context(), viewEl, e);
  } else if (GLOBAL_ACTIONS[action]) {
    GLOBAL_ACTIONS[action]();
  }
});

viewEl.addEventListener('input', (e) => {
  const el = e.target.closest('[data-filter]');
  if (el) currentView().onFilter?.(el, context(), viewEl);
});

document.addEventListener('keydown', (e) => {
  if (!auth.getContext().authenticated) return;
  const typing = e.target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]');
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  const key = e.key.toLowerCase();
  if (key === 'n') {
    e.preventDefault();
    GLOBAL_ACTIONS['quick-add']();
  } else if (key === 'p') {
    GLOBAL_ACTIONS['toggle-privacy']();
  } else if (currentView().usesMonth && e.key === 'ArrowLeft') {
    GLOBAL_ACTIONS['prev-month']();
  } else if (currentView().usesMonth && e.key === 'ArrowRight') {
    GLOBAL_ACTIONS['next-month']();
  }
});

window.addEventListener('hashchange', () => {
  render();
  window.scrollTo({ top: 0 });
});

window.addEventListener('storage', (e) => {
  if (e.key?.startsWith('zera:')) window.location.reload();
});

store.subscribe(render);
auth.subscribe(render);
render();
