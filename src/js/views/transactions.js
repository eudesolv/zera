/**
 * Tela: Lançamentos (entradas, saídas e lançamentos futuros).
 */
import { CATEGORIES } from '../config/categories.js';
import {
  daysBetween, filterTransactions, groupByDate, isPendingFutureIncome, pendingFutureIncomes, summarize,
} from '../services/finance.js?v=4.4';
import {
  button, categoryIcon, categoryTag, emptyState, iconButton, money, pageHeader, statusBadge, txMoney,
} from '../ui/components.js';
import { deleteTransaction, openTransactionForm } from '../ui/dialogs.js?v=4.4';
import { icon } from '../ui/icons.js';
import { toast } from '../ui/toast.js';
import { escapeHtml, formatDate, formatDayHeader, monthLabel, plural } from '../utils.js';

// filtros persistem enquanto a página estiver aberta
const filters = { type: 'all', category: 'all', query: '' };

function categorySelectOptions() {
  const opt = (c) => `<option value="${c.id}" ${filters.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`;
  return `
    <option value="all">Todas as categorias</option>
    <optgroup label="Entradas">${CATEGORIES.income.map(opt).join('')}</optgroup>
    <optgroup label="Saídas">${CATEGORIES.expense.map(opt).join('')}</optgroup>`;
}

function futureDueLabel(dateIso, today) {
  const diff = daysBetween(today, dateIso);
  if (diff <= 0) return 'Entra hoje';
  if (diff === 1) return 'Entra amanhã';
  return `Entra em ${diff} dias`;
}

function renderFutureSection(futureItems, ctx, { showEmpty = false } = {}) {
  if (!futureItems.length) {
    if (!showEmpty) return '';
    return emptyState({
      icon: 'clock',
      title: 'Nenhum lançamento futuro agendado',
      text: 'Agende entradas futuras para um dia específico: o valor já soma no seu Total em conta, e a entrada consta automaticamente na data escolhida.',
      actions: button('Agendar lançamento futuro', { action: 'new-future', ic: 'clock' }),
    });
  }

  return `
    <article class="card" style="margin-bottom:14px">
      <header class="card__header">
        <div>
          <h2 class="card__title">Lançamentos futuros agendados</h2>
          <p class="card__subtitle">Já validados no Total em conta • a entrada constará somente no dia programado</p>
        </div>
        ${button('Novo futuro', { action: 'new-future', variant: 'ghost', size: 'sm', ic: 'plus' })}
      </header>
      <ul class="list list--card">
        ${futureItems.map((t) => `
          <li class="list-item list-item--tx">
            ${categoryIcon('income', t.category)}
            <div class="list-item__main">
              <strong>
                ${escapeHtml(t.description)}
                <span class="pill" title="Entrada agendada">${icon('clock')}${formatDate(t.date)}</span>
              </strong>
              <span class="muted">${categoryTag('income', t.category)} • ${futureDueLabel(t.date, ctx.today)}${t.notes ? ` • ${escapeHtml(t.notes)}` : ''}</span>
            </div>
            <div class="list-item__end">
              ${txMoney(t)}
              ${statusBadge('due-soon', `Agendado p/ ${formatDate(t.date)}`)}
            </div>
            <div class="list-item__actions">
              <button type="button" class="btn btn--soft btn--sm" data-action="realize-now" data-id="${t.id}" title="Confirmar entrada hoje">${icon('check')}<span>Receber hoje</span></button>
              ${iconButton('edit', { action: 'edit-tx', label: 'Editar', attrs: `data-id="${t.id}"` })}
              ${iconButton('trash', { action: 'delete-tx', label: 'Excluir', variant: 'danger', attrs: `data-id="${t.id}"` })}
            </div>
          </li>`).join('')}
      </ul>
    </article>`;
}

function renderResults(ctx) {
  const { state, month, today } = ctx;

  if (filters.type === 'future') {
    const allFuture = filterTransactions(state.transactions, {
      month: null,
      type: 'future',
      category: filters.category,
      query: filters.query,
      today,
    }).sort((a, b) => a.date.localeCompare(b.date));
    const futureTotal = allFuture.reduce((acc, t) => acc + t.amount, 0);
    const bar = `
      <div class="summary-bar">
        <div><span>Total agendado (já validado)</span>${money(futureTotal, { type: 'income' })}</div>
        <div><span>Neste mês</span>${money(allFuture.filter((t) => t.date.startsWith(month)).reduce((a, t) => a + t.amount, 0), { type: 'income' })}</div>
        <div><span>Próximos meses</span>${money(allFuture.filter((t) => t.date.slice(0, 7) > month).reduce((a, t) => a + t.amount, 0), { type: 'income' })}</div>
        <div><span>Agendados</span><strong>${allFuture.length}</strong></div>
      </div>`;
    return bar + renderFutureSection(allFuture, ctx, { showEmpty: true });
  }

  const list = filterTransactions(state.transactions, { month, ...filters, today });
  const totals = summarize(list);
  const monthFuture = filters.type === 'expense'
    ? []
    : pendingFutureIncomes(state, { month, today }).filter((t) =>
      (filters.category === 'all' || t.category === filters.category)
      && (!filters.query.trim() || t.description.toLowerCase().includes(filters.query.trim().toLowerCase()) || (t.notes ?? '').toLowerCase().includes(filters.query.trim().toLowerCase())));
  const futureSum = monthFuture.reduce((a, t) => a + t.amount, 0);
  const hasFilters = filters.type !== 'all' || filters.category !== 'all' || filters.query;

  const summary = `
    <div class="summary-bar">
      <div><span>Entradas (realizadas)</span>${money(totals.income, { type: 'income' })}${futureSum ? `<small class="muted">+ ${money(futureSum)} agendado</small>` : ''}</div>
      <div><span>Saídas</span>${money(totals.expense, { type: 'expense' })}</div>
      <div><span>Saldo realizado</span>${money(totals.balance, { type: totals.balance >= 0 ? 'income' : 'expense' })}</div>
      <div><span>Lançamentos</span><strong>${totals.count}</strong></div>
    </div>`;

  const futureBlock = renderFutureSection(monthFuture, ctx, { showEmpty: false });

  if (!list.length) {
    return summary + futureBlock + emptyState({
      icon: hasFilters ? 'search' : 'receipt',
      title: hasFilters ? 'Nada encontrado' : 'Nenhum lançamento realizado neste mês',
      text: hasFilters ? 'Tente ajustar os filtros.' : `Adicione entradas, saídas ou agende lançamentos futuros de ${monthLabel(month)}.`,
      actions: hasFilters
        ? button('Limpar filtros', { action: 'clear-filters', variant: 'ghost' })
        : `${button('Novo lançamento', { action: 'new-tx', ic: 'plus' })} ${button('Lançamento futuro', { action: 'new-future', variant: 'ghost', ic: 'clock' })}`,
    });
  }

  return summary + futureBlock + groupByDate(list).map((g) => `
    <section class="day-group">
      <header class="day-group__header">
        <h3>${formatDayHeader(g.date)}</h3>
        ${money(g.total, { sign: true, type: g.total >= 0 ? 'income' : 'expense', className: 'day-group__total' })}
      </header>
      <ul class="list list--card">
        ${g.items.map((t) => `
          <li class="list-item list-item--tx">
            ${categoryIcon(t.type, t.category)}
            <div class="list-item__main">
              <strong>${escapeHtml(t.description)}
                ${t.billId ? `<span class="pill" title="Pagamento de conta mensal">${icon('calendar')}Conta</span>` : ''}
                ${t.installmentId ? `<span class="pill" title="Pagamento de parcela">${icon('card')}Parcela</span>` : ''}
                ${t.piggyEntryId ? `<span class="pill" title="Transferência para o cofrinho">${icon('piggy')}Cofrinho</span>` : ''}
                ${!t.installmentId && t.type === 'expense' && t.paymentMethod === 'card' ? `<span class="pill" title="Pago no cartão">${icon('card')}Cartão</span>` : ''}
              </strong>
              <span class="muted">${categoryTag(t.type, t.category)}${t.notes ? ` • ${escapeHtml(t.notes)}` : ''}</span>
            </div>
            <div class="list-item__end">${txMoney(t)}</div>
            <div class="list-item__actions">
              ${iconButton('edit', { action: 'edit-tx', label: 'Editar', attrs: `data-id="${t.id}"` })}
              ${iconButton('trash', { action: 'delete-tx', label: 'Excluir', variant: 'danger', attrs: `data-id="${t.id}"` })}
            </div>
          </li>`).join('')}
      </ul>
    </section>`).join('');
}

const refresh = (root, ctx) => {
  root.querySelector('#tx-results').innerHTML = renderResults(ctx);
};

export const transactionsView = {
  id: 'lancamentos',
  title: 'Lançamentos',
  usesMonth: true,

  render(ctx) {
    const realizedCount = ctx.state.transactions.filter((t) => t.date.startsWith(ctx.month) && !isPendingFutureIncome(t, ctx.today)).length;
    const futureCount = pendingFutureIncomes(ctx.state, { today: ctx.today }).length;
    return `
      ${pageHeader({
        title: 'Lançamentos',
        subtitle: `${plural(realizedCount, 'movimentação', 'movimentações')} em <strong>${monthLabel(ctx.month)}</strong>${futureCount ? ` • ${plural(futureCount, 'lançamento futuro', 'lançamentos futuros')}` : ''}`,
        actions: `
          ${button('Lançamento futuro', { action: 'new-future', variant: 'ghost', ic: 'clock' })}
          ${button('Entrada', { action: 'new-income', variant: 'soft-income', ic: 'arrowUp' })}
          ${button('Saída', { action: 'new-expense', variant: 'soft-expense', ic: 'arrowDown' })}`,
      })}
      <div class="toolbar card">
        <div class="search">
          ${icon('search')}
          <input type="search" class="input" placeholder="Buscar por descrição ou observação..." value="${escapeHtml(filters.query)}" data-filter="query" aria-label="Buscar">
        </div>
        <div class="segmented segmented--sm" role="radiogroup" aria-label="Tipo">
          ${[['all', 'Todos'], ['income', 'Entradas'], ['expense', 'Saídas'], ['future', `Futuros${futureCount ? ` (${futureCount})` : ''}`]].map(([v, l]) => `
            <label class="segmented__item"><input type="radio" name="tx-type" value="${v}" data-filter="type" ${filters.type === v ? 'checked' : ''}><span>${escapeHtml(l)}</span></label>`).join('')}
        </div>
        <select class="input input--auto" data-filter="category" aria-label="Categoria">${categorySelectOptions()}</select>
      </div>
      <div id="tx-results">${renderResults(ctx)}</div>`;
  },

  onFilter(el, ctx, root) {
    filters[el.dataset.filter] = el.value;
    refresh(root, ctx);
  },

  actions: {
    'new-tx': (el, ctx) => openTransactionForm(ctx.store, { date: ctx.defaultDate() }),
    'new-income': (el, ctx) => openTransactionForm(ctx.store, { type: 'income', date: ctx.defaultDate() }),
    'new-future': (el, ctx) => openTransactionForm(ctx.store, { type: 'income', scheduled: true, date: ctx.defaultDate() }),
    'new-expense': (el, ctx) => openTransactionForm(ctx.store, { type: 'expense', date: ctx.defaultDate() }),
    'realize-now': (el, ctx) => {
      const tx = ctx.state.transactions.find((t) => t.id === el.dataset.id);
      if (!tx) return;
      ctx.store.updateTransaction(tx.id, { scheduled: false, date: ctx.today });
      toast(`"${tx.description}" registrado como entrada hoje!`);
    },
    'edit-tx': (el, ctx) => {
      const tx = ctx.state.transactions.find((t) => t.id === el.dataset.id);
      if (tx) openTransactionForm(ctx.store, { tx });
    },
    'delete-tx': (el, ctx) => {
      const tx = ctx.state.transactions.find((t) => t.id === el.dataset.id);
      if (tx) deleteTransaction(ctx.store, tx);
    },
    'clear-filters': (el, ctx) => {
      Object.assign(filters, { type: 'all', category: 'all', query: '' });
      ctx.rerender();
    },
  },
};
