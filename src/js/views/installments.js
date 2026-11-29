/**
 * Tela: Parcelamentos — quanto ainda falta pagar.
 */
import { installmentInfo, installmentProjection, installmentsSummary } from '../services/finance.js';
import { barChart } from '../ui/charts.js';
import {
  button, categoryIcon, categoryTag, dueText, emptyState, iconButton, money, pageHeader, progressBar, statCard, statusBadge,
} from '../ui/components.js';
import {
  deleteInstallment, openInstallmentForm, openPayInstallmentForm, undoInstallment,
} from '../ui/dialogs.js';
import { icon } from '../ui/icons.js';
import { escapeHtml, monthLabel, monthShort, plural } from '../utils.js';

let tab = 'active';

function renderCard(inst, ctx) {
  const info = installmentInfo(inst, ctx.today);
  const variant = info.finished ? 'success' : info.status === 'overdue' ? 'danger' : '';
  return `
    <article class="inst-card ${info.finished ? 'is-finished' : ''}">
      <header class="inst-card__header">
        ${categoryIcon('expense', inst.category, 'cat-icon--lg')}
        <div class="inst-card__title">
          <h3>${escapeHtml(inst.description)}</h3>
          ${categoryTag('expense', inst.category)}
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
    const withInfo = state.installments.map((inst) => ({ inst, info: installmentInfo(inst, today) }));
    const shown = withInfo
      .filter(({ info }) => (tab === 'all' ? true : tab === 'active' ? !info.finished : info.finished))
      .sort((a, b) => (a.info.finished - b.info.finished) || (a.info.nextDueDate ?? a.info.endMonth).localeCompare(b.info.nextDueDate ?? b.info.endMonth));

    const tabs = [['active', `Ativos (${s.activeCount})`], ['finished', `Quitados (${s.finishedCount})`], ['all', 'Todos']];

    const content = !state.installments.length
      ? emptyState({
        icon: 'card',
        title: 'Nenhum parcelamento cadastrado',
        text: 'Cadastre compras parceladas, financiamentos ou empréstimos e veja quanto ainda falta pagar.',
        actions: button('Novo parcelamento', { action: 'new-inst', ic: 'plus' }),
      })
      : shown.length
        ? `<div class="inst-grid">${shown.map(({ inst }) => renderCard(inst, ctx)).join('')}</div>`
        : emptyState({ icon: 'checkCircle', title: tab === 'active' ? 'Nenhum parcelamento ativo' : 'Nenhum parcelamento quitado ainda' });

    return `
      ${pageHeader({
        title: 'Parcelamentos',
        subtitle: 'Acompanhe quanto ainda falta pagar',
        actions: button('Novo parcelamento', { action: 'new-inst', ic: 'plus' }),
      })}
      <section class="stats">
        ${statCard({ label: 'Total que falta', icon: 'card', variant: 'violet', value: money(s.totalRemaining), footer: `${plural(s.remainingParcels, 'parcela')} restantes` })}
        ${statCard({ label: `Parcelas em ${monthShort(month)}`, icon: 'calendar', variant: 'warning', value: money(s.monthTotal), footer: s.monthPending ? `${money(s.monthPending)} ainda em aberto` : (s.monthTotal ? 'Todas pagas ✓' : 'Nenhuma neste mês') })}
        ${statCard({ label: 'Parcelamentos ativos', icon: 'list', variant: 'primary', value: `<span>${s.activeCount}</span>`, footer: s.overdueCount ? `<b class="text-danger">${plural(s.overdueCount, 'parcela atrasada', 'parcelas atrasadas')}</b>` : 'Nenhuma parcela atrasada' })}
        ${statCard({ label: 'Livre das parcelas em', icon: 'sparkles', variant: 'income', value: `<span>${s.lastEndMonth ? monthShort(s.lastEndMonth) : '—'}</span>`, footer: s.lastEndMonth ? monthLabel(s.lastEndMonth) : 'Sem parcelas ativas' })}
      </section>
      ${s.activeCount ? `
        <article class="card">
          <header class="card__header"><div><h2 class="card__title">Projeção de parcelas</h2><p class="card__subtitle">Valor em aberto nos próximos 12 meses a partir de ${monthLabel(month)}</p></div></header>
          ${barChart({
            labels: projection.map((p) => monthShort(p.month)),
            series: [{ name: 'Parcelas', className: 'is-violet', values: projection.map((p) => p.total) }],
            height: 200,
            highlight: 0,
          })}
        </article>` : ''}
      ${state.installments.length ? `
        <div class="tabs" role="tablist">
          ${tabs.map(([id, label]) => `<button type="button" role="tab" class="tab ${tab === id ? 'is-active' : ''}" data-action="tab" data-tab="${id}" aria-selected="${tab === id}">${label}</button>`).join('')}
        </div>` : ''}
      ${content}`;
  },

  actions: {
    'new-inst': (el, ctx) => openInstallmentForm(ctx.store),
    tab: (el, ctx) => {
      tab = el.dataset.tab;
      ctx.rerender();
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
