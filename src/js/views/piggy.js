/**
 * Tela: Cofrinho — gestão de dinheiro guardado (entradas e saídas da reserva).
 * Soma no total geral de dinheiro em conta, sem aparecer no total de gastos.
 */
import { piggySummary, sortPiggyEntries, totalAccountMoney } from '../services/finance.js?v=4.4';
import {
  button, emptyState, iconButton, money, pageHeader, progressBar, statCard,
} from '../ui/components.js';
import { deletePiggyEntry, openPiggyForm, openPiggyGoalForm } from '../ui/dialogs.js?v=4.4';
import { icon } from '../ui/icons.js';
import { escapeHtml, formatDate, monthLabel, plural } from '../utils.js';

let filterType = 'all'; // 'all' | 'deposit' | 'withdraw'

export const piggyView = {
  id: 'cofrinho',
  title: 'Cofrinho',
  usesMonth: false,

  render(ctx) {
    const { state } = ctx;
    const p = piggySummary(state);
    const totalInAccount = totalAccountMoney(state);
    const allEntries = sortPiggyEntries(state.piggy?.entries ?? []);
    const shown = allEntries.filter((e) => filterType === 'all' || e.type === filterType);

    const goalCard = p.goal > 0
      ? statCard({
        label: 'Meta do cofrinho',
        icon: 'target',
        variant: 'violet',
        value: money(p.goal),
        footer: `${progressBar(p.goalProgress, { variant: 'success' })}<span>${Math.round(p.goalProgress * 100)}% alcançado${p.balance >= p.goal ? ' 🎉' : ` • faltam ${money(Math.max(0, p.goal - p.balance))}`}</span>`,
      })
      : statCard({
        label: 'Meta do cofrinho',
        icon: 'target',
        variant: 'violet',
        value: '<span class="muted">Sem meta</span>',
        footer: '<button type="button" class="link" data-action="edit-goal">Definir uma meta de economia</button>',
      });

    const listHtml = !allEntries.length
      ? emptyState({
        icon: 'piggy',
        title: 'Seu cofrinho ainda está vazio',
        text: 'Guarde valores aqui e gerencie depósitos e retiradas. Tudo soma no seu dinheiro total em conta, sem contar como gasto do mês.',
        actions: button('Guardar primeiro valor', { action: 'deposit', ic: 'plus' }),
      })
      : !shown.length
        ? emptyState({
          icon: 'search',
          title: 'Nenhuma movimentação neste filtro',
          actions: button('Ver todas', { action: 'clear-filter', variant: 'ghost' }),
        })
        : `<ul class="list list--card">${shown.map((e) => {
          const isDeposit = e.type === 'deposit';
          return `
            <li class="list-item list-item--tx">
              <span class="cat-icon" style="--cat:${isDeposit ? '#22c55e' : '#f59e0b'}">${icon(isDeposit ? 'arrowUp' : 'arrowDown')}</span>
              <div class="list-item__main">
                <strong>${escapeHtml(e.description)}</strong>
                <span class="muted">${isDeposit ? 'Entrada no cofrinho' : 'Saída do cofrinho'} • ${formatDate(e.date)}${e.notes ? ` • ${escapeHtml(e.notes)}` : ''}</span>
              </div>
              <div class="list-item__end">
                ${money(isDeposit ? e.amount : -e.amount, { sign: true, type: isDeposit ? 'income' : 'expense' })}
              </div>
              <div class="list-item__actions">
                ${iconButton('edit', { action: 'edit-entry', label: 'Editar', attrs: `data-id="${e.id}"` })}
                ${iconButton('trash', { action: 'delete-entry', label: 'Excluir', variant: 'danger', attrs: `data-id="${e.id}"` })}
              </div>
            </li>`;
        }).join('')}</ul>`;

    return `
      ${pageHeader({
        title: 'Cofrinho',
        subtitle: 'Gerencie entradas e saídas do dinheiro guardado (soma no total em conta, sem entrar nos gastos)',
        actions: `
          ${button('Meta', { action: 'edit-goal', variant: 'ghost', ic: 'target' })}
          ${button('Guardar', { action: 'deposit', variant: 'soft-income', ic: 'arrowUp' })}
          ${button('Retirar', { action: 'withdraw', variant: 'soft-expense', ic: 'arrowDown' })}`,
      })}

      <section class="stats">
        ${statCard({
          label: 'Total no cofrinho',
          icon: 'piggy',
          variant: 'income',
          value: money(p.balance),
          footer: `${plural(p.count, 'movimentação', 'movimentações')} registradas`,
        })}
        ${statCard({
          label: 'Total geral em conta',
          icon: 'wallet',
          variant: totalInAccount >= 0 ? 'primary' : 'danger',
          value: money(totalInAccount),
          footer: `Saldo livre + ${money(p.balance)} do cofrinho`,
        })}
        ${statCard({
          label: 'Total guardado / retirado',
          icon: 'scale',
          variant: 'warning',
          value: money(p.totalDeposited),
          footer: `Retirado até hoje: ${money(p.totalWithdrawn)}`,
        })}
        ${goalCard}
      </section>

      <article class="card">
        <header class="card__header">
          <div>
            <h2 class="card__title">Histórico do cofrinho</h2>
            <p class="card__subtitle">Entradas (depósitos) e saídas (resgates) da sua reserva</p>
          </div>
          ${allEntries.length ? `
            <div class="segmented segmented--sm" role="radiogroup" aria-label="Filtro do cofrinho">
              ${[['all', 'Todos'], ['deposit', 'Entradas'], ['withdraw', 'Saídas']].map(([v, l]) => `
                <label class="segmented__item">
                  <input type="radio" name="piggy-filter" value="${v}" data-action="filter" data-type="${v}" ${filterType === v ? 'checked' : ''}>
                  <span>${l}</span>
                </label>`).join('')}
            </div>` : ''}
        </header>
        ${listHtml}
      </article>`;
  },

  actions: {
    deposit: (el, ctx) => openPiggyForm(ctx.store, { type: 'deposit', date: ctx.today }),
    withdraw: (el, ctx) => openPiggyForm(ctx.store, { type: 'withdraw', date: ctx.today }),
    'edit-goal': (el, ctx) => openPiggyGoalForm(ctx.store),
    filter: (el, ctx) => {
      filterType = el.dataset.type;
      ctx.rerender();
    },
    'clear-filter': (el, ctx) => {
      filterType = 'all';
      ctx.rerender();
    },
    'edit-entry': (el, ctx) => {
      const entry = ctx.state.piggy?.entries?.find((e) => e.id === el.dataset.id);
      if (entry) openPiggyForm(ctx.store, { entry });
    },
    'delete-entry': (el, ctx) => {
      const entry = ctx.state.piggy?.entries?.find((e) => e.id === el.dataset.id);
      if (entry) deletePiggyEntry(ctx.store, entry);
    },
  },
};
