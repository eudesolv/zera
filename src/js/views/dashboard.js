/**
 * Tela: Visão geral (dashboard).
 */
import {
  accountBalance, balanceUntil, billsForMonth, billsSummary, cardExpensesByCategory, cashExpensesByCategory,
  installmentsSummary, isPendingFutureIncome, monthlySeries, monthSummary, obligationsTimeline,
  pendingFutureIncomeTotal, piggySummary, sortTransactions, totalAccountMoney, upcomingDues,
} from '../services/finance.js?v=4.4';
import { areaRunwayChart, barChart, donutChart } from '../ui/charts.js';
import {
  button, categoryIcon, dueText, emptyState, money, pageHeader, progressBar, statCard, statusBadge, txMoney,
} from '../ui/components.js';
import { openPayBillForm, openPayInstallmentForm, openPiggyForm, openTransactionForm } from '../ui/dialogs.js?v=4.4';
import {
  escapeHtml, formatDate, formatMoney, monthLabel, monthShort, plural,
} from '../utils.js';

function renderUpcoming(ctx) {
  const items = upcomingDues(ctx.state, ctx.today, 10).slice(0, 6);
  if (!items.length) {
    return emptyState({ icon: 'checkCircle', title: 'Tudo em dia', text: 'Nenhuma conta ou parcela vencendo nos próximos 10 dias.' });
  }
  return `<ul class="list">${items.map((it) => `
    <li class="list-item">
      ${categoryIcon('expense', it.category)}
      <div class="list-item__main">
        <strong>${escapeHtml(it.title)}${it.kind === 'installment' ? ` <span class="muted">${it.number}/${it.total}</span>` : ''}</strong>
        <span class="muted">${it.kind === 'bill' ? 'Conta mensal' : 'Parcela'} • ${formatDate(it.dueDate)}</span>
      </div>
      <div class="list-item__end">
        ${money(it.amount)}
        ${statusBadge(it.status, dueText(it.dueDate, it.status, ctx.today))}
      </div>
      <button type="button" class="btn btn--soft btn--sm" data-action="pay-due" data-kind="${it.kind}" data-id="${it.id}" data-month="${it.month ?? ''}" data-number="${it.number ?? ''}">Pagar</button>
    </li>`).join('')}</ul>`;
}

function renderRecent(ctx) {
  const items = sortTransactions(ctx.state.transactions.filter((t) => !isPendingFutureIncome(t, ctx.today))).slice(0, 6);
  if (!items.length) {
    return emptyState({ icon: 'receipt', title: 'Nenhum lançamento ainda', text: 'Adicione sua primeira entrada ou saída.' });
  }
  return `<ul class="list">${items.map((t) => `
    <li class="list-item">
      ${categoryIcon(t.type, t.category)}
      <div class="list-item__main">
        <strong>${escapeHtml(t.description)}</strong>
        <span class="muted">${formatDate(t.date)}</span>
      </div>
      <div class="list-item__end">${txMoney(t)}</div>
    </li>`).join('')}</ul>`;
}

function renderCategoryDonut(cats, { emptyIcon = 'scale', emptyTitle, emptyText }) {
  const total = cats.reduce((a, c) => a + c.total, 0);
  if (!cats.length) {
    return emptyState({ icon: emptyIcon, title: emptyTitle, text: emptyText });
  }
  const top = cats.slice(0, 6);
  const rest = cats.slice(6);
  if (rest.length) top.push({ id: 'rest', label: 'Demais', color: '#475569', total: rest.reduce((a, c) => a + c.total, 0) });
  return `
    <div class="category-chart">
      ${donutChart({ size: 176, thickness: 14, items: top.map((c) => ({ label: c.label, value: c.total, color: c.color })), centerTitle: 'Total', centerValue: formatMoney(total) })}
      <ul class="legend">${top.map((c) => `
        <li>
          <i style="--cat:${c.color}"></i>
          <span>${escapeHtml(c.label)}</span>
          <span class="legend__pct">${Math.round((c.total / total) * 100)}%</span>
          ${money(c.total)}
        </li>`).join('')}</ul>
    </div>`;
}

export const dashboardView = {
  id: 'dashboard',
  title: 'Visão geral',
  usesMonth: true,

  render(ctx) {
    const { state, month, today } = ctx;
    const summary = monthSummary(state, month, today);
    const balance = balanceUntil(state, month, today);
    const checkingAccount = accountBalance(state, month, today);
    const futureTotal = pendingFutureIncomeTotal(state, { today });
    const piggy = piggySummary(state, month);
    const totalMoney = totalAccountMoney(state, month, today);
    const bills = billsSummary(billsForMonth(state, month, today));
    const inst = installmentsSummary(state, month, today);
    const series = monthlySeries(state, month, 6, today);
    const isEmpty = !state.transactions.length && !state.bills.length && !state.installments.length && !(state.piggy?.entries?.length);

    const welcome = isEmpty ? `
      <section class="card welcome">
        <div>
          <h2>Organize suas contas no Zera</h2>
          <p>Registre entradas e saídas, controle contas mensais e veja exatamente quando seus parcelamentos chegam ao zero.
          Sua conta fica sincronizada automaticamente entre computador e celular.</p>
        </div>
        <div class="welcome__actions">
          ${button('Primeiro lançamento', { action: 'new-tx', ic: 'plus' })}
          ${button('Ver com dados de exemplo', { action: 'load-sample', variant: 'ghost', ic: 'file' })}
        </div>
      </section>` : '';

    return `
      ${pageHeader({
        title: 'Visão geral',
        subtitle: `Resumo de <strong>${monthLabel(month)}</strong>`,
        actions: `
          ${button('Cofrinho', { action: 'new-piggy', variant: 'ghost', ic: 'piggy' })}
          ${button('Entrada', { action: 'new-income', variant: 'soft-income', ic: 'arrowUp' })}
          ${button('Saída', { action: 'new-expense', variant: 'soft-expense', ic: 'arrowDown' })}`,
      })}
      ${welcome}
      <section class="stats stats--2">
        ${statCard({
          label: 'Total em conta', icon: 'wallet', variant: totalMoney >= 0 ? 'primary' : 'danger', hero: true,
          value: money(totalMoney),
          footer: futureTotal > 0
            ? `<span>Saldo da conta: ${money(checkingAccount)} (livre: ${money(balance)}) · Cofrinho: ${money(piggy.balanceAtMonth)}</span>`
            : `<span>Saldo da conta: ${money(checkingAccount)} · Cofrinho (à parte): ${money(piggy.balanceAtMonth)}</span>`,
        })}
        ${statCard({
          label: 'Cofrinho (guardado)', icon: 'piggy', variant: 'income', hero: true,
          value: money(piggy.balance),
          footer: [
            piggy.goal > 0
              ? `${progressBar(piggy.goalProgress, { variant: 'success' })}<span>${Math.round(piggy.goalProgress * 100)}% da meta (${money(piggy.goal)})</span>`
              : '<a class="link" href="#/cofrinho">Gerenciar entradas e saídas</a>',
            checkingAccount > 0
              ? '<button type="button" class="link" data-action="transfer-to-piggy">Transferir do saldo p/ cofrinho</button>'
              : '',
          ].filter(Boolean).join(''),
        })}
      </section>
      <section class="stats stats--4">
        ${statCard({
          label: 'Entradas do mês', icon: 'arrowUp', variant: 'income',
          value: money(summary.income),
          footer: summary.futureIncome > 0
            ? `<span>Saldo do mês: ${money(summary.balance, { className: summary.balance < 0 ? 'money--expense' : '' })}</span><span>Agendado: + ${money(summary.futureIncome)}</span>`
            : `<span>Saldo do mês: ${money(summary.balance, { className: summary.balance < 0 ? 'money--expense' : '' })}</span>`,
        })}
        ${statCard({
          label: 'Saídas (gastos)', icon: 'arrowDown', variant: 'expense',
          value: money(summary.expense),
          footer: summary.income ? `${Math.round((summary.expense / summary.income) * 100)}% das entradas (sem cofrinho)` : 'Cofrinho não conta como gasto',
        })}
        ${statCard({
          label: 'Contas do mês', icon: 'calendar', variant: 'warning',
          value: money(bills.pending),
          footer: bills.count ? `${progressBar(bills.progress, { variant: 'success' })}<span>${bills.paidCount} de ${bills.count} pagas${bills.overdueCount ? ` • <b class="text-danger">${bills.overdueCount} vencida(s)</b>` : ''}</span>` : 'Nenhuma conta cadastrada',
        })}
        ${statCard({
          label: 'Parcelas restantes', icon: 'card', variant: 'violet',
          value: money(inst.totalRemaining),
          footer: inst.activeCount ? `${plural(inst.remainingParcels, 'parcela')} em ${plural(inst.activeCount, 'parcelamento')}${inst.lastEndMonth ? ` • até ${monthShort(inst.lastEndMonth)}` : ''}` : 'Nenhum parcelamento ativo',
        })}
      </section>

      <article class="card card--chart-sm">
        <header class="card__header">
          <div><h2 class="card__title">Entradas x Saídas</h2><p class="card__subtitle">Últimos 6 meses</p></div>
          <div class="chart-legend"><span class="dot dot--income"></span>Entradas<span class="dot dot--expense"></span>Saídas</div>
        </header>
        ${barChart({
          labels: series.map((s) => monthShort(s.month)),
          series: [
            { name: 'Entradas', className: 'is-income', values: series.map((s) => s.income) },
            { name: 'Saídas', className: 'is-expense', values: series.map((s) => s.expense) },
          ],
          width: 960,
          height: 150,
          highlight: series.length - 1,
          className: 'chart--compact',
        })}
      </article>

      <section class="grid grid--2">
        <article class="card">
          <header class="card__header">
            <div>
              <h2 class="card__title">Gastos por categoria • Dinheiro / Pix</h2>
              <p class="card__subtitle">Saídas em dinheiro, Pix, débito e contas em ${monthLabel(month)}</p>
            </div>
          </header>
          ${renderCategoryDonut(cashExpensesByCategory(state, month), {
            emptyIcon: 'wallet',
            emptyTitle: 'Sem gastos em dinheiro neste mês',
            emptyText: 'As saídas pagas em dinheiro, Pix ou débito aparecerão aqui.',
          })}
        </article>
        <article class="card">
          <header class="card__header">
            <div>
              <h2 class="card__title">Gastos por categoria • Cartão</h2>
              <p class="card__subtitle">Parcelas do mês nos cartões e compras à vista no crédito em ${monthLabel(month)}</p>
            </div>
            <a class="link" href="#/parcelas">Ver cartões</a>
          </header>
          ${renderCategoryDonut(cardExpensesByCategory(state, month), {
            emptyIcon: 'card',
            emptyTitle: 'Sem gastos no cartão neste mês',
            emptyText: 'As categorias dos seus parcelamentos e compras no cartão aparecerão aqui.',
          })}
        </article>
      </section>

      <section class="grid grid--2">
        <article class="card">
          <header class="card__header">
            <div><h2 class="card__title">Próximos vencimentos</h2><p class="card__subtitle">Vencidos e próximos 10 dias</p></div>
            <a class="link" href="#/contas">Ver contas</a>
          </header>
          ${renderUpcoming(ctx)}
        </article>
        <article class="card">
          <header class="card__header">
            <div><h2 class="card__title">Últimos lançamentos</h2><p class="card__subtitle">Movimentações mais recentes</p></div>
            <a class="link" href="#/lancamentos">Ver todos</a>
          </header>
          ${renderRecent(ctx)}
        </article>
      </section>

      ${(() => {
        const tl = obligationsTimeline(state, month);
        if (!tl.milestones.length) return '';
        const zeroIdx = tl.freeMonth ? tl.months.findIndex((m) => m.month === tl.freeMonth) : -1;
        return `
          <article class="card">
            <header class="card__header">
              <div>
                <h2 class="card__title">Até onde acabam as contas</h2>
                <p class="card__subtitle">Último compromisso termina em <strong>${monthShort(tl.lastEndMonth)}</strong> • livre em <strong>${monthLabel(tl.freeMonth)}</strong></p>
              </div>
              <a class="link" href="#/horizonte">Ver detalhes</a>
            </header>
            ${areaRunwayChart({
              labels: tl.months.map((m) => monthShort(m.month)),
              values: tl.months.map((m) => m.finiteTotal),
              height: 205,
              zeroIndex: zeroIdx,
            })}
          </article>`;
      })()}`;
  },

  actions: {
    'new-tx': (el, ctx) => openTransactionForm(ctx.store, { date: ctx.defaultDate() }),
    'new-income': (el, ctx) => openTransactionForm(ctx.store, { type: 'income', date: ctx.defaultDate() }),
    'new-expense': (el, ctx) => openTransactionForm(ctx.store, { type: 'expense', date: ctx.defaultDate() }),
    'new-piggy': (el, ctx) => openPiggyForm(ctx.store, { type: 'deposit', date: ctx.defaultDate(), today: ctx.today }),
    'transfer-to-piggy': (el, ctx) => openPiggyForm(ctx.store, { type: 'deposit', date: ctx.defaultDate(), fromBalance: true, today: ctx.today }),
    'load-sample': (el, ctx) => ctx.loadSample(),
    'pay-due': (el, ctx) => {
      const { kind, id, month } = el.dataset;
      if (kind === 'bill') {
        const item = billsForMonth(ctx.state, month, ctx.today).find((b) => b.bill.id === id);
        if (item) openPayBillForm(ctx.store, item, ctx.today);
      } else {
        const inst = ctx.state.installments.find((i) => i.id === id);
        const number = el.dataset.number ? Number(el.dataset.number) : null;
        if (inst) openPayInstallmentForm(ctx.store, inst, ctx.today, { number });
      }
    },
  },
};
