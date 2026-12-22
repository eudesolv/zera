/**
 * Tela: Parcelamentos — pagamento mensal e exibição exclusiva das parcelas em aberto no mês.
 * Quando o mensal (ou o parcelamento) está quitado, nenhum parcelamento fica à mostra neste mês;
 * só aparece no mês seguinte caso ainda tenha parcela ativa lá.
 */
import { getCard } from '../config/cards.js';
import {
  cardsSummaryForInstallments, installmentProjection, installmentsForMonth, installmentsSummary,
} from '../services/finance.js?v=4.4';
import { barChart } from '../ui/charts.js';
import {
  button, categoryIcon, categoryTag, dueText, emptyState, iconButton, money, pageHeader, progressBar, statCard, statusBadge,
} from '../ui/components.js';
import {
  deleteInstallment, openInstallmentForm, openPayCardForm, openPayInstallmentForm,
  openPayMonthInstallmentsForm, unpayMonthInstallmentsDialog,
} from '../ui/dialogs.js?v=4.4';
import { icon } from '../ui/icons.js';
import { addMonths, escapeHtml, monthLabel, monthShort, plural, sum } from '../utils.js';

let cardFilter = 'all';
let lastRenderedMonth = null;

function cardPill(cardValue) {
  const c = getCard(cardValue);
  return `<span class="card-pill" style="--card:${c.color}">${icon('card')}${escapeHtml(c.label)}</span>`;
}

function renderMonthBillCard(s, nextInfo, ctx) {
  const { month } = ctx;
  const { nextMonth, nextPendingCount, nextPendingTotal } = nextInfo;

  if (s.monthPending > 0) {
    return `
      <article class="card month-bill-card">
        <div class="month-bill-card__info">
          <span class="month-bill-card__icon">${icon('receipt')}</span>
          <div class="month-bill-card__text">
            <div class="month-bill-card__heading">
              <h2 class="card__title">Mensal de ${monthLabel(month)}</h2>
              <span class="badge badge--warning">${icon('clock')}${plural(s.monthPendingCount, 'parcela pendente', 'parcelas pendentes')}</span>
            </div>
            <p class="card__subtitle">
              ${s.monthPaid > 0
                ? `Total em ${monthShort(month)}: <strong>${money(s.monthTotal)}</strong> • Já pago: <strong>${money(s.monthPaid)}</strong>`
                : `Pague o mensal de <strong>${monthLabel(month)}</strong> para quitar as parcelas deste mês. Depois de quitado, nenhum parcelamento fica à mostra aqui.`}
            </p>
          </div>
        </div>
        <div class="month-bill-card__pay">
          <div class="month-bill-card__total">
            <span>Mensal a pagar</span>
            <strong>${money(s.monthPending)}</strong>
          </div>
          <div class="month-bill-card__actions">
            ${s.monthPaidCount > 0
              ? `<button type="button" class="btn btn--ghost btn--sm" data-action="unpay-month" title="Desfazer pagamentos deste mês">${icon('undo')}<span>Desfazer pagos (${s.monthPaidCount})</span></button>`
              : ''}
            <button type="button" class="btn btn--success" data-action="pay-month">
              ${icon('check')}<span>Pagar mensal</span>
            </button>
          </div>
        </div>
      </article>`;
  }

  if (s.monthIsPaid) {
    return `
      <article class="card month-bill-card is-paid">
        <div class="month-bill-card__info">
          <span class="month-bill-card__icon">${icon('checkCircle')}</span>
          <div class="month-bill-card__text">
            <div class="month-bill-card__heading">
              <h2 class="card__title">Mensal de ${monthLabel(month)} quitado</h2>
              <span class="badge badge--success">${icon('check')}Quitado neste mês</span>
            </div>
            <p class="card__subtitle">
              ${plural(s.monthPaidCount, 'parcela paga', 'parcelas pagas')} (${money(s.monthTotal)}) •
              ${nextPendingCount > 0
                ? `As próximas parcelas (${money(nextPendingTotal)}) aparecem somente em <strong>${monthLabel(nextMonth)}</strong>.`
                : 'Nenhum parcelamento pendente para o mês seguinte.'}
            </p>
          </div>
        </div>
        <div class="month-bill-card__pay">
          <div class="month-bill-card__total">
            <span>Mensal a pagar</span>
            <strong>${money(0)}</strong>
          </div>
          <div class="month-bill-card__actions">
            <button type="button" class="btn btn--ghost btn--sm" data-action="unpay-month">
              ${icon('undo')}<span>Desfazer pagamento mensal</span>
            </button>
          </div>
        </div>
      </article>`;
  }

  return '';
}

function renderPendingCardsSection(pendingCards, ctx) {
  const hasRealCard = pendingCards.some((c) => c.cardKey !== 'sem-cartao');
  if (!hasRealCard && pendingCards.length <= 1) return '';
  const { month } = ctx;

  return `
    <article class="card">
      <header class="card__header">
        <div>
          <h2 class="card__title">Mensal por cartão • ${monthLabel(month)}</h2>
          <p class="card__subtitle">Se preferir, quite o mensal de um cartão específico em <strong>${monthLabel(month)}</strong></p>
        </div>
      </header>
      <ul class="list list--card card-summary-list">
        ${pendingCards.map((cg) => `
          <li class="list-item card-summary-item">
            <span class="cat-icon" style="--cat:${cg.card.color}">${icon('card')}</span>
            <div class="list-item__main">
              <strong>${escapeHtml(cg.card.label)}</strong>
              <span class="muted">
                ${plural(cg.monthPendingCount, 'parcela pendente', 'parcelas pendentes')} no mês •
                Falta no cartão: ${money(cg.totalRemaining)}
              </span>
            </div>
            <div class="list-item__end">
              <span class="small muted">Mensal de ${monthShort(month)}</span>
              <strong>${money(cg.monthPending)}</strong>
            </div>
            <div class="list-item__actions">
              <button type="button" class="btn btn--success btn--sm" data-action="pay-card" data-card="${escapeHtml(cg.cardKey)}">
                ${icon('check')}<span>Pagar cartão</span>
              </button>
            </div>
          </li>`).join('')}
      </ul>
    </article>`;
}

function renderCard(entry, ctx) {
  const { inst, info, number, dueDate, status } = entry;
  const variant = status === 'overdue' ? 'danger' : 'violet';
  const remainingAfterThis = Math.max(0, info.remainingCount - 1);

  return `
    <article class="inst-card">
      <header class="inst-card__header">
        ${categoryIcon('expense', inst.category, 'cat-icon--lg')}
        <div class="inst-card__title">
          <h3>${escapeHtml(inst.description)}</h3>
          <div class="inst-card__tags">
            ${cardPill(inst.card)}
            ${categoryTag('expense', inst.category)}
          </div>
        </div>
        <div class="inst-card__menu">
          ${iconButton('edit', { action: 'edit-inst', label: 'Editar', attrs: `data-id="${inst.id}"` })}
          ${iconButton('trash', { action: 'delete-inst', label: 'Excluir', variant: 'danger', attrs: `data-id="${inst.id}"` })}
        </div>
      </header>

      <div class="inst-card__remaining">
        <div>
          <span class="muted">Mensal de ${monthShort(ctx.month)}</span>
          <strong>${money(inst.installmentAmount)}</strong>
        </div>
        <div class="inst-card__count">
          <strong>${number}/${info.total}</strong>
          <span class="muted">${remainingAfterThis > 0 ? `faltam +${plural(remainingAfterThis, 'mês', 'meses')}` : 'última parcela'}</span>
        </div>
      </div>

      <div class="inst-card__progress">
        ${progressBar(info.progress, { variant })}
        <div class="inst-card__progress-label">
          <span>${info.paid} de ${info.total} pagas</span>
          <span>Falta ${money(info.remainingAmount)}</span>
        </div>
      </div>

      <dl class="inst-card__details">
        <div><dt>Parcela</dt><dd>${money(inst.installmentAmount)}</dd></div>
        <div><dt>Total</dt><dd>${money(info.totalAmount)}</dd></div>
        <div><dt>Início</dt><dd>${monthShort(inst.firstMonth)}</dd></div>
        <div><dt>Término</dt><dd>${monthShort(info.endMonth)}</dd></div>
      </dl>
      ${inst.notes ? `<p class="inst-card__notes">${escapeHtml(inst.notes)}</p>` : ''}

      <footer class="inst-card__footer">
        ${statusBadge(status, `${number}ª parcela: ${dueText(dueDate, status, ctx.today).toLowerCase()}`)}
        <div class="inst-card__actions">
          <button type="button" class="btn btn--success btn--sm" data-action="pay-inst" data-id="${inst.id}">
            ${icon('check')}<span>Pagar parcela</span>
          </button>
        </div>
      </footer>
    </article>`;
}

export const installmentsView = {
  id: 'parcelas',
  title: 'Parcelamentos',
  usesMonth: true,

  render(ctx) {
    const { state, month, today } = ctx;

    if (lastRenderedMonth !== null && lastRenderedMonth !== month) {
      cardFilter = 'all';
    }
    lastRenderedMonth = month;

    const s = installmentsSummary(state, month, today);
    const nextMonth = addMonths(month, 1);
    const nextPending = installmentsForMonth(state, nextMonth, today).filter((x) => !x.paid);
    const nextInfo = {
      nextMonth,
      nextPendingCount: nextPending.length,
      nextPendingTotal: sum(nextPending, (x) => x.amount),
    };

    const allCardGroups = cardsSummaryForInstallments(state, month, today);
    const pendingCardGroups = allCardGroups.filter((c) => c.monthPending > 0);

    if (cardFilter !== 'all' && !pendingCardGroups.some((c) => c.cardKey === cardFilter)) {
      cardFilter = 'all';
    }

    const pendingOfMonth = installmentsForMonth(state, month, today).filter((item) => !item.paid);
    const matchesCard = (inst) => cardFilter === 'all' || (inst.card || 'sem-cartao') === cardFilter;
    const shown = pendingOfMonth.filter((item) => matchesCard(item.inst));

    let content = '';
    if (!state.installments.length) {
      content = emptyState({
        icon: 'card',
        title: 'Nenhum parcelamento cadastrado',
        text: 'Cadastre compras parceladas, pague o mensal de cada mês e acompanhe quando as cobranças chegam ao fim.',
        actions: button('Novo parcelamento', { action: 'new-inst', ic: 'plus' }),
      });
    } else if (shown.length) {
      content = `<div class="inst-grid">${shown.map((entry) => renderCard(entry, ctx)).join('')}</div>`;
    } else if (s.monthIsPaid) {
      content = emptyState({
        icon: 'checkCircle',
        title: `Tudo pago em ${monthLabel(month)}`,
        text: nextInfo.nextPendingCount > 0
          ? `Nenhum parcelamento fica à mostra após quitar o mês. Em ${monthLabel(nextMonth)} há ${plural(nextInfo.nextPendingCount, 'parcela')}.`
          : 'Todos os parcelamentos deste mês foram quitados e não há cobrança para o mês seguinte.',
        actions: nextInfo.nextPendingCount > 0
          ? button(`Ver ${monthShort(nextMonth)}`, { action: 'go-next-month', variant: 'ghost', ic: 'chevronRight' })
          : button('Novo parcelamento', { action: 'new-inst', variant: 'ghost', ic: 'plus' }),
      });
    } else if (s.activeCount === 0) {
      content = emptyState({
        icon: 'checkCircle',
        title: 'Todos os parcelamentos quitados',
        text: `Nenhum parcelamento pendente em ${monthLabel(month)}.`,
        actions: button('Novo parcelamento', { action: 'new-inst', ic: 'plus' }),
      });
    } else {
      content = emptyState({
        icon: 'calendar',
        title: `Nenhum parcelamento em ${monthLabel(month)}`,
        text: nextInfo.nextPendingCount > 0
          ? `Não há cobrança em aberto neste mês. Em ${monthLabel(nextMonth)} há ${plural(nextInfo.nextPendingCount, 'parcela')}.`
          : 'Cada parcelamento aparece somente nos meses em que possui parcela em aberto.',
        actions: nextInfo.nextPendingCount > 0
          ? button(`Ver ${monthShort(nextMonth)}`, { action: 'go-next-month', variant: 'ghost', ic: 'chevronRight' })
          : button('Novo parcelamento', { action: 'new-inst', ic: 'plus' }),
      });
    }

    const projection = s.monthPendingCount > 0 ? installmentProjection(state, month, 12) : [];

    return `
      ${pageHeader({
        title: 'Parcelamentos',
        subtitle: `Mensal de <strong>${monthLabel(month)}</strong> • quando quitado, nenhum parcelamento fica à mostra neste mês`,
        actions: `
          ${s.monthPending > 0 ? button('Pagar mensal', { action: 'pay-month', variant: 'success', ic: 'check' }) : ''}
          ${button('Novo parcelamento', { action: 'new-inst', ic: 'plus' })}`,
      })}
      ${renderMonthBillCard(s, nextInfo, ctx)}
      <section class="stats stats--4">
        ${statCard({
          label: `Mensal de ${monthShort(month)}`,
          icon: 'calendar',
          variant: s.monthPending > 0 ? 'warning' : 'income',
          value: money(s.monthPending),
          footer: s.monthPending > 0
            ? (s.monthPaid > 0 ? `Total do mês: ${money(s.monthTotal)}` : `${plural(s.monthPendingCount, 'parcela')} neste mês`)
            : (s.monthTotal ? `<span>Mensal quitado (${money(s.monthTotal)})</span>` : 'Nenhuma neste mês'),
        })}
        ${statCard({
          label: 'Total que falta (geral)',
          icon: 'card',
          variant: 'violet',
          value: money(s.totalRemaining),
          footer: s.remainingParcels ? `${plural(s.remainingParcels, 'parcela')} restantes` : 'Tudo quitado',
        })}
        ${statCard({
          label: 'Parcelamentos ativos',
          icon: 'list',
          variant: 'primary',
          value: `<span>${s.activeCount}</span>`,
          footer: s.overdueCount ? `<b class="text-danger">${plural(s.overdueCount, 'parcela atrasada', 'parcelas atrasadas')}</b>` : 'Nenhuma parcela atrasada',
        })}
        ${statCard({
          label: 'Livre das parcelas em',
          icon: 'flag',
          variant: 'income',
          value: `<span>${s.lastEndMonth ? monthShort(s.lastEndMonth) : '—'}</span>`,
          footer: s.lastEndMonth ? monthLabel(s.lastEndMonth) : 'Sem parcelas ativas',
        })}
      </section>
      ${pendingCardGroups.length > 1 ? `
        <div class="inst-toolbar">
          <span class="muted small">Mostrando ${plural(shown.length, 'parcelamento')} em aberto em <strong>${monthLabel(month)}</strong></span>
          <select class="input input--auto" data-filter="card" aria-label="Filtrar por cartão">
            <option value="all" ${cardFilter === 'all' ? 'selected' : ''}>Todos os cartões (${pendingCardGroups.length})</option>
            ${pendingCardGroups.map((cg) => `<option value="${escapeHtml(cg.cardKey)}" ${cardFilter === cg.cardKey ? 'selected' : ''}>${escapeHtml(cg.card.label)} (${money(cg.monthPending).replace(/<[^>]+>/g, '')})</option>`).join('')}
          </select>
        </div>` : ''}
      ${content}
      ${renderPendingCardsSection(pendingCardGroups, ctx)}
      ${projection.length ? `
        <article class="card card--chart-sm">
          <header class="card__header"><div><h2 class="card__title">Projeção dos próximos meses</h2><p class="card__subtitle">Próximos 12 meses a partir de ${monthLabel(month)}</p></div></header>
          ${barChart({
            labels: projection.map((p) => monthShort(p.month)),
            series: [{ name: 'Parcelas', className: 'is-violet', values: projection.map((p) => p.total) }],
            width: 640,
            height: 170,
            highlight: 0,
            className: 'chart--compact',
          })}
        </article>` : ''}`;
  },

  onFilter(el, ctx) {
    if (el.dataset.filter === 'card') {
      cardFilter = el.value;
      ctx.rerender();
    }
  },

  actions: {
    'new-inst': (el, ctx) => openInstallmentForm(ctx.store, { month: ctx.month }),
    'go-next-month': (el, ctx) => {
      ctx.setMonth(addMonths(ctx.month, 1));
    },
    'pay-month': (el, ctx) => {
      openPayMonthInstallmentsForm(ctx.store, ctx.month, ctx.today);
    },
    'unpay-month': (el, ctx) => {
      unpayMonthInstallmentsDialog(ctx.store, ctx.month, ctx.today);
    },
    'pay-card': (el, ctx) => {
      const groups = cardsSummaryForInstallments(ctx.state, ctx.month, ctx.today);
      const cg = groups.find((g) => g.cardKey === el.dataset.card);
      if (cg) openPayCardForm(ctx.store, cg, ctx.month, ctx.today);
    },
    'pay-inst': (el, ctx) => {
      const inst = ctx.state.installments.find((i) => i.id === el.dataset.id);
      if (inst) openPayInstallmentForm(ctx.store, inst, ctx.today, { month: ctx.month });
    },
    'edit-inst': (el, ctx) => {
      const inst = ctx.state.installments.find((i) => i.id === el.dataset.id);
      if (inst) openInstallmentForm(ctx.store, { inst, month: ctx.month });
    },
    'delete-inst': (el, ctx) => {
      const inst = ctx.state.installments.find((i) => i.id === el.dataset.id);
      if (inst) deleteInstallment(ctx.store, inst);
    },
  },
};
