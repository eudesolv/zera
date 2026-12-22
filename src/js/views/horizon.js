/**
 * Tela: Horizonte / Até onde acabam as contas.
 * Mostra o gráfico completo de queda dos parcelamentos e contas com prazo
 * até o mês em que tudo termina, além de uma linha do tempo visual de cada item.
 */
import { getCategory } from '../config/categories.js';
import { obligationsTimeline } from '../services/finance.js?v=4.4';
import { areaRunwayChart } from '../ui/charts.js';
import {
  button, categoryIcon, emptyState, money, pageHeader, statCard,
} from '../ui/components.js';
import { openBillForm, openInstallmentForm } from '../ui/dialogs.js?v=4.4';
import { icon } from '../ui/icons.js';
import {
  escapeHtml, monthDiff, monthLabel, monthShort, plural,
} from '../utils.js';

let includeOngoing = false;

function renderTimelineGantt(tl, fromMonth) {
  if (!tl.milestones.length) {
    return emptyState({
      icon: 'flag',
      title: 'Nenhuma conta ou parcela com prazo final ativo',
      text: 'Cadastre um parcelamento ou defina um mês de término em uma conta mensal para enxergar até quando seus compromissos vão.',
      actions: `
        ${button('Novo parcelamento', { action: 'new-inst', ic: 'plus' })}
        ${button('Nova conta mensal', { action: 'new-bill', variant: 'ghost', ic: 'calendar' })}`,
    });
  }

  const totalSpan = Math.max(1, monthDiff(fromMonth, tl.lastEndMonth) + 1);

  return `
    <div class="runway-list">
      ${tl.milestones.map((m) => {
        const cat = getCategory('expense', m.category);
        const startOffset = Math.max(0, monthDiff(fromMonth, m.startMonth));
        const endOffset = Math.max(0, monthDiff(fromMonth, m.endMonth));
        const leftPct = Math.min(96, (startOffset / totalSpan) * 100);
        const widthPct = Math.max(4, ((endOffset - startOffset + 1) / totalSpan) * 100);

        return `
          <div class="runway-row">
            <div class="runway-row__info">
              ${categoryIcon('expense', m.category)}
              <div class="runway-row__text">
                <strong>
                  ${escapeHtml(m.title)}
                  <span class="pill">${m.kind === 'installment' ? `${icon('card')}Parcela` : `${icon('calendar')}Conta`}</span>
                </strong>
                <span class="muted">${money(m.monthlyAmount)}/mês • faltam ${plural(m.remainingMonths, 'mês', 'meses')} (${money(m.remainingAmount)})</span>
              </div>
              <div class="runway-row__end">
                <span class="badge badge--neutral">${icon('flag')}Acaba em ${monthShort(m.endMonth)}</span>
              </div>
            </div>
            <div class="runway-track" title="De ${monthShort(m.startMonth < fromMonth ? fromMonth : m.startMonth)} até ${monthShort(m.endMonth)}">
              <div class="runway-bar" style="left:${leftPct.toFixed(1)}%; width:${Math.min(100 - leftPct, widthPct).toFixed(1)}%; --cat:${cat.color}"></div>
            </div>
          </div>`;
      }).join('')}
    </div>`;
}

export const horizonView = {
  id: 'horizonte',
  title: 'Fim das contas',
  usesMonth: true,

  render(ctx) {
    const tl = obligationsTimeline(ctx.state, ctx.month);
    const labels = tl.months.map((m) => monthShort(m.month));
    const finiteValues = tl.months.map((m) => m.finiteTotal);
    const grandValues = tl.months.map((m) => m.grandTotal);
    const zeroIndex = tl.freeMonth ? tl.months.findIndex((m) => m.month === tl.freeMonth) : -1;

    return `
      ${pageHeader({
        title: 'Até onde acabam as contas',
        subtitle: `Projeção completa a partir de <strong>${monthLabel(ctx.month)}</strong> até quitar todos os compromissos com prazo`,
        actions: `
          ${button('Novo parcelamento', { action: 'new-inst', variant: 'ghost', ic: 'card' })}
          ${button('Nova conta', { action: 'new-bill', ic: 'plus' })}`,
      })}

      <section class="stats stats--4">
        ${statCard({
          label: 'Última conta acaba em',
          icon: 'flag',
          variant: 'income',
          value: `<span>${tl.lastEndMonth ? monthShort(tl.lastEndMonth) : '—'}</span>`,
          footer: tl.lastEndMonth
            ? `<span>Livre em <strong>${monthLabel(tl.freeMonth)}</strong></span>`
            : 'Nenhum compromisso com prazo',
        })}
        ${statCard({
          label: 'Tempo até zerar',
          icon: 'clock',
          variant: 'violet',
          value: `<span>${tl.monthsUntilFree ? plural(tl.monthsUntilFree, 'mês', 'meses') : '0 meses'}</span>`,
          footer: `${plural(tl.milestones.length, 'compromisso')} com término definido`,
        })}
        ${statCard({
          label: 'Total restante até o fim',
          icon: 'trendingDown',
          variant: 'primary',
          value: money(tl.totalFiniteRemaining),
          footer: 'Soma de todas as parcelas e contas com fim',
        })}
        ${statCard({
          label: 'Contas fixas contínuas',
          icon: 'calendar',
          variant: 'warning',
          value: money(tl.ongoingMonthlyTotal),
          footer: tl.ongoingCount ? `${plural(tl.ongoingCount, 'conta')} sem data de término` : 'Nenhuma conta contínua',
        })}
      </section>

      <article class="card">
        <header class="card__header">
          <div>
            <h2 class="card__title">Curva de queda das contas</h2>
            <p class="card__subtitle">Veja mês a mês o valor caindo conforme cada parcelamento ou contrato chega ao fim</p>
          </div>
          ${tl.ongoingCount ? `
            <label class="check check--inline">
              <input type="checkbox" data-action="toggle-ongoing" ${includeOngoing ? 'checked' : ''}>
              <span class="check__box"></span>
              <span class="check__label">Somar contas contínuas (${money(tl.ongoingMonthlyTotal)}/mês)</span>
            </label>` : ''}
        </header>
        ${tl.milestones.length || includeOngoing
          ? areaRunwayChart({
            labels,
            values: includeOngoing ? grandValues : finiteValues,
            secondaryValues: includeOngoing ? finiteValues : null,
            zeroIndex: includeOngoing ? -1 : zeroIndex,
          })
          : emptyState({ icon: 'trendingDown', title: 'Sem curva para exibir ainda', text: 'Adicione parcelamentos ou contas com data final para visualizar a queda até zero.' })}
      </article>

      <article class="card">
        <header class="card__header">
          <div>
            <h2 class="card__title">Quando cada conta termina</h2>
            <p class="card__subtitle">Ordenado da que acaba mais cedo para a última</p>
          </div>
        </header>
        ${renderTimelineGantt(tl, ctx.month)}
      </article>`;
  },

  actions: {
    'toggle-ongoing': (el, ctx) => {
      includeOngoing = !includeOngoing;
      ctx.rerender();
    },
    'new-inst': (el, ctx) => openInstallmentForm(ctx.store, { month: ctx.month }),
    'new-bill': (el, ctx) => openBillForm(ctx.store, { month: ctx.month }),
  },
};
