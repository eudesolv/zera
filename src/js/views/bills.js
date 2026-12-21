/**
 * Tela: Contas mensais (contas fixas recorrentes).
 */
import { billsForMonth, billsSummary } from '../services/finance.js?v=4.4';
import {
  button, categoryIcon, categoryTag, dueText, emptyState, iconButton, money, pageHeader, progressBar, statCard, statusBadge,
} from '../ui/components.js';
import {
  deleteBill, openBillForm, openPayBillForm, openPayMonthBillsForm, unpayBill,
} from '../ui/dialogs.js?v=4.4';
import { icon } from '../ui/icons.js';
import { escapeHtml, formatDate, monthLabel } from '../utils.js';

const findItem = (ctx, id) => billsForMonth(ctx.state, ctx.month, ctx.today).find((i) => i.bill.id === id);
const findBill = (ctx, id) => ctx.state.bills.find((b) => b.id === id);

function renderRow(item, ctx) {
  const { bill, payment, status, dueDate } = item;
  return `
    <li class="list-item list-item--bill ${payment ? 'is-paid' : ''}">
      ${categoryIcon('expense', bill.category)}
      <div class="list-item__main">
        <strong>${escapeHtml(bill.name)}${!bill.active ? ' <span class="pill">Inativa</span>' : ''}</strong>
        <span class="muted">${categoryTag('expense', bill.category)} • Vence dia ${bill.dueDay}${bill.endMonth ? ` • Acaba em ${monthLabel(bill.endMonth)}` : ''}</span>
      </div>
      <div class="list-item__end">
        ${money(item.amount)}
        ${payment
          ? statusBadge('paid', `Pago em ${formatDate(payment.date)}`)
          : statusBadge(status, dueText(dueDate, status, ctx.today))}
      </div>
      <div class="list-item__actions">
        ${payment
          ? `<button type="button" class="btn btn--ghost btn--sm" data-action="unpay" data-id="${bill.id}">${icon('undo')}<span>Desfazer</span></button>`
          : `<button type="button" class="btn btn--success btn--sm" data-action="pay" data-id="${bill.id}">${icon('check')}<span>Pagar</span></button>`}
        ${iconButton('edit', { action: 'edit-bill', label: 'Editar', attrs: `data-id="${bill.id}"` })}
        ${iconButton('trash', { action: 'delete-bill', label: 'Excluir', variant: 'danger', attrs: `data-id="${bill.id}"` })}
      </div>
    </li>`;
}

export const billsView = {
  id: 'contas',
  title: 'Contas mensais',
  usesMonth: true,

  render(ctx) {
    const items = billsForMonth(ctx.state, ctx.month, ctx.today);
    const s = billsSummary(items);
    const inactive = ctx.state.bills.filter((b) => !b.active);
    const future = ctx.state.bills.filter((b) => b.active && b.startMonth > ctx.month);

    const list = items.length
      ? `<ul class="list list--card">${items.map((i) => renderRow(i, ctx)).join('')}</ul>`
      : emptyState({
        icon: 'calendar',
        title: ctx.state.bills.length ? 'Nenhuma conta neste mês' : 'Nenhuma conta cadastrada',
        text: 'Cadastre suas contas fixas (aluguel, luz, internet, assinaturas...) e acompanhe o que já foi pago todo mês.',
        actions: button('Nova conta', { action: 'new-bill', ic: 'plus' }),
      });

    return `
      ${pageHeader({
        title: 'Contas mensais',
        subtitle: `Situação de <strong>${monthLabel(ctx.month)}</strong> • pagamentos descontam automaticamente do saldo da conta`,
        actions: `
          ${s.pending > 0 && s.count - s.paidCount > 1 ? button('Pagar contas do mês', { action: 'pay-month-bills', variant: 'success', ic: 'check' }) : ''}
          ${button('Nova conta', { action: 'new-bill', ic: 'plus' })}`,
      })}
      <section class="stats stats--3">
        ${statCard({ label: 'Total do mês', icon: 'calendar', variant: 'primary', value: money(s.total), footer: `${s.count} conta(s)` })}
        ${statCard({ label: 'Já pago', icon: 'checkCircle', variant: 'income', value: money(s.paid), footer: `${progressBar(s.progress, { variant: 'success' })}<span>${Math.round(s.progress * 100)}% • ${s.paidCount} de ${s.count}</span>` })}
        ${statCard({ label: 'A pagar', icon: 'clock', variant: s.overdueCount ? 'danger' : 'warning', value: money(s.pending), footer: s.overdueCount ? `<b class="text-danger">${s.overdueCount} vencida(s)</b>` : (s.pending ? 'Nada vencido' : 'Tudo pago neste mês') })}
      </section>
      <article class="card">
        <header class="card__header"><div><h2 class="card__title">Contas de ${monthLabel(ctx.month)}</h2><p class="card__subtitle">Ordenadas por vencimento</p></div></header>
        ${list}
      </article>
      ${future.length ? `
        <article class="card card--muted">
          <header class="card__header"><div><h2 class="card__title">Começam depois</h2><p class="card__subtitle">Contas com início após este mês</p></div></header>
          <ul class="list">${future.map((b) => `
            <li class="list-item">${categoryIcon('expense', b.category)}
              <div class="list-item__main"><strong>${escapeHtml(b.name)}</strong><span class="muted">A partir de ${monthLabel(b.startMonth)}</span></div>
              <div class="list-item__end">${money(b.amount)}</div>
              <div class="list-item__actions">${iconButton('edit', { action: 'edit-bill', label: 'Editar', attrs: `data-id="${b.id}"` })}</div>
            </li>`).join('')}</ul>
        </article>` : ''}
      ${inactive.length ? `
        <article class="card card--muted">
          <header class="card__header"><div><h2 class="card__title">Contas inativas</h2><p class="card__subtitle">Não aparecem nos meses sem pagamento</p></div></header>
          <ul class="list">${inactive.map((b) => `
            <li class="list-item">${categoryIcon('expense', b.category)}
              <div class="list-item__main"><strong>${escapeHtml(b.name)}</strong><span class="muted">Vence dia ${b.dueDay}</span></div>
              <div class="list-item__end">${money(b.amount)}</div>
              <div class="list-item__actions">
                <button type="button" class="btn btn--ghost btn--sm" data-action="reactivate" data-id="${b.id}">${icon('play')}<span>Reativar</span></button>
                ${iconButton('trash', { action: 'delete-bill', label: 'Excluir', variant: 'danger', attrs: `data-id="${b.id}"` })}
              </div>
            </li>`).join('')}</ul>
        </article>` : ''}`;
  },

  actions: {
    'new-bill': (el, ctx) => openBillForm(ctx.store, { month: ctx.month }),
    'pay-month-bills': (el, ctx) => openPayMonthBillsForm(ctx.store, ctx.month, ctx.today),
    pay: (el, ctx) => {
      const item = findItem(ctx, el.dataset.id);
      if (item) openPayBillForm(ctx.store, item, ctx.today);
    },
    unpay: (el, ctx) => {
      const item = findItem(ctx, el.dataset.id);
      if (item) unpayBill(ctx.store, item);
    },
    'edit-bill': (el, ctx) => {
      const bill = findBill(ctx, el.dataset.id);
      if (bill) openBillForm(ctx.store, { bill });
    },
    'delete-bill': (el, ctx) => {
      const bill = findBill(ctx, el.dataset.id);
      if (bill) deleteBill(ctx.store, bill);
    },
    reactivate: (el, ctx) => ctx.store.updateBill(el.dataset.id, { active: true }),
  },
};
