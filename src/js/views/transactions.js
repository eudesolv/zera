/**
 * Tela: Lançamentos (entradas e saídas).
 */
import { CATEGORIES } from '../config/categories.js';
import { filterTransactions, groupByDate, summarize } from '../services/finance.js';
import {
  button, categoryIcon, categoryTag, emptyState, iconButton, money, pageHeader, txMoney,
} from '../ui/components.js';
import { deleteTransaction, openTransactionForm } from '../ui/dialogs.js';
import { icon } from '../ui/icons.js';
import { escapeHtml, formatDayHeader, monthLabel, plural } from '../utils.js';

// filtros persistem enquanto a página estiver aberta
const filters = { type: 'all', category: 'all', query: '' };

function categorySelectOptions() {
  const opt = (c) => `<option value="${c.id}" ${filters.category === c.id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`;
  return `
    <option value="all">Todas as categorias</option>
    <optgroup label="Entradas">${CATEGORIES.income.map(opt).join('')}</optgroup>
    <optgroup label="Saídas">${CATEGORIES.expense.map(opt).join('')}</optgroup>`;
}

function renderResults(ctx) {
  const list = filterTransactions(ctx.state.transactions, { month: ctx.month, ...filters });
  const totals = summarize(list);
  const hasFilters = filters.type !== 'all' || filters.category !== 'all' || filters.query;

  const summary = `
    <div class="summary-bar">
      <div><span>Entradas</span>${money(totals.income, { type: 'income' })}</div>
      <div><span>Saídas</span>${money(totals.expense, { type: 'expense' })}</div>
      <div><span>Saldo</span>${money(totals.balance, { type: totals.balance >= 0 ? 'income' : 'expense' })}</div>
      <div><span>Lançamentos</span><strong>${totals.count}</strong></div>
    </div>`;

  if (!list.length) {
    return summary + emptyState({
      icon: hasFilters ? 'search' : 'receipt',
      title: hasFilters ? 'Nada encontrado' : 'Nenhum lançamento neste mês',
      text: hasFilters ? 'Tente ajustar os filtros.' : `Adicione entradas e saídas de ${monthLabel(ctx.month)}.`,
      actions: hasFilters
        ? button('Limpar filtros', { action: 'clear-filters', variant: 'ghost' })
        : button('Novo lançamento', { action: 'new-tx', ic: 'plus' }),
    });
  }

  return summary + groupByDate(list).map((g) => `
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
    const count = ctx.state.transactions.filter((t) => t.date.startsWith(ctx.month)).length;
    return `
      ${pageHeader({
        title: 'Lançamentos',
        subtitle: `${plural(count, 'movimentação', 'movimentações')} em <strong>${monthLabel(ctx.month)}</strong>`,
        actions: `
          ${button('Entrada', { action: 'new-income', variant: 'soft-income', ic: 'arrowUp' })}
          ${button('Saída', { action: 'new-expense', variant: 'soft-expense', ic: 'arrowDown' })}`,
      })}
      <div class="toolbar card">
        <div class="search">
          ${icon('search')}
          <input type="search" class="input" placeholder="Buscar por descrição ou observação..." value="${escapeHtml(filters.query)}" data-filter="query" aria-label="Buscar">
        </div>
        <div class="segmented segmented--sm" role="radiogroup" aria-label="Tipo">
          ${[['all', 'Todos'], ['income', 'Entradas'], ['expense', 'Saídas']].map(([v, l]) => `
            <label class="segmented__item"><input type="radio" name="tx-type" value="${v}" data-filter="type" ${filters.type === v ? 'checked' : ''}><span>${l}</span></label>`).join('')}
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
    'new-expense': (el, ctx) => openTransactionForm(ctx.store, { type: 'expense', date: ctx.defaultDate() }),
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
