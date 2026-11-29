/**
 * Tela: Parcelamentos — quanto ainda falta pagar e gestão por cartão.
 */
import { getCard } from '../config/cards.js';
import {
  cardsSummaryForInstallments, installmentInfo, installmentProjection, installmentsSummary,
} from '../services/finance.js';
import { barChart } from '../ui/charts.js';
import {
  button, categoryIcon, categoryTag, dueText, emptyState, iconButton, money, pageHeader, progressBar, statCard, statusBadge,
} from '../ui/components.js';
import {
  deleteInstallment, openInstallmentForm, openPayCardForm, openPayInstallmentForm, undoInstallment, unpayCardMonthDialog,
} from '../ui/dialogs.js';
import { icon } from '../ui/icons.js';
import { escapeHtml, monthLabel, monthShort, plural } from '../utils.js';

let tab = 'active'; // 'active' | 'card-paid' | 'finished' | 'all'
let cardFilter = 'all';

function cardPill(cardValue) {
  const c = getCard(cardValue);
  return `<span class="card-pill" style="--card:${c.color}">${icon('card')}${escapeHtml(c.label)}</span>`;
}

function renderCardSummarySection(cards, ctx) {
  if (!cards.length) return '';
  const { month } = ctx;

  return `
    <article class="card">
      <header class="card__header">
        <div>
          <h2 class="card__title">Cartões utilizados • Cartão pago</h2>
          <p class="card__subtitle">Veja todo o valor colocado em cada cartão e marque a fatura de <strong>${monthLabel(month)}</strong> como paga</p>
        </div>
      </header>
      <ul class="list list--card card-summary-list">
        ${cards.map((cg) => `
          <li class="list-item card-summary-item ${cg.isPaid ? 'is-paid' : ''}">
            <span class="cat-icon" style="--cat:${cg.card.color}">${icon('card')}</span>
            <div class="list-item__main">
              <strong>
                ${escapeHtml(cg.card.label)}
                ${cg.isPaid ? `<span class="badge badge--success">${icon('check')}Cartão pago</span>` : ''}
              </strong>
              <span class="muted">
                ${plural(cg.count, 'parcelamento')} •
                Fatura em ${monthShort(month)}: <b>${money(cg.monthTotal)}</b> •
                Falta no cartão: ${money(cg.totalRemaining)}
              </span>
            </div>
            <div class="list-item__end">
              <span class="small muted">Total colocado no cartão</span>
              <strong>${money(cg.totalPlaced)}</strong>
            </div>
            <div class="list-item__actions">
              ${cg.monthPending > 0
                ? `<button type="button" class="btn btn--success btn--sm" data-action="pay-card" data-card="${escapeHtml(cg.cardKey)}">${icon('check')}<span>Cartão pago</span></button>`
                : `
                  <span class="paid-tag">${icon('checkCircle')}Cartão pago</span>
                  ${cg.canUndoMonth ? iconButton('undo', { action: 'unpay-card', label: 'Desfazer pagamento do mês', attrs: `data-card="${escapeHtml(cg.cardKey)}"` }) : ''}
                `}
            </div>
          </li>`).join('')}
      </ul>
    </article>`;
}

function renderCard(inst, ctx) {
  const info = installmentInfo(inst, ctx.today);
  const variant = info.finished ? 'success' : info.status === 'overdue' ? 'danger' : '';
  return `
    <article class="inst-card ${info.finished ? 'is-finished' : ''}">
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
          <span class="muted">${info.finished ? 'Quitado' : 'Falta pagar'}</span>
          <strong>${money(info.remainingAmount)}</strong>
        </div>
        <div class="inst-card__count">
          <strong>${info.remainingCount}</strong>
          <span class="muted">${info.remainingCount === 1 ? 'parcela restante' : 'parcelas restantes'}</span>
        </div>
      </div>

      <div class="inst-card__progress">
        ${progressBar(info.progress, { variant: variant || 'violet' })}
        <div class="inst-card__progress-label">
          <span>${info.paid} de ${info.total} pagas</span>
          <span>${Math.round(info.progress * 100)}%</span>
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
        ${info.finished
          ? statusBadge('finished', 'Quitado 🎉')
          : `${statusBadge(info.status, `${info.nextNumber}ª parcela: ${dueText(info.nextDueDate, info.status, ctx.today).toLowerCase()}`)}
             ${info.overdueCount > 1 ? `<span class="text-danger small">${info.overdueCount} parcelas atrasadas</span>` : ''}`}
        <div class="inst-card__actions">
          ${info.paid > 0 ? iconButton('undo', { action: 'undo-inst', label: 'Desfazer último pagamento', attrs: `data-id="${inst.id}"` }) : ''}
          ${!info.finished ? `<button type="button" class="btn btn--success btn--sm" data-action="pay-inst" data-id="${inst.id}">${icon('check')}<span>Pagar parcela</span></button>` : ''}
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
    const s = installmentsSummary(state, month, today);
    const projection = installmentProjection(state, month, 12);
    const cardGroups = cardsSummaryForInstallments(state, month, today);
    const paidCardKeys = new Set(cardGroups.filter((c) => c.isPaid).map((c) => c.cardKey));

    if (cardFilter !== 'all' && !cardGroups.some((c) => c.cardKey === cardFilter)) {
      cardFilter = 'all';
    }

    const withInfo = state.installments.map((inst) => ({ inst, info: installmentInfo(inst, today) }));
    const shown = withInfo
      .filter(({ inst }) => cardFilter === 'all' || (inst.card || 'sem-cartao') === cardFilter)
      .filter(({ inst, info }) => {
        if (tab === 'all') return true;
        if (tab === 'active') return !info.finished;
        if (tab === 'card-paid') return paidCardKeys.has(inst.card || 'sem-cartao');
        return info.finished;
      })
      .sort((a, b) => (a.info.finished - b.info.finished) || (a.info.nextDueDate ?? a.info.endMonth).localeCompare(b.info.nextDueDate ?? b.info.endMonth));

    const paidCardsCount = cardGroups.filter((c) => c.isPaid).length;
    const tabs = [
      ['active', `Ativos (${s.activeCount})`],
      ['card-paid', `Cartão pago (${paidCardsCount})`],
      ['finished', `Quitados (${s.finishedCount})`],
      ['all', 'Todos'],
    ];

    const content = !state.installments.length
      ? emptyState({
        icon: 'card',
        title: 'Nenhum parcelamento cadastrado',
        text: 'Cadastre compras parceladas, selecione o cartão utilizado e veja quanto ainda falta pagar.',
        actions: button('Novo parcelamento', { action: 'new-inst', ic: 'plus' }),
      })
      : shown.length
        ? `<div class="inst-grid">${shown.map(({ inst }) => renderCard(inst, ctx)).join('')}</div>`
        : emptyState({
          icon: 'checkCircle',
          title: tab === 'card-paid'
            ? 'Nenhum cartão marcado como pago neste mês'
            : (tab === 'active' ? 'Nenhum parcelamento ativo' : 'Nenhum parcelamento quitado ainda'),
        });

    return `
      ${pageHeader({
        title: 'Parcelamentos',
        subtitle: 'Acompanhe quanto ainda falta pagar e os valores colocados em cada cartão',
        actions: button('Novo parcelamento', { action: 'new-inst', ic: 'plus' }),
      })}
      <section class="stats">
        ${statCard({ label: 'Total que falta', icon: 'card', variant: 'violet', value: money(s.totalRemaining), footer: `${plural(s.remainingParcels, 'parcela')} restantes` })}
        ${statCard({ label: `Parcelas em ${monthShort(month)}`, icon: 'calendar', variant: 'warning', value: money(s.monthTotal), footer: s.monthPending ? `${money(s.monthPending)} ainda em aberto` : (s.monthTotal ? 'Todas pagas ✓' : 'Nenhuma neste mês') })}
        ${statCard({ label: 'Parcelamentos ativos', icon: 'list', variant: 'primary', value: `<span>${s.activeCount}</span>`, footer: s.overdueCount ? `<b class="text-danger">${plural(s.overdueCount, 'parcela atrasada', 'parcelas atrasadas')}</b>` : 'Nenhuma parcela atrasada' })}
        ${statCard({ label: 'Livre das parcelas em', icon: 'sparkles', variant: 'income', value: `<span>${s.lastEndMonth ? monthShort(s.lastEndMonth) : '—'}</span>`, footer: s.lastEndMonth ? monthLabel(s.lastEndMonth) : 'Sem parcelas ativas' })}
      </section>
      ${s.activeCount ? `
        <article class="card card--chart-sm">
          <header class="card__header"><div><h2 class="card__title">Projeção de parcelas</h2><p class="card__subtitle">Próximos 12 meses a partir de ${monthLabel(month)}</p></div></header>
          ${barChart({
            labels: projection.map((p) => monthShort(p.month)),
            series: [{ name: 'Parcelas', className: 'is-violet', values: projection.map((p) => p.total) }],
            width: 960,
            height: 140,
            highlight: 0,
            className: 'chart--compact',
          })}
        </article>` : ''}
      ${renderCardSummarySection(cardGroups, ctx)}
      ${state.installments.length ? `
        <div class="inst-toolbar">
          <div class="tabs" role="tablist">
            ${tabs.map(([id, label]) => `<button type="button" role="tab" class="tab ${tab === id ? 'is-active' : ''}" data-action="tab" data-tab="${id}" aria-selected="${tab === id}">${label}</button>`).join('')}
          </div>
          ${cardGroups.length > 1 ? `
            <select class="input input--auto" data-filter="card" aria-label="Filtrar por cartão">
              <option value="all" ${cardFilter === 'all' ? 'selected' : ''}>Todos os cartões</option>
              ${cardGroups.map((cg) => `<option value="${escapeHtml(cg.cardKey)}" ${cardFilter === cg.cardKey ? 'selected' : ''}>${escapeHtml(cg.card.label)} (${money(cg.totalPlaced).replace(/<[^>]+>/g, '')})</option>`).join('')}
            </select>` : ''}
        </div>` : ''}
      ${content}`;
  },

  onFilter(el, ctx) {
    if (el.dataset.filter === 'card') {
      cardFilter = el.value;
      ctx.rerender();
    }
  },

  actions: {
    'new-inst': (el, ctx) => openInstallmentForm(ctx.store),
    tab: (el, ctx) => {
      tab = el.dataset.tab;
      ctx.rerender();
    },
    'pay-card': (el, ctx) => {
      const groups = cardsSummaryForInstallments(ctx.state, ctx.month, ctx.today);
      const cg = groups.find((g) => g.cardKey === el.dataset.card);
      if (cg) openPayCardForm(ctx.store, cg, ctx.month, ctx.today);
    },
    'unpay-card': (el, ctx) => {
      const groups = cardsSummaryForInstallments(ctx.state, ctx.month, ctx.today);
      const cg = groups.find((g) => g.cardKey === el.dataset.card);
      if (cg) unpayCardMonthDialog(ctx.store, cg, ctx.month);
    },
    'pay-inst': (el, ctx) => {
      const inst = ctx.state.installments.find((i) => i.id === el.dataset.id);
      if (inst) openPayInstallmentForm(ctx.store, inst, ctx.today);
    },
    'undo-inst': (el, ctx) => {
      const inst = ctx.state.installments.find((i) => i.id === el.dataset.id);
      if (inst) undoInstallment(ctx.store, inst);
    },
    'edit-inst': (el, ctx) => {
      const inst = ctx.state.installments.find((i) => i.id === el.dataset.id);
      if (inst) openInstallmentForm(ctx.store, { inst });
    },
    'delete-inst': (el, ctx) => {
      const inst = ctx.state.installments.find((i) => i.id === el.dataset.id);
      if (inst) deleteInstallment(ctx.store, inst);
    },
  },
};
