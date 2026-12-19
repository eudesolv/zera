/**
 * Formulários (modais) de criação/edição/pagamento.
 * Centralizados aqui para poderem ser abertos de qualquer tela.
 */
import { cardOptions } from '../config/cards.js';
import { categoryOptions } from '../config/categories.js';
import {
  accountBalance, billsForMonth, installmentDueDate, installmentInfo, installmentsForMonth, isInstallmentParcelPaid,
} from '../services/finance.js?v=4.4';
import {
  addMonths, centsToInput, escapeHtml, formatDate, formatMoney, monthDiff, monthKey, monthLabel, monthShort, parseISODate, plural, toCents, todayISO, toISODate,
} from '../utils.js';
import { confirmDialog, openModal } from './modal.js';
import { field, row, segmented } from './forms.js';
import { icon } from './icons.js';
import { toast } from './toast.js';

const TYPE_OPTIONS = [
  { value: 'expense', label: 'Saída', className: 'is-expense', icon: icon('arrowDown') },
  { value: 'income', label: 'Entrada', className: 'is-income', icon: icon('arrowUp') },
];

const requireMoney = (value, label = 'valor') => {
  const cents = toCents(value);
  if (!Number.isFinite(cents) || cents <= 0) throw new Error(`Informe um ${label} válido maior que zero.`);
  return cents;
};

const requireText = (value, label) => {
  if (!String(value ?? '').trim()) throw new Error(`Informe ${label}.`);
  return String(value).trim();
};

const requireInt = (value, label, min, max) => {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw new Error(`${label} deve ser um número entre ${min} e ${max}.`);
  return n;
};

const fillSelect = (select, options, selected) => {
  select.innerHTML = options
    .map((o) => `<option value="${escapeHtml(o.value)}" ${o.value === selected ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
    .join('');
};

const defaultPaymentDate = (targetMonth, fallbackDueDate, today = todayISO()) =>
  targetMonth < today.slice(0, 7) ? fallbackDueDate : today;

const renderBalanceImpact = (currentChecking, payAmount, extraHtml = '') => {
  const after = currentChecking - payAmount;
  return `
    <div class="preview" data-balance-preview>
      <div>
        <span>Valor a pagar</span>
        <strong class="money" data-pay-amount>${formatMoney(payAmount)}</strong>
      </div>
      <div>
        <span>Saldo da conta</span>
        <strong class="money">${formatMoney(currentChecking)}</strong>
      </div>
      <div>
        <span>Saldo após pagar</span>
        <strong class="money ${after < 0 ? 'money--expense' : ''}" data-balance-after>${formatMoney(after)}</strong>
      </div>
      ${extraHtml}
    </div>
    <p class="callout">${icon('wallet')}<span>Desconta automaticamente do <strong>saldo da conta</strong> (o cofrinho permanece à parte).</span></p>`;
};

/* ------------------------------------------------------------------ */
/* Lançamentos                                                         */
/* ------------------------------------------------------------------ */

const tomorrowISO = (today = todayISO()) => {
  const d = parseISODate(today);
  d.setDate(d.getDate() + 1);
  return toISODate(d);
};

export function openTransactionForm(store, { tx = null, type = 'expense', scheduled = false, date = todayISO() } = {}) {
  const today = todayISO();
  const initialScheduled = tx ? Boolean(tx.scheduled && tx.date > today) : Boolean(type === 'income' && scheduled);
  const initialDate = !tx && initialScheduled && date <= today ? tomorrowISO(today) : date;
  const current = tx ?? { type, description: '', amount: 0, category: '', paymentMethod: 'cash', scheduled: initialScheduled, date: initialDate, notes: '' };
  const linked = tx?.billId ? 'uma conta mensal' : tx?.installmentId ? 'um parcelamento' : '';
  const initialIncomeMode = current.type === 'income' && (current.scheduled || current.date > today) ? 'future' : 'now';

  openModal({
    title: tx ? 'Editar lançamento' : (initialScheduled ? 'Novo lançamento futuro' : 'Novo lançamento'),
    submitLabel: tx ? 'Salvar alterações' : 'Adicionar',
    body: `
      ${segmented({ name: 'type', value: current.type, options: TYPE_OPTIONS, className: 'segmented--type' })}
      ${linked ? `<p class="callout">${icon('info')} Este lançamento está vinculado a ${linked}.</p>` : ''}
      <div data-income-mode-wrap ${current.type !== 'income' ? 'hidden' : ''}>
        ${segmented({
          name: 'incomeMode',
          value: initialIncomeMode,
          options: [
            { value: 'now', label: 'Entrada imediata', icon: icon('check') },
            { value: 'future', label: 'Lançamento futuro', icon: icon('clock') },
          ],
          className: 'segmented--sm',
        })}
        <p class="callout" data-future-hint ${initialIncomeMode !== 'future' ? 'hidden' : ''} style="margin-top:10px">
          ${icon('clock')}
          <span>Já valida o valor no seu <strong>Total em conta</strong> agora, mas a entrada só constará no dia selecionado.</span>
        </p>
      </div>
      ${field({ label: 'Descrição', name: 'description', value: current.description, attrs: 'autofocus maxlength="80" placeholder="Ex.: Salário, Freelance, Supermercado"' })}
      ${row(
        field({ label: 'Valor', name: 'amount', type: 'money', value: centsToInput(current.amount) }),
        field({ label: initialIncomeMode === 'future' ? 'Dia da entrada' : 'Data', name: 'date', type: 'date', value: current.date }),
      )}
      <div data-payment-wrap ${current.type !== 'expense' || tx?.installmentId ? 'hidden' : ''}>
        ${row(
          field({ label: 'Categoria', name: 'category', type: 'select', value: current.category, options: categoryOptions(current.type) }),
          field({
            label: 'Pago com',
            name: 'paymentMethod',
            type: 'select',
            value: current.paymentMethod || 'cash',
            options: [
              { value: 'cash', label: 'Dinheiro / Pix / Débito' },
              { value: 'card', label: 'Cartão de crédito' },
            ],
          }),
        )}
      </div>
      <div data-income-cat-wrap ${current.type === 'expense' && !tx?.installmentId ? 'hidden' : ''}>
        ${field({ label: 'Categoria', name: 'categoryAlt', type: 'select', value: current.category, options: categoryOptions(current.type) })}
      </div>
      ${field({ label: 'Observações', name: 'notes', type: 'textarea', value: current.notes, attrs: 'maxlength="300" placeholder="Opcional"' })}
    `,
    onOpen(form) {
      const payWrap = form.querySelector('[data-payment-wrap]');
      const incCatWrap = form.querySelector('[data-income-cat-wrap]');
      const incModeWrap = form.querySelector('[data-income-mode-wrap]');
      const futureHint = form.querySelector('[data-future-hint]');
      const dateLabel = form.querySelector(`label[for="${form.elements.date.id}"]`);

      const syncModeUI = () => {
        const isInc = form.elements.type.value === 'income';
        const isFuture = isInc && form.elements.incomeMode.value === 'future';
        incModeWrap.hidden = !isInc;
        futureHint.hidden = !isFuture;
        dateLabel.textContent = isFuture ? 'Dia da entrada' : 'Data';
      };

      form.addEventListener('change', (e) => {
        if (e.target.name === 'type') {
          const nextType = e.target.value;
          const opts = categoryOptions(nextType);
          fillSelect(form.elements.category, opts);
          fillSelect(form.elements.categoryAlt, opts);
          const showPay = nextType === 'expense' && !tx?.installmentId;
          payWrap.hidden = !showPay;
          incCatWrap.hidden = showPay;
          syncModeUI();
        } else if (e.target.name === 'incomeMode') {
          if (e.target.value === 'future' && form.elements.date.value <= today) {
            form.elements.date.value = tomorrowISO(today);
          } else if (e.target.value === 'now' && form.elements.date.value > today) {
            form.elements.date.value = today;
          }
          syncModeUI();
        } else if (e.target.name === 'date' && form.elements.type.value === 'income') {
          const wantFuture = form.elements.date.value > today ? 'future' : 'now';
          form.elements.incomeMode.value = wantFuture;
          syncModeUI();
        }
      });
    },
    onSubmit(data) {
      const isExpenseWithMethod = data.type === 'expense' && !tx?.installmentId;
      const chosenDate = requireText(data.date, 'a data');
      const isFutureIncome = data.type === 'income' && (data.incomeMode === 'future' || chosenDate > today);
      if (data.type === 'income' && data.incomeMode === 'future' && chosenDate <= today) {
        throw new Error('Escolha um dia futuro para agendar o lançamento futuro.');
      }

      const payload = {
        type: data.type,
        description: requireText(data.description, 'uma descrição'),
        amount: requireMoney(data.amount),
        date: chosenDate,
        category: isExpenseWithMethod ? data.category : data.categoryAlt,
        paymentMethod: isExpenseWithMethod ? data.paymentMethod : (tx?.paymentMethod || 'cash'),
        scheduled: isFutureIncome,
        notes: data.notes,
      };
      if (tx) {
        store.updateTransaction(tx.id, payload);
        toast('Lançamento atualizado.');
      } else {
        store.addTransaction(payload);
        if (isFutureIncome) {
          toast(`Lançamento futuro agendado para ${formatDate(chosenDate)}!`);
        } else {
          toast(payload.type === 'income' ? 'Entrada adicionada.' : 'Saída adicionada.');
        }
      }
    },
  });
}

export async function deleteTransaction(store, tx) {
  const linked = tx.billId || tx.installmentId;
  const ok = await confirmDialog({
    title: 'Excluir lançamento?',
    message: `"${tx.description}" será removido permanentemente.${linked ? ' O pagamento vinculado (conta ou parcela) também será desfeito.' : ''}`,
    confirmLabel: 'Excluir',
  });
  if (!ok) return;
  store.deleteTransaction(tx.id);
  toast('Lançamento excluído.');
}

/* ------------------------------------------------------------------ */
/* Contas mensais                                                      */
/* ------------------------------------------------------------------ */

export function openBillForm(store, { bill = null, month = monthKey() } = {}) {
  const current = bill ?? { name: '', amount: 0, dueDay: 10, category: 'contas', startMonth: month, endMonth: null, active: true, notes: '' };

  openModal({
    title: bill ? 'Editar conta mensal' : 'Nova conta mensal',
    subtitle: 'Contas recorrentes (aluguel, internet, assinaturas, contratos com prazo...).',
    submitLabel: bill ? 'Salvar alterações' : 'Adicionar conta',
    body: `
      ${field({ label: 'Nome da conta', name: 'name', value: current.name, attrs: 'autofocus maxlength="60" placeholder="Ex.: Internet"' })}
      ${row(
        field({ label: 'Valor mensal', name: 'amount', type: 'money', value: centsToInput(current.amount), hint: 'Valor estimado. Pode ser ajustado ao pagar.' }),
        field({ label: 'Dia do vencimento', name: 'dueDay', type: 'number', value: current.dueDay, attrs: 'min="1" max="31" step="1"' }),
      )}
      ${field({ label: 'Categoria', name: 'category', type: 'select', value: current.category, options: categoryOptions('expense') })}
      ${row(
        field({ label: 'Começa em', name: 'startMonth', type: 'month', value: current.startMonth }),
        field({ label: 'Termina em (opcional)', name: 'endMonth', type: 'month', value: current.endMonth ?? '', hint: 'Deixe vazio se for contínua.' }),
      )}
      ${field({ label: 'Observações', name: 'notes', type: 'textarea', value: current.notes, attrs: 'maxlength="300" placeholder="Opcional"' })}
      ${bill ? field({ label: 'Conta ativa', name: 'active', type: 'checkbox', value: current.active, hint: 'Desative para parar de exibi-la nos próximos meses.' }) : ''}
    `,
    onSubmit(data) {
      const startMonth = requireText(data.startMonth, 'o mês de início');
      const endMonth = String(data.endMonth ?? '').trim() || null;
      if (endMonth && endMonth < startMonth) {
        throw new Error('O mês de término não pode ser anterior ao mês de início.');
      }
      const payload = {
        name: requireText(data.name, 'o nome da conta'),
        amount: requireMoney(data.amount),
        dueDay: requireInt(data.dueDay, 'O dia do vencimento', 1, 31),
        category: data.category,
        startMonth,
        endMonth,
        notes: data.notes,
      };
      if (bill) {
        store.updateBill(bill.id, { ...payload, active: data.active });
        toast('Conta atualizada.');
      } else {
        store.addBill(payload);
        toast('Conta mensal adicionada.');
      }
    },
  });
}

export function openPayBillForm(store, item, today = todayISO()) {
  const { bill, month, dueDate } = item;
  const defaultDate = defaultPaymentDate(month, dueDate, today);
  const currentChecking = accountBalance(store.getState(), null, today);

  openModal({
    title: `Pagar ${bill.name}`,
    subtitle: `Referente a ${monthShort(month)} • vencimento ${formatDate(dueDate)}`,
    submitLabel: 'Confirmar pagamento',
    body: `
      ${row(
        field({ label: 'Valor pago', name: 'amount', type: 'money', value: centsToInput(bill.amount), attrs: 'autofocus' }),
        field({ label: 'Data do pagamento', name: 'date', type: 'date', value: defaultDate }),
      )}
      ${renderBalanceImpact(currentChecking, bill.amount)}
    `,
    onOpen(form) {
      const amountEl = form.elements.amount;
      const payEl = form.querySelector('[data-pay-amount]');
      const afterEl = form.querySelector('[data-balance-after]');
      amountEl.addEventListener('input', () => {
        const raw = toCents(amountEl.value);
        const val = Number.isFinite(raw) && raw > 0 ? raw : 0;
        const after = currentChecking - val;
        if (payEl) payEl.textContent = formatMoney(val);
        if (afterEl) {
          afterEl.textContent = formatMoney(after);
          afterEl.classList.toggle('money--expense', after < 0);
        }
      });
    },
    onSubmit(data) {
      store.payBill(bill.id, month, {
        amount: requireMoney(data.amount),
        date: requireText(data.date, 'a data'),
      });
      toast(`${bill.name} paga e descontada do saldo da conta.`);
    },
  });
}

export function openPayMonthBillsForm(store, month, today = todayISO()) {
  const pending = billsForMonth(store.getState(), month, today).filter((b) => !b.payment);
  if (!pending.length) return;
  const totalPending = pending.reduce((acc, x) => acc + x.amount, 0);
  const defaultDate = defaultPaymentDate(month, `${month}-10`, today);
  const currentChecking = accountBalance(store.getState(), null, today);

  openModal({
    title: `Pagar contas de ${monthLabel(month)}`,
    subtitle: `${plural(pending.length, 'conta mensal', 'contas mensais')} em aberto neste mês`,
    submitLabel: 'Confirmar pagamento',
    body: `
      ${renderBalanceImpact(currentChecking, totalPending, `<div><span>Contas incluídas</span><strong>${plural(pending.length, 'conta')}</strong></div>`)}
      <ul class="month-pay-summary">
        ${pending.map((x) => `
          <li>
            <span>${escapeHtml(x.bill.name)} <small class="muted">(dia ${x.bill.dueDay})</small></span>
            <strong class="money">${formatMoney(x.amount)}</strong>
          </li>`).join('')}
      </ul>
      ${field({ label: 'Data do pagamento', name: 'date', type: 'date', value: defaultDate, attrs: 'autofocus' })}
    `,
    onSubmit(data) {
      store.payMonthBills(month, {
        date: requireText(data.date, 'a data'),
      });
      toast(`Contas de ${monthLabel(month)} pagas e descontadas do saldo da conta!`);
    },
  });
}

export async function unpayBill(store, item) {
  const ok = await confirmDialog({
    title: 'Desfazer pagamento?',
    message: `O pagamento de "${item.bill.name}" em ${monthShort(item.month)} será desfeito e o lançamento correspondente removido.`,
    confirmLabel: 'Desfazer',
  });
  if (!ok) return;
  store.unpayBill(item.bill.id, item.month);
  toast('Pagamento desfeito.', { type: 'info' });
}

export async function deleteBill(store, bill) {
  const ok = await confirmDialog({
    title: 'Excluir conta mensal?',
    message: `"${bill.name}" deixará de aparecer em todos os meses. Os lançamentos já registrados continuam no histórico.`,
    confirmLabel: 'Excluir',
  });
  if (!ok) return;
  store.deleteBill(bill.id);
  toast('Conta excluída.');
}

/* ------------------------------------------------------------------ */
/* Parcelamentos                                                       */
/* ------------------------------------------------------------------ */

export function openInstallmentForm(store, { inst = null, month = null } = {}) {
  const thisMonth = month || monthKey();
  const state = store.getState();
  const options = cardOptions(state);
  const current = inst ?? {
    description: '', category: 'compras', card: 'nubank', installmentAmount: 0, totalInstallments: 10,
    paidInstallments: 0, firstMonth: thisMonth, dueDay: 10, notes: '',
  };

  openModal({
    title: inst ? 'Editar parcelamento' : 'Novo parcelamento',
    subtitle: 'Compras parceladas, financiamentos, empréstimos...',
    submitLabel: inst ? 'Salvar alterações' : 'Adicionar parcelamento',
    body: `
      ${field({ label: 'Descrição', name: 'description', value: current.description, attrs: 'autofocus maxlength="60" placeholder="Ex.: Geladeira"' })}
      ${row(
        field({ label: 'Cartão utilizado', name: 'card', type: 'select', value: current.card || 'sem-cartao', options }),
        field({ label: 'Categoria', name: 'category', type: 'select', value: current.category, options: categoryOptions('expense') }),
      )}
      <div data-custom-card-wrap hidden>
        ${field({ label: 'Nome do outro cartão', name: 'customCard', value: '', attrs: 'maxlength="40" placeholder="Ex.: Will Bank, Porto Bank..."' })}
      </div>
      ${segmented({
        name: 'mode', value: 'parcel', options: [
          { value: 'parcel', label: 'Informar valor da parcela' },
          { value: 'total', label: 'Informar valor total' },
        ],
      })}
      ${row(
        field({ label: 'Valor da parcela', name: 'value', type: 'money', value: centsToInput(current.installmentAmount) }),
        field({ label: 'Nº de parcelas', name: 'totalInstallments', type: 'number', value: current.totalInstallments, attrs: 'min="1" max="480" step="1"' }),
      )}
      ${row(
        field({ label: 'Mês da 1ª parcela', name: 'firstMonth', type: 'month', value: current.firstMonth }),
        field({ label: 'Dia do vencimento', name: 'dueDay', type: 'number', value: current.dueDay, attrs: 'min="1" max="31" step="1"' }),
      )}
      ${field({ label: 'Parcelas já pagas', name: 'paidInstallments', type: 'number', value: current.paidInstallments, attrs: 'min="0" step="1"', hint: 'Sugerido automaticamente pelas datas.' })}
      ${field({ label: 'Observações', name: 'notes', type: 'textarea', value: current.notes, attrs: 'maxlength="300" placeholder="Opcional (loja, observação...)"' })}
      <div class="preview" data-preview></div>
    `,
    onOpen(form) {
      const els = form.elements;
      let paidTouched = Boolean(inst);
      const valueLabel = form.querySelector(`label[for="${els.value.id}"]`);
      const customWrap = form.querySelector('[data-custom-card-wrap]');

      const syncCustomCard = () => {
        const isCustom = els.card.value === '__custom__';
        customWrap.hidden = !isCustom;
        if (isCustom) els.customCard.focus();
      };
      els.card.addEventListener('change', syncCustomCard);

      const compute = () => {
        const n = Math.max(1, Number(els.totalInstallments.value) || 1);
        const raw = toCents(els.value.value);
        const value = Number.isFinite(raw) ? raw : 0;
        const parcel = els.mode.value === 'total' ? Math.round(value / n) : value;
        return { n, parcel, total: parcel * n };
      };

      const update = () => {
        valueLabel.textContent = els.mode.value === 'total' ? 'Valor total' : 'Valor da parcela';
        const { n, parcel, total } = compute();
        if (!paidTouched && els.firstMonth.value) {
          els.paidInstallments.value = Math.min(n, Math.max(0, monthDiff(els.firstMonth.value, thisMonth)));
        }
        const paid = Math.min(n, Number(els.paidInstallments.value) || 0);
        const end = els.firstMonth.value ? monthShort(addMonths(els.firstMonth.value, n - 1)) : '—';
        form.querySelector('[data-preview]').innerHTML = `
          <div><span>Parcelas</span><strong>${n}x de <span class="money">${formatMoney(parcel)}</span></strong></div>
          <div><span>Total</span><strong class="money">${formatMoney(total)}</strong></div>
          <div><span>Falta pagar</span><strong class="money">${formatMoney((n - paid) * parcel)}</strong></div>
          <div><span>Termina em</span><strong>${end}</strong></div>`;
      };

      els.paidInstallments.addEventListener('input', () => { paidTouched = true; });
      els.mode.forEach?.((r) => r.addEventListener('change', () => {
        // converte o valor digitado ao trocar o modo (parcela <-> total)
        const n = Math.max(1, Number(els.totalInstallments.value) || 1);
        const raw = toCents(els.value.value);
        if (Number.isFinite(raw) && raw > 0) {
          els.value.value = centsToInput(r.value === 'total' ? raw * n : Math.round(raw / n));
        }
        update();
      }));
      form.addEventListener('input', update);
      update();
    },
    onSubmit(data) {
      const totalInstallments = requireInt(data.totalInstallments, 'O número de parcelas', 1, 480);
      const value = requireMoney(data.value, data.mode === 'total' ? 'valor total' : 'valor da parcela');
      const cardValue = data.card === '__custom__'
        ? requireText(data.customCard, 'o nome do cartão')
        : (data.card || 'sem-cartao');
      const payload = {
        description: requireText(data.description, 'uma descrição'),
        category: data.category,
        card: cardValue,
        installmentAmount: data.mode === 'total' ? Math.round(value / totalInstallments) : value,
        totalInstallments,
        paidInstallments: requireInt(data.paidInstallments || 0, 'Parcelas já pagas', 0, totalInstallments),
        firstMonth: requireText(data.firstMonth, 'o mês da primeira parcela'),
        dueDay: requireInt(data.dueDay, 'O dia do vencimento', 1, 31),
        notes: data.notes,
      };
      if (inst) {
        store.updateInstallment(inst.id, payload);
        toast('Parcelamento atualizado.');
      } else {
        store.addInstallment(payload);
        toast('Parcelamento adicionado.');
      }
    },
  });
}

export function openPayMonthInstallmentsForm(store, month, today = todayISO()) {
  const pending = installmentsForMonth(store.getState(), month, today).filter((x) => !x.paid);
  if (!pending.length) return;
  const totalPending = pending.reduce((acc, x) => acc + x.amount, 0);
  const defaultDate = defaultPaymentDate(month, `${month}-10`, today);
  const currentChecking = accountBalance(store.getState(), null, today);

  openModal({
    title: `Pagar mensal de ${monthLabel(month)}`,
    subtitle: `${plural(pending.length, 'parcelamento')} em aberto neste mês`,
    submitLabel: 'Confirmar pagamento mensal',
    body: `
      ${renderBalanceImpact(currentChecking, totalPending, `<div><span>Parcelas incluídas</span><strong>${plural(pending.length, 'parcela')}</strong></div>`)}
      <ul class="month-pay-summary">
        ${pending.map((x) => `
          <li>
            <span>${escapeHtml(x.inst.description)} <small class="muted">(${x.number}/${x.inst.totalInstallments})</small></span>
            <strong class="money">${formatMoney(x.amount)}</strong>
          </li>`).join('')}
      </ul>
      ${field({ label: 'Data do pagamento', name: 'date', type: 'date', value: defaultDate, attrs: 'autofocus' })}
    `,
    onSubmit(data) {
      store.payMonthInstallments(month, {
        date: requireText(data.date, 'a data'),
      });
      const nextMonth = addMonths(month, 1);
      const hasNext = installmentsForMonth(store.getState(), nextMonth, today).some((x) => !x.paid);
      toast(
        hasNext
          ? `Mensal de ${monthLabel(month)} quitado e descontado do saldo! Próximas parcelas somente em ${monthShort(nextMonth)}.`
          : `🎉 Mensal de ${monthLabel(month)} quitado e descontado do saldo da conta!`,
      );
    },
  });
}

export async function unpayMonthInstallmentsDialog(store, month, today = todayISO()) {
  const paid = installmentsForMonth(store.getState(), month, today).filter((x) => x.paid);
  if (!paid.length) return;

  if (paid.length === 1) {
    const item = paid[0];
    const ok = await confirmDialog({
      title: `Desfazer pagamento de ${monthLabel(month)}?`,
      message: `A parcela ${item.number}/${item.inst.totalInstallments} de "${item.inst.description}" voltará a aparecer em ${monthLabel(month)} e o lançamento correspondente será removido.`,
      confirmLabel: 'Desfazer',
    });
    if (!ok) return;
    store.unpayMonthInstallments(month, { ids: [item.inst.id] });
    toast('Pagamento mensal desfeito.', { type: 'info' });
    return;
  }

  openModal({
    title: `Desfazer pagamento de ${monthLabel(month)}`,
    subtitle: 'Selecione as parcelas deste mês que devem voltar a ficar em aberto:',
    submitLabel: 'Desfazer pagamento',
    danger: true,
    body: `
      <ul class="month-pay-summary">
        ${paid.map((x) => `
          <li>
            <label class="check">
              <input type="checkbox" name="unpay_${escapeHtml(x.inst.id)}" data-inst-id="${escapeHtml(x.inst.id)}" checked>
              <span class="check__box"></span>
              <span class="check__label">${escapeHtml(x.inst.description)} <small class="muted">(${x.number}/${x.inst.totalInstallments})</small></span>
            </label>
            <strong class="money">${formatMoney(x.amount)}</strong>
          </li>`).join('')}
      </ul>
    `,
    onSubmit(_data, form) {
      const ids = [...form.querySelectorAll('input[data-inst-id]:checked')].map((cb) => cb.dataset.instId);
      if (!ids.length) throw new Error('Selecione ao menos uma parcela para desfazer.');
      store.unpayMonthInstallments(month, { ids });
      toast('Pagamento mensal desfeito.', { type: 'info' });
    },
  });
}

export function openPayCardForm(store, cardGroup, month, today = todayISO()) {
  if (cardGroup.monthPending <= 0) return;
  const defaultDate = defaultPaymentDate(month, `${month}-10`, today);
  const currentChecking = accountBalance(store.getState(), null, today);

  openModal({
    title: `Pagar cartão ${cardGroup.card.label}`,
    subtitle: `Fatura de ${monthShort(month)}: ${formatMoney(cardGroup.monthPending)} • Total colocado no cartão: ${formatMoney(cardGroup.totalPlaced)}`,
    submitLabel: 'Confirmar pagamento do cartão',
    body: `
      ${renderBalanceImpact(currentChecking, cardGroup.monthPending)}
      ${field({ label: 'Data do pagamento', name: 'date', type: 'date', value: defaultDate, attrs: 'autofocus' })}
    `,
    onSubmit(data) {
      store.payCardMonth(cardGroup.cardKey, month, {
        date: requireText(data.date, 'a data'),
      });
      toast(`Cartão ${cardGroup.card.label} pago e descontado do saldo da conta!`);
    },
  });
}

export async function unpayCardMonthDialog(store, cardGroup, month) {
  const ok = await confirmDialog({
    title: `Desfazer pagamento de ${cardGroup.card.label}?`,
    message: `As parcelas de ${monthShort(month)} deste cartão voltarão a ficar em aberto e o valor voltará ao saldo da conta.`,
    confirmLabel: 'Desfazer',
  });
  if (!ok) return;
  store.unpayCardMonth(cardGroup.cardKey, month);
  toast('Pagamento do cartão desfeito.', { type: 'info' });
}

export function openPayInstallmentForm(store, inst, today = todayISO(), { month = null, number = null } = {}) {
  const info = installmentInfo(inst, today);
  const parcelNumber = number ?? (month ? monthDiff(inst.firstMonth, month) + 1 : info.nextNumber);
  if (!parcelNumber || parcelNumber < 1 || parcelNumber > inst.totalInstallments || isInstallmentParcelPaid(inst, parcelNumber)) {
    return;
  }
  const parcelDueDate = installmentDueDate(inst, parcelNumber);
  const parcelMonth = parcelDueDate.slice(0, 7);
  const defaultDate = defaultPaymentDate(parcelMonth, parcelDueDate, today);
  const currentChecking = accountBalance(store.getState(), null, today);

  openModal({
    title: `Pagar parcela ${parcelNumber}/${info.total}`,
    subtitle: `${inst.description} • ${formatMoney(inst.installmentAmount)} • vencimento ${formatDate(parcelDueDate)}`,
    submitLabel: 'Confirmar pagamento',
    body: `
      ${renderBalanceImpact(currentChecking, inst.installmentAmount)}
      ${field({ label: 'Data do pagamento', name: 'date', type: 'date', value: defaultDate, attrs: 'autofocus' })}
    `,
    onSubmit(data) {
      store.payInstallment(inst.id, {
        date: requireText(data.date, 'a data'),
        number: parcelNumber,
      });
      const remaining = info.remainingCount - 1;
      toast(
        remaining === 0
          ? `🎉 ${inst.description} quitado e descontado do saldo da conta!`
          : `Parcela de ${monthShort(parcelMonth)} paga e descontada do saldo! Faltam ${remaining}.`,
      );
    },
  });
}

export async function undoInstallment(store, inst, { month = null, number = null } = {}) {
  const paidList = Array.isArray(inst.paidNumbers)
    ? inst.paidNumbers
    : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
  const targetNumber = number ?? (month ? monthDiff(inst.firstMonth, month) + 1 : paidList[paidList.length - 1]);
  if (!targetNumber || !paidList.includes(targetNumber)) return;

  const ok = await confirmDialog({
    title: 'Desfazer pagamento da parcela?',
    message: `A parcela ${targetNumber}/${inst.totalInstallments} de "${inst.description}" voltará a ficar em aberto e o lançamento correspondente será removido.`,
    confirmLabel: 'Desfazer',
  });
  if (!ok) return;
  store.undoInstallment(inst.id, { number: targetNumber });
  toast('Pagamento desfeito.', { type: 'info' });
}

export async function deleteInstallment(store, inst) {
  const ok = await confirmDialog({
    title: 'Excluir parcelamento?',
    message: `"${inst.description}" será removido. Os lançamentos já registrados continuam no histórico.`,
    confirmLabel: 'Excluir',
  });
  if (!ok) return;
  store.deleteInstallment(inst.id);
  toast('Parcelamento excluído.');
}

/* ------------------------------------------------------------------ */
/* Cofrinho (dinheiro guardado)                                        */
/* ------------------------------------------------------------------ */

const PIGGY_TYPE_OPTIONS = [
  { value: 'deposit', label: 'Guardar no cofrinho', className: 'is-income', icon: icon('arrowUp') },
  { value: 'withdraw', label: 'Retirar do cofrinho', className: 'is-expense', icon: icon('arrowDown') },
];

export function openPiggyForm(store, { entry = null, type = 'deposit', date = todayISO(), fromBalance = false, today = todayISO() } = {}) {
  const current = entry ?? { type, description: '', amount: 0, date, notes: '' };
  const currentChecking = accountBalance(store.getState(), null, today);
  const canTransferFromBalance = !entry && currentChecking > 0;
  const initialFromBalance = canTransferFromBalance && fromBalance && current.type === 'deposit';

  openModal({
    title: entry
      ? 'Editar movimentação do cofrinho'
      : (initialFromBalance ? 'Transferir saldo para o cofrinho' : 'Movimentar cofrinho'),
    subtitle: 'O valor do cofrinho soma no seu dinheiro total em conta, mas não entra na soma de gastos.',
    submitLabel: entry ? 'Salvar alterações' : 'Confirmar',
    body: `
      ${segmented({ name: 'type', value: current.type, options: PIGGY_TYPE_OPTIONS, className: 'segmented--type' })}
      ${canTransferFromBalance ? `
        <div data-transfer-option ${current.type === 'withdraw' ? 'hidden' : ''}>
          ${field({
            label: 'Transferir diretamente do saldo da conta',
            name: 'fromBalance',
            type: 'checkbox',
            value: initialFromBalance,
            hint: `Desconta do saldo disponível (${formatMoney(currentChecking)}) e guarda no cofrinho, sem contar como gasto.`,
          })}
          <div class="preview" data-transfer-preview ${initialFromBalance ? '' : 'hidden'}>
            <div>
              <span>Valor a transferir</span>
              <strong class="money" data-transfer-amount>${formatMoney(current.amount || 0)}</strong>
            </div>
            <div>
              <span>Saldo da conta</span>
              <strong class="money">${formatMoney(currentChecking)}</strong>
            </div>
            <div>
              <span>Saldo após transferir</span>
              <strong class="money ${currentChecking - (current.amount || 0) < 0 ? 'money--expense' : ''}" data-transfer-after>${formatMoney(currentChecking - (current.amount || 0))}</strong>
            </div>
          </div>
        </div>` : ''}
      ${field({
        label: 'Descrição',
        name: 'description',
        value: current.description,
        attrs: 'autofocus maxlength="80" placeholder="Ex.: Reserva de emergência, Viagem..."',
      })}
      ${row(
        field({ label: 'Valor', name: 'amount', type: 'money', value: centsToInput(current.amount) }),
        field({ label: 'Data', name: 'date', type: 'date', value: current.date }),
      )}
      ${field({ label: 'Observações', name: 'notes', type: 'textarea', value: current.notes, attrs: 'maxlength="300" placeholder="Opcional (onde está guardado, objetivo...)"' })}
    `,
    onOpen(form) {
      if (!canTransferFromBalance) return;
      const optionWrap = form.querySelector('[data-transfer-option]');
      const previewEl = form.querySelector('[data-transfer-preview]');
      const checkEl = form.elements.fromBalance;
      const amountEl = form.elements.amount;
      const transferAmtEl = form.querySelector('[data-transfer-amount]');
      const transferAfterEl = form.querySelector('[data-transfer-after]');

      const sync = () => {
        const selectedType = form.querySelector('input[name="type"]:checked')?.value || 'deposit';
        const isDeposit = selectedType === 'deposit';
        if (optionWrap) optionWrap.hidden = !isDeposit;
        const active = isDeposit && Boolean(checkEl?.checked);
        if (previewEl) previewEl.hidden = !active;

        const raw = toCents(amountEl.value);
        const val = Number.isFinite(raw) && raw > 0 ? raw : 0;
        const after = currentChecking - val;
        if (transferAmtEl) transferAmtEl.textContent = formatMoney(val);
        if (transferAfterEl) {
          transferAfterEl.textContent = formatMoney(after);
          transferAfterEl.classList.toggle('money--expense', after < 0);
        }
      };

      form.querySelectorAll('input[name="type"]').forEach((r) => r.addEventListener('change', sync));
      checkEl?.addEventListener('change', sync);
      amountEl?.addEventListener('input', sync);
      sync();
    },
    onSubmit(data) {
      const amount = requireMoney(data.amount);
      const txDate = requireText(data.date, 'a data');
      const isWithdraw = data.type === 'withdraw';
      const useBalanceTransfer = !entry && !isWithdraw && Boolean(data.fromBalance);

      if (useBalanceTransfer) {
        const desc = String(data.description ?? '').trim() || 'Transferência do saldo para o cofrinho';
        store.transferToPiggy({
          description: desc,
          amount,
          date: txDate,
          notes: data.notes,
        }, today);
        toast('Valor transferido do saldo da conta para o cofrinho!');
        return;
      }

      const payload = {
        type: isWithdraw ? 'withdraw' : 'deposit',
        description: String(data.description ?? '').trim() || (isWithdraw ? 'Retirada do cofrinho' : 'Guardado no cofrinho'),
        amount,
        date: txDate,
        notes: data.notes,
      };
      if (entry) {
        store.updatePiggyEntry(entry.id, payload);
        toast('Movimentação do cofrinho atualizada.');
      } else {
        store.addPiggyEntry(payload);
        toast(payload.type === 'deposit' ? 'Valor guardado no cofrinho!' : 'Retirada registrada no cofrinho.');
      }
    },
  });
}

export function openPiggyGoalForm(store) {
  const currentGoal = store.getState().piggy?.goal ?? 0;
  openModal({
    title: 'Meta do cofrinho',
    subtitle: 'Defina quanto você quer juntar no cofrinho (deixe em branco ou 0 para remover a meta).',
    submitLabel: 'Salvar meta',
    body: `
      ${field({ label: 'Meta de reserva', name: 'goal', type: 'money', value: centsToInput(currentGoal), attrs: 'autofocus' })}
    `,
    onSubmit(data) {
      const raw = String(data.goal ?? '').trim();
      const cents = raw ? toCents(raw) : 0;
      if (raw && (!Number.isFinite(cents) || cents < 0)) {
        throw new Error('Informe um valor válido.');
      }
      store.setPiggyGoal(cents || 0);
      toast(cents > 0 ? 'Meta do cofrinho atualizada!' : 'Meta removida.');
    },
  });
}

export async function deletePiggyEntry(store, entry) {
  const ok = await confirmDialog({
    title: 'Excluir movimentação do cofrinho?',
    message: entry.transactionId
      ? `"${entry.description}" será removido do cofrinho e o valor voltará para o saldo da conta.`
      : `"${entry.description}" será removido do histórico do cofrinho.`,
    confirmLabel: 'Excluir',
  });
  if (!ok) return;
  store.deletePiggyEntry(entry.id);
  toast(entry.transactionId ? 'Transferência desfeita e valor devolvido ao saldo da conta.' : 'Movimentação removida.');
}
