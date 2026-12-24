/**
 * Tutorial inicial interativo (tour guiado por todas as telas do Zera).
 * O usuário pode avançar, voltar ou pular a qualquer momento, e rever em Configurações.
 */
import { escapeHtml } from '../utils.js';
import { icon } from './icons.js';

const TUTORIAL_KEY_PREFIX = 'zera:tutorial:v1';
const storageKeyFor = (userId) => (userId ? `${TUTORIAL_KEY_PREFIX}:${userId}` : TUTORIAL_KEY_PREFIX);

const isMobile = () => window.matchMedia('(max-width: 900px)').matches;

const STEPS = [
  {
    route: '/',
    icon: 'dashboard',
    title: 'Visão geral das suas finanças',
    text: 'Acompanhe seu Total em conta (saldo + Cofrinho), entradas, saídas, gráficos por categoria e os próximos vencimentos do mês.',
    tip: 'Os cartões se atualizam automaticamente ao mudar de mês.',
    target: () => document.querySelector('#view .stats') || document.querySelector('#view'),
    preferCard: 'bottom',
  },
  {
    route: '/',
    icon: 'eye',
    title: 'Mês, privacidade e tema',
    text: 'Alterne entre meses pelo seletor superior, borre valores em locais públicos com o botão de olho e mude entre tema escuro e claro.',
    tip: 'No PC: atalhos ← / → mudam o mês e a tecla P ativa o modo privacidade.',
    target: () => document.querySelector('.topbar'),
    preferCard: 'bottom',
  },
  {
    route: '/lancamentos',
    icon: 'list',
    title: 'Lançamentos e lançamentos futuros',
    text: 'Registre entradas, saídas (dinheiro/Pix ou cartão), filtre por categoria e agende Lançamentos futuros já validados no saldo.',
    tip: 'Toque no botão + central (ou tecle N no PC) para adicionar rápido de qualquer tela.',
    target: () => (isMobile()
      ? document.querySelector('.bottom-nav__fab')
      : document.querySelector('html:not(.sidebar-collapsed) .sidebar [data-route="/lancamentos"]') || document.querySelector('#view .page-header')),
    preferCard: () => (isMobile() ? 'top' : 'bottom'),
  },
  {
    route: '/contas',
    icon: 'calendar',
    title: 'Contas mensais recorrentes',
    text: 'Organize aluguel, luz, internet e assinaturas com dia de vencimento. Quite uma conta individualmente ou pague todas do mês de uma vez.',
    tip: 'Cada pagamento desconta automaticamente do saldo da conta.',
    target: () => (isMobile()
      ? document.querySelector('#view .page-header') || document.querySelector('#view')
      : document.querySelector('html:not(.sidebar-collapsed) .sidebar [data-route="/contas"]') || document.querySelector('#view .page-header')),
    preferCard: 'bottom',
  },
  {
    route: '/parcelas',
    icon: 'card',
    title: 'Parcelamentos e cartões',
    text: 'Controle compras parceladas por cartão, pague o mensal completo ou por cartão específico e veja a projeção dos próximos 12 meses.',
    tip: 'Ao quitar o mês, as parcelas pagas ficam ocultas até a próxima fatura.',
    target: () => (isMobile()
      ? document.querySelector('.bottom-nav [data-route="/parcelas"]')
      : document.querySelector('html:not(.sidebar-collapsed) .sidebar [data-route="/parcelas"]') || document.querySelector('#view .page-header')),
    preferCard: () => (isMobile() ? 'top' : 'bottom'),
  },
  {
    route: '/cofrinho',
    icon: 'piggy',
    title: 'Cofrinho (reserva separada)',
    text: 'Guarde valores com meta definida ou transfira do saldo da conta. Tudo soma no Total em conta sem entrar como gasto do mês.',
    tip: 'No celular, acesse o Cofrinho pelo ícone de porquinho na barra superior.',
    target: () => (isMobile()
      ? document.querySelector('.topbar [data-route="/cofrinho"]')
      : document.querySelector('html:not(.sidebar-collapsed) .sidebar [data-route="/cofrinho"]') || document.querySelector('#view .page-header')),
    preferCard: 'bottom',
  },
  {
    route: '/horizonte',
    icon: 'trendingDown',
    title: 'Fim das contas (até zerar)',
    text: 'Visualize a curva de queda dos seus parcelamentos e contas com prazo até o mês de quitação total — marcado como Zero dívidas.',
    tip: 'Você também pode somar contas fixas contínuas na curva para planejar.',
    target: () => (isMobile()
      ? document.querySelector('.bottom-nav [data-route="/horizonte"]')
      : document.querySelector('html:not(.sidebar-collapsed) .sidebar [data-route="/horizonte"]') || document.querySelector('#view .page-header')),
    preferCard: () => (isMobile() ? 'top' : 'bottom'),
  },
  {
    route: '/config',
    icon: 'settings',
    title: 'Configurações, segurança e backup',
    text: 'Personalize sua cor de destaque, gere sua Chave de Recuperação de senha, exporte backups em JSON/CSV e gerencie sessões.',
    tip: 'Você pode rever este tutorial quando quiser aqui em Configurações.',
    target: () => (isMobile()
      ? document.querySelector('.topbar [data-route="/config"]')
      : document.querySelector('html:not(.sidebar-collapsed) .sidebar [data-route="/config"]') || document.querySelector('#view .page-header')),
    preferCard: 'bottom',
  },
];

let activeTour = null;

export const isTutorialOpen = () => Boolean(activeTour);

export function hasCompletedTutorial(userId) {
  try {
    return localStorage.getItem(storageKeyFor(userId)) === '1';
  } catch {
    return true;
  }
}

function markCompleted(userId) {
  try {
    localStorage.setItem(storageKeyFor(userId), '1');
  } catch { /* ignora */ }
}

function positionSpotlightAndCard() {
  if (!activeTour) return;
  const { stepIndex, spotlight, card } = activeTour;
  const step = STEPS[stepIndex];
  const el = step.target?.();

  if (!el) {
    spotlight.hidden = true;
    card.dataset.pos = 'center';
    return;
  }

  const r = el.getBoundingClientRect();
  if (r.width === 0 || r.height === 0) {
    spotlight.hidden = true;
    card.dataset.pos = 'center';
    return;
  }

  const pad = 6;
  const top = Math.max(4, r.top - pad);
  const left = Math.max(4, r.left - pad);
  const right = Math.min(document.documentElement.clientWidth - 4, r.right + pad);

  const preferredPos = typeof step.preferCard === 'function' ? step.preferCard() : step.preferCard;
  if (preferredPos === 'top') {
    card.dataset.pos = 'top';
  } else if (top > window.innerHeight * 0.45) {
    card.dataset.pos = 'top';
  } else {
    card.dataset.pos = 'bottom';
  }

  let bottom = Math.min(window.innerHeight - 4, r.bottom + pad);
  if (card.dataset.pos === 'bottom') {
    const cardRect = card.getBoundingClientRect();
    if (cardRect.top > top + 80) {
      bottom = Math.min(bottom, cardRect.top - 10);
    }
  }

  const width = Math.max(40, right - left);
  const height = Math.max(36, bottom - top);

  spotlight.hidden = false;
  spotlight.style.top = `${top}px`;
  spotlight.style.left = `${left}px`;
  spotlight.style.width = `${width}px`;
  spotlight.style.height = `${height}px`;
}

export function syncTutorialSpotlight() {
  if (!activeTour) return;
  requestAnimationFrame(positionSpotlightAndCard);
}

function closeTour({ restoreHome = true } = {}) {
  if (!activeTour) return;
  const { root, userId, startRoute, onKey, onResize } = activeTour;
  markCompleted(userId);
  window.removeEventListener('keydown', onKey);
  window.removeEventListener('resize', onResize);
  activeTour = null;

  root.classList.add('is-closing');
  setTimeout(() => root.remove(), 180);

  if (restoreHome) {
    const targetHash = `#${startRoute || '/'}`;
    if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    }
  }
}

function renderStep() {
  if (!activeTour) return;
  const { stepIndex, card } = activeTour;
  const step = STEPS[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === STEPS.length - 1;

  const targetHash = `#${step.route}`;
  if ((window.location.hash || '#/') !== targetHash) {
    window.location.hash = targetHash;
  }

  const dots = STEPS.map((_, i) => `<span class="tour-dot ${i === stepIndex ? 'is-active' : ''}"></span>`).join('');

  card.innerHTML = `
    <div class="tour-card__head">
      <span class="tour-card__badge">
        ${icon(step.icon)}
        <span>Passo ${stepIndex + 1} de ${STEPS.length}</span>
      </span>
      <button type="button" class="tour-skip" data-tour-skip>Pular tutorial</button>
    </div>
    <h3 class="tour-card__title">${escapeHtml(step.title)}</h3>
    <p class="tour-card__text">${escapeHtml(step.text)}</p>
    ${step.tip ? `<p class="tour-card__tip">${icon('sparkles')}<span>${escapeHtml(step.tip)}</span></p>` : ''}
    <div class="tour-card__footer">
      <div class="tour-dots" aria-hidden="true">${dots}</div>
      <div class="tour-card__actions">
        ${!isFirst ? '<button type="button" class="btn btn--ghost btn--sm" data-tour-prev>Anterior</button>' : ''}
        <button type="button" class="btn btn--primary btn--sm" data-tour-next>
          <span>${isLast ? 'Concluir' : 'Próximo'}</span>
          ${isLast ? icon('check') : icon('chevronRight')}
        </button>
      </div>
    </div>`;

  window.scrollTo({ top: 0, behavior: 'instant' });
  document.querySelector('.main')?.scrollTo({ top: 0 });
  requestAnimationFrame(() => {
    positionSpotlightAndCard();
    card.querySelector('[data-tour-next]')?.focus();
  });
}

export function startTutorial({ userId = null, restoreStartRoute = true } = {}) {
  if (activeTour) return;
  const startRoute = restoreStartRoute ? (window.location.hash.replace(/^#/, '') || '/') : '/';

  const root = document.createElement('div');
  root.className = 'tour-layer';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-modal', 'true');
  root.setAttribute('aria-label', 'Tutorial inicial do Zera');

  const spotlight = document.createElement('div');
  spotlight.className = 'tour-spotlight';

  const card = document.createElement('article');
  card.className = 'tour-card';

  root.append(spotlight, card);
  document.body.append(root);

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeTour({ restoreHome: true });
    } else if (e.key === 'ArrowRight' && activeTour) {
      if (activeTour.stepIndex < STEPS.length - 1) {
        activeTour.stepIndex += 1;
        renderStep();
      } else {
        closeTour({ restoreHome: true });
      }
    } else if (e.key === 'ArrowLeft' && activeTour && activeTour.stepIndex > 0) {
      activeTour.stepIndex -= 1;
      renderStep();
    }
  };
  const onResize = () => syncTutorialSpotlight();

  activeTour = {
    root,
    spotlight,
    card,
    userId,
    startRoute,
    stepIndex: 0,
    onKey,
    onResize,
  };

  root.addEventListener('click', (e) => {
    if (e.target.closest('[data-tour-skip]')) {
      closeTour({ restoreHome: true });
      return;
    }
    if (e.target.closest('[data-tour-prev]') && activeTour.stepIndex > 0) {
      activeTour.stepIndex -= 1;
      renderStep();
      return;
    }
    if (e.target.closest('[data-tour-next]')) {
      if (activeTour.stepIndex < STEPS.length - 1) {
        activeTour.stepIndex += 1;
        renderStep();
      } else {
        closeTour({ restoreHome: true });
      }
    }
  });

  window.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  renderStep();
}

export function maybeStartTutorial(authCtx) {
  if (!authCtx?.authenticated || authCtx.isAdmin) return;
  if (activeTour || document.querySelector('dialog[open]')) return;
  if (hasCompletedTutorial(authCtx.user?.id)) return;
  startTutorial({ userId: authCtx.user?.id, restoreStartRoute: false });
}
