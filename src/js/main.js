/**
 * Ponto de entrada do Zera.
 * Responsável por: autenticação em nuvem (Supabase) com sincronização
 * automática PC ↔ Celular, modo Administrador, roteamento por hash,
 * seletor de mês, tema e atalhos de teclado.
 */
import { buildSampleData } from './data/sample.js';
import { setupBackButton, syncScreenSecurity, syncSystemBars } from './platform.js';
import { createAuth } from './services/auth.js?v=4.5';
import { createStore, storageKeyForUser } from './store.js?v=4.4';
import { openTransactionForm } from './ui/dialogs.js?v=4.4';
import { setupBottomNav } from './ui/bottom-nav.js?v=1.0';
import { icon } from './ui/icons.js';
import { confirmDialog } from './ui/modal.js';
import { showRecoveryKeyModal } from './ui/recovery.js';
import { maybeStartTutorial, syncTutorialSpotlight } from './ui/tutorial.js';
import { applyAppearance, cachedAppearance } from './ui/theme.js?v=4.5';
import { toast } from './ui/toast.js';
import {
  addMonths, escapeHtml, monthKey, monthLabel, monthShort, todayISO,
} from './utils.js';
import { adminView, bindAuthScreen, renderAuthScreen } from './views/auth.js?v=4.2';
import { billsView } from './views/bills.js?v=4.4';
import { dashboardView } from './views/dashboard.js?v=4.5';
import { horizonView } from './views/horizon.js?v=4.4';
import { installmentsView } from './views/installments.js?v=4.4';
import { piggyView } from './views/piggy.js?v=4.4';
import { settingsView } from './views/settings.js?v=4.6';
import { transactionsView } from './views/transactions.js?v=4.4';

const ROUTES = {
  '/': dashboardView,
  '/lancamentos': transactionsView,
  '/contas': billsView,
  '/parcelas': installmentsView,
  '/cofrinho': piggyView,
  '/horizonte': horizonView,
  '/config': settingsView,
  '/admin': adminView,
};

const auth = createAuth(window.localStorage, { cloud: true });
await auth.init();

const initialAuth = auth.getContext();
const store = createStore(
  window.localStorage,
  storageKeyForUser(initialAuth.user?.id),
);

const appShell = document.querySelector('.app');
const authHost = document.getElementById('auth-root');
const viewEl = document.getElementById('view');
const bottomNav = setupBottomNav(document.querySelector('.bottom-nav'));
let currentMonth = sessionStorage.getItem('zera:month') || monthKey();
let syncTimer = null;

const currentRoute = () => {
  const path = window.location.hash.replace(/^#/, '') || '/';
  return ROUTES[path] ? path : '/';
};
const currentView = () => ROUTES[currentRoute()];

/* ------------------------------------------------------------------ */
/* Sincronização automática com o Supabase                             */
/* ------------------------------------------------------------------ */

function scheduleCloudPush() {
  if (!auth.isCloud() || !auth.getContext().authenticated) return;
  clearTimeout(syncTimer);
  setSyncIndicator('saving');
  syncTimer = setTimeout(async () => {
    try {
      await auth.pushCloudData(store.getState());
      setSyncIndicator('saved');
    } catch (err) {
      console.error('[Zera] Erro ao sincronizar com Supabase:', err);
      setSyncIndicator('error', err.message);
    }
  }, 350);
}

function setSyncIndicator(state, detail = '') {
  const el = document.getElementById('sync-status');
  if (!el) return;
  const map = {
    saved: ['Nuvem sincronizada', 'is-ok'],
    saving: ['Salvando...', 'is-saving'],
    error: ['Offline (salvo local)', 'is-err'],
  };
  const [label, cls] = map[state] ?? map.saved;
  el.className = `sync-pill ${cls}`;
  el.textContent = label;
  el.title = detail || 'Sincronizado automaticamente entre computador e celular via Supabase';
}

// Ao voltar para a aba/celular (ex.: editou no PC e abriu no telefone), puxa a versão mais recente da nuvem
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  if (!auth.isCloud() || !auth.getContext().authenticated || syncTimer) return;
  try {
    const remoteData = await auth.pullCloudData();
    if (remoteData && remoteData.updatedAt && remoteData.updatedAt !== store.getState().updatedAt) {
      store.replaceAll(remoteData, { remote: true });
    }
  } catch { /* mantém dados em cache se estiver sem sinal */ }
});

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
  toast('Dados de exemplo carregados');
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

function applySettings(settings) {
  const { theme, privacy, allowScreenshots } = settings;
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.classList.toggle('privacy', privacy);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#141415' : '#f7f4ee');
  applyAppearance(settings);
  syncSystemBars(theme);
  syncScreenSecurity(allowScreenshots);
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
  bottomNav.sync({ animate: true });

  document.querySelectorAll('[data-admin-only]').forEach((el) => {
    el.hidden = !authCtx.isAdmin;
  });

  const userBadge = document.getElementById('sidebar-user');
  if (userBadge && authCtx.user) {
    userBadge.innerHTML = `
      <span class="user-chip__avatar">${icon(authCtx.isAdmin ? 'shield' : 'user')}</span>
      <span class="user-chip__info">
        <strong>${escapeHtml(authCtx.user.name)}</strong>
        <small>@${escapeHtml(authCtx.user.username)}</small>
      </span>
      <button type="button" class="icon-btn" data-action="logout" title="Sair / Trocar conta" aria-label="Sair">${icon('logOut')}</button>`;
  }

  const picker = document.getElementById('month-picker');
  picker.hidden = !view.usesMonth;
  const labelEl = document.getElementById('month-label');
  labelEl.innerHTML = `<span class="month-picker__full">${escapeHtml(monthLabel(currentMonth))}</span><span class="month-picker__short">${escapeHtml(monthShort(currentMonth))}</span>`;
  document.getElementById('month-today').hidden = currentMonth === monthKey();
  document.title = `${view.title} • Zera`;
}

function render() {
  const authCtx = auth.getContext();

  if (!authCtx.authenticated) {
    applyAppearance(cachedAppearance());
    syncScreenSecurity(false);
    appShell.hidden = true;
    authHost.hidden = false;
    document.title = 'Entrar • Zera';
    authHost.innerHTML = renderAuthScreen(auth);
    bindAuthScreen(authHost, auth, render);
    return;
  }

  store.switchKey(storageKeyForUser(authCtx.user.id));

  authHost.hidden = true;
  authHost.innerHTML = '';
  appShell.hidden = false;

  const view = currentView();
  const ctx = context();
  applySettings(ctx.state.settings);
  renderChrome(view, authCtx);
  viewEl.innerHTML = view.render(ctx);
  bottomNav.sync({ animate: false });

  const recoveryKey = auth.consumePendingRecoveryKey();
  if (recoveryKey) {
    showRecoveryKeyModal(recoveryKey, { onClose: () => maybeStartTutorial(authCtx) });
  } else {
    maybeStartTutorial(authCtx);
  }
  syncTutorialSpotlight();
}

/* ------------------------------------------------------------------ */
/* Eventos                                                             */
/* ------------------------------------------------------------------ */

const SIDEBAR_STORAGE_KEY = 'zera:sidebar-collapsed';

function syncSidebarToggleUI() {
  const collapsed = document.documentElement.classList.contains('sidebar-collapsed');
  document.querySelectorAll('[data-action="toggle-sidebar"]').forEach((btn) => {
    btn.setAttribute('aria-expanded', String(!collapsed));
  });
}

function toggleSidebar() {
  const collapsed = document.documentElement.classList.toggle('sidebar-collapsed');
  try {
    localStorage.setItem(SIDEBAR_STORAGE_KEY, collapsed ? '1' : '0');
  } catch { /* ignora */ }
  syncSidebarToggleUI();
}

const GLOBAL_ACTIONS = {
  'prev-month': () => setMonth(addMonths(currentMonth, -1)),
  'next-month': () => setMonth(addMonths(currentMonth, 1)),
  'today-month': () => setMonth(monthKey()),
  'toggle-sidebar': toggleSidebar,
  'toggle-theme': () => store.updateSettings({ theme: store.getState().settings.theme === 'dark' ? 'light' : 'dark' }),
  'toggle-privacy': () => store.updateSettings({ privacy: !store.getState().settings.privacy }),
  'quick-add': () => openTransactionForm(store, { date: context().defaultDate() }),
  logout: async () => {
    await auth.logout();
    toast('Sessão encerrada', { type: 'info' });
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

viewEl.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change-action]');
  if (!el) return;
  currentView().actions?.[el.dataset.changeAction]?.(el, context(), viewEl, e);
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
  document.querySelector('.main')?.scrollTo({ top: 0 });
});

setupBackButton();
syncSidebarToggleUI();
store.subscribe((_state, meta) => {
  render();
  if (!meta?.remote) scheduleCloudPush();
});
auth.subscribe(render);
render();
