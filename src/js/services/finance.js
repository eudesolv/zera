/**
 * Regras de negócio e cálculos financeiros.
 * Todas as funções são PURAS (não acessam DOM nem storage), o que permite
 * testá-las facilmente com `node --test`.
 */
import { getCard } from '../config/cards.js';
import { getCategory } from '../config/categories.js';
import {
  addMonths, dueDateFor, monthDiff, parseISODate, sum, todayISO, toISODate,
} from '../utils.js';

export const DUE_SOON_DAYS = 5;

/* ------------------------------------------------------------------ */
/* Datas / status                                                      */
/* ------------------------------------------------------------------ */

export const daysBetween = (fromIso, toIso) =>
  Math.round((parseISODate(toIso) - parseISODate(fromIso)) / 86_400_000);

/** 'overdue' (vencido), 'due-soon' (vence em breve) ou 'pending' (em aberto). */
export function dueStatus(dueIso, today = todayISO(), soonDays = DUE_SOON_DAYS) {
  const diff = daysBetween(today, dueIso);
  if (diff < 0) return 'overdue';
  if (diff <= soonDays) return 'due-soon';
  return 'pending';
}

/* ------------------------------------------------------------------ */
/* Lançamentos                                                         */
/* ------------------------------------------------------------------ */

export const inMonth = (tx, month) => tx.date.slice(0, 7) === month;

/** Retorna true quando o lançamento é uma transferência interna do saldo da conta para o cofrinho. */
export const isPiggyTransfer = (tx) => Boolean(tx?.piggyEntryId);

/** Retorna true enquanto uma entrada agendada ("Lançamento futuro") ainda não chegou no dia selecionado. */
export const isPendingFutureIncome = (tx, today = todayISO()) =>
  tx.type === 'income' && Boolean(tx.scheduled) && tx.date > today;

/** Lista todas as entradas agendadas que ainda aguardam a data selecionada. */
export function pendingFutureIncomes(state, { month = null, today = todayISO() } = {}) {
  return [...(state.transactions ?? [])]
    .filter((t) => isPendingFutureIncome(t, today) && (!month || inMonth(t, month)))
    .sort((a, b) => a.date.localeCompare(b.date) || (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
}

export const pendingFutureIncomeTotal = (state, opts = {}) =>
  sum(pendingFutureIncomes(state, opts), (t) => t.amount);

export function sortTransactions(list) {
  return [...list].sort((a, b) =>
    b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

/** Filtra lançamentos por mês, tipo ('all'|'income'|'expense'|'future'), categoria e texto. */
export function filterTransactions(list, { month, type = 'all', category = 'all', query = '', today = todayISO() } = {}) {
  const q = query.trim().toLowerCase();
  return sortTransactions(list.filter((t) => {
    const pendingFuture = isPendingFutureIncome(t, today);
    if (type === 'future') {
      if (!pendingFuture) return false;
    } else if (pendingFuture) {
      return false;
    }
    return (!month || inMonth(t, month))
      && (type === 'all' || type === 'future' || t.type === type)
      && (category === 'all' || t.category === category)
      && (!q || t.description.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q));
  }));
}

/** Agrupa lançamentos (já ordenados) por data. */
export function groupByDate(list) {
  const groups = new Map();
  for (const t of list) {
    if (!groups.has(t.date)) groups.set(t.date, []);
    groups.get(t.date).push(t);
  }
  return [...groups].map(([date, items]) => ({
    date,
    items,
    total: sum(items, (t) => (t.type === 'income' ? t.amount : -t.amount)),
  }));
}

export function summarize(list) {
  const income = sum(list.filter((t) => t.type === 'income'), (t) => t.amount);
  const expense = sum(list.filter((t) => t.type === 'expense' && !isPiggyTransfer(t)), (t) => t.amount);
  return { income, expense, balance: income - expense, count: list.length };
}

export function monthSummary(state, month, today = todayISO()) {
  const realized = state.transactions.filter((t) => inMonth(t, month) && !isPendingFutureIncome(t, today));
  return {
    ...summarize(realized),
    futureIncome: pendingFutureIncomeTotal(state, { month, today }),
  };
}

/**
 * Saldo disponível realizado da conta (sem entradas futuras pendentes e sem cofrinho).
 * No mês atual ou futuro, todo pagamento/saída já confirmado já desconta do saldo da conta.
 */
export function balanceUntil(state, month, today = todayISO()) {
  const currentMonth = today.slice(0, 7);
  return sum(
    state.transactions.filter((t) => {
      if (isPendingFutureIncome(t, today)) return false;
      if (t.date.slice(0, 7) <= month) return true;
      return t.type === 'expense' && month >= currentMonth;
    }),
    (t) => (t.type === 'income' ? t.amount : -t.amount),
  );
}

/* ------------------------------------------------------------------ */
/* Cofrinho (dinheiro guardado — soma no patrimônio, fora de gastos)  */
/* ------------------------------------------------------------------ */

export function sortPiggyEntries(list = []) {
  return [...list].sort((a, b) =>
    b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

/** Saldo guardado no cofrinho até o fim do mês informado (ou geral se `month` omitido). */
export function piggyBalanceUntil(state, month = null) {
  const entries = state.piggy?.entries ?? [];
  return sum(
    entries.filter((e) => !month || e.date.slice(0, 7) <= month),
    (e) => (e.type === 'deposit' ? e.amount : -e.amount),
  );
}

/** Resumo completo do cofrinho (saldo total guardado, movimentação no mês e meta). */
export function piggySummary(state, month = null) {
  const entries = state.piggy?.entries ?? [];
  const totalDeposited = sum(entries.filter((e) => e.type === 'deposit'), (e) => e.amount);
  const totalWithdrawn = sum(entries.filter((e) => e.type === 'withdraw'), (e) => e.amount);
  const balance = totalDeposited - totalWithdrawn;
  const balanceAtMonth = month ? piggyBalanceUntil(state, month) : balance;

  const monthEntries = month ? entries.filter((e) => e.date.slice(0, 7) === month) : entries;
  const monthDeposits = sum(monthEntries.filter((e) => e.type === 'deposit'), (e) => e.amount);
  const monthWithdrawals = sum(monthEntries.filter((e) => e.type === 'withdraw'), (e) => e.amount);
  const goal = state.piggy?.goal ?? 0;

  return {
    balance,
    balanceAtMonth,
    totalDeposited,
    totalWithdrawn,
    monthDeposits,
    monthWithdrawals,
    monthNet: monthDeposits - monthWithdrawals,
    count: entries.length,
    monthCount: monthEntries.length,
    goal,
    goalProgress: goal > 0 ? Math.min(1, Math.max(0, balance / goal)) : 0,
  };
}

/**
 * Saldo da conta (sem o cofrinho, que fica à parte):
 * soma o saldo realizado dos lançamentos + entradas futuras já validadas, descontando todos os pagamentos.
 */
export function accountBalance(state, month = null, today = todayISO()) {
  const checking = month
    ? balanceUntil(state, month, today)
    : sum(
      state.transactions.filter((t) => !isPendingFutureIncome(t, today)),
      (t) => (t.type === 'income' ? t.amount : -t.amount),
    );
  const futureValidated = pendingFutureIncomeTotal(state, { today });
  return checking + futureValidated;
}

/**
 * Total geral de dinheiro em conta:
 * soma o saldo da conta (já com pagamentos descontados e futuros validados) + cofrinho (à parte).
 */
export function totalAccountMoney(state, month = null, today = todayISO()) {
  const piggy = month ? piggyBalanceUntil(state, month) : piggyBalanceUntil(state);
  return accountBalance(state, month, today) + piggy;
}

/** Totais de entradas/saídas dos últimos `count` meses terminando em `endMonth`. */
export function monthlySeries(state, endMonth, count = 6, today = todayISO()) {
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(endMonth, i - count + 1);
    return { month, ...monthSummary(state, month, today) };
  });
}

function isCardTx(t, instMap) {
  if (t.paymentMethod === 'card') return true;
  if (t.installmentId) {
    const inst = instMap.get(t.installmentId);
    if (inst?.card && inst.card !== 'sem-cartao') return true;
  }
  return false;
}

function formatCategoryTotals(totalsMap) {
  return [...totalsMap]
    .map(([id, total]) => ({ ...getCategory('expense', id), total }))
    .sort((a, b) => b.total - a.total);
}

/** Saídas em dinheiro / Pix / débito / contas no mês agrupadas por categoria. */
export function cashExpensesByCategory(state, month) {
  const instMap = new Map((state.installments ?? []).map((i) => [i.id, i]));
  const totals = new Map();
  for (const t of state.transactions) {
    if (t.type !== 'expense' || isPiggyTransfer(t) || !inMonth(t, month) || isCardTx(t, instMap)) continue;
    totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount);
  }
  return formatCategoryTotals(totals);
}

/** Gastos no cartão no mês (parcelas do mês em cartões + saídas avulsas no cartão) agrupados por categoria. */
export function cardExpensesByCategory(state, month) {
  const totals = new Map();

  for (const inst of state.installments ?? []) {
    if (!inst.card || inst.card === 'sem-cartao') continue;
    const n = monthDiff(inst.firstMonth, month) + 1;
    if (n < 1 || n > inst.totalInstallments) continue;
    totals.set(inst.category, (totals.get(inst.category) ?? 0) + inst.installmentAmount);
  }

  for (const t of state.transactions) {
    if (t.type !== 'expense' || isPiggyTransfer(t) || !inMonth(t, month) || t.installmentId) continue;
    if (t.paymentMethod !== 'card') continue;
    totals.set(t.category, (totals.get(t.category) ?? 0) + t.amount);
  }

  return formatCategoryTotals(totals);
}

/** Todas as saídas do mês (dinheiro + cartão, sem duplicar parcelas pagas) agrupadas por categoria. */
export function expensesByCategory(state, month) {
  const totals = new Map();
  for (const item of [...cashExpensesByCategory(state, month), ...cardExpensesByCategory(state, month)]) {
    totals.set(item.id, (totals.get(item.id) ?? 0) + item.total);
  }
  return formatCategoryTotals(totals);
}

/* ------------------------------------------------------------------ */
/* Contas mensais                                                      */
/* ------------------------------------------------------------------ */

/** Uma conta aparece no mês se está dentro da vigência e ativa (ou foi paga nele). */
export const billAppliesTo = (bill, month) => {
  if (Boolean(bill.payments[month])) return true;
  if (!bill.active || bill.startMonth > month) return false;
  if (bill.endMonth && month > bill.endMonth) return false;
  return true;
};

export function billsForMonth(state, month, today = todayISO()) {
  return state.bills
    .filter((b) => billAppliesTo(b, month))
    .map((bill) => {
      const payment = bill.payments[month] ?? null;
      const dueDate = dueDateFor(month, bill.dueDay);
      return {
        bill,
        month,
        payment,
        dueDate,
        amount: payment?.amount ?? bill.amount,
        status: payment ? 'paid' : dueStatus(dueDate, today),
      };
    })
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.bill.name.localeCompare(b.bill.name));
}

export function billsSummary(items) {
  const paidItems = items.filter((i) => i.payment);
  const total = sum(items, (i) => i.amount);
  const paid = sum(paidItems, (i) => i.amount);
  return {
    total,
    paid,
    pending: total - paid,
    count: items.length,
    paidCount: paidItems.length,
    overdueCount: items.filter((i) => i.status === 'overdue').length,
    progress: total ? paid / total : 0,
  };
}

/* ------------------------------------------------------------------ */
/* Parcelamentos                                                       */
/* ------------------------------------------------------------------ */

export const installmentDueDate = (inst, number) =>
  dueDateFor(addMonths(inst.firstMonth, number - 1), inst.dueDay);

/** Verifica se uma parcela específica (1..totalInstallments) já foi paga. */
export function isInstallmentParcelPaid(inst, number) {
  if (number < 1 || number > inst.totalInstallments) return false;
  if (Array.isArray(inst.paidNumbers)) return inst.paidNumbers.includes(number);
  return number <= inst.paidInstallments;
}

/** Informações derivadas de um parcelamento (quanto falta, próxima parcela, status...). */
export function installmentInfo(inst, today = todayISO()) {
  const total = inst.totalInstallments;
  const paidSet = new Set(
    Array.isArray(inst.paidNumbers)
      ? inst.paidNumbers.filter((n) => n >= 1 && n <= total)
      : Array.from({ length: Math.min(total, Math.max(0, inst.paidInstallments)) }, (_, i) => i + 1),
  );
  const paid = paidSet.size;
  const remainingCount = Math.max(0, total - paid);
  const finished = remainingCount === 0;

  let nextNumber = null;
  let overdueCount = 0;
  for (let n = 1; n <= total; n += 1) {
    if (paidSet.has(n)) continue;
    if (nextNumber === null) nextNumber = n;
    if (installmentDueDate(inst, n) < today) overdueCount += 1;
  }
  const nextDueDate = finished ? null : installmentDueDate(inst, nextNumber);

  return {
    total,
    paid,
    remainingCount,
    finished,
    nextNumber,
    nextDueDate,
    nextMonth: finished ? null : addMonths(inst.firstMonth, nextNumber - 1),
    endMonth: addMonths(inst.firstMonth, total - 1),
    totalAmount: total * inst.installmentAmount,
    paidAmount: paid * inst.installmentAmount,
    remainingAmount: remainingCount * inst.installmentAmount,
    progress: total ? paid / total : 0,
    overdueCount,
    status: finished ? 'finished' : dueStatus(nextDueDate, today),
  };
}

/** Parcelas que pertencem ao mês informado (1 por parcelamento ativo naquele mês). */
export function installmentsForMonth(state, month, today = todayISO()) {
  return state.installments
    .map((inst) => {
      const number = monthDiff(inst.firstMonth, month) + 1;
      if (number < 1 || number > inst.totalInstallments) return null;
      const dueDate = installmentDueDate(inst, number);
      const paid = isInstallmentParcelPaid(inst, number);
      return {
        inst,
        info: installmentInfo(inst, today),
        number,
        dueDate,
        amount: inst.installmentAmount,
        paid,
        status: paid ? 'paid' : dueStatus(dueDate, today),
      };
    })
    .filter(Boolean)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.inst.description.localeCompare(b.inst.description));
}

export function installmentsSummary(state, month, today = todayISO()) {
  const infos = state.installments.map((inst) => ({ inst, info: installmentInfo(inst, today) }));
  const active = infos.filter((x) => !x.info.finished);
  const ofMonth = installmentsForMonth(state, month, today);
  const pendingOfMonth = ofMonth.filter((x) => !x.paid);
  const paidOfMonth = ofMonth.filter((x) => x.paid);
  return {
    activeCount: active.length,
    finishedCount: infos.length - active.length,
    totalRemaining: sum(active, (x) => x.info.remainingAmount),
    remainingParcels: sum(active, (x) => x.info.remainingCount),
    overdueCount: sum(active, (x) => x.info.overdueCount),
    monthCount: ofMonth.length,
    monthPendingCount: pendingOfMonth.length,
    monthPaidCount: paidOfMonth.length,
    monthTotal: sum(ofMonth, (x) => x.amount),
    monthPaid: sum(paidOfMonth, (x) => x.amount),
    monthPending: sum(pendingOfMonth, (x) => x.amount),
    monthIsPaid: ofMonth.length > 0 && pendingOfMonth.length === 0,
    lastEndMonth: active.reduce((max, x) => (x.info.endMonth > max ? x.info.endMonth : max), ''),
  };
}

/** Projeção do valor de parcelas em aberto para os próximos `count` meses. */
export function installmentProjection(state, fromMonth, count = 12) {
  return Array.from({ length: count }, (_, i) => {
    const month = addMonths(fromMonth, i);
    const total = sum(state.installments, (inst) => {
      const n = monthDiff(inst.firstMonth, month) + 1;
      return n >= 1 && n <= inst.totalInstallments && !isInstallmentParcelPaid(inst, n) ? inst.installmentAmount : 0;
    });
    return { month, total };
  });
}

/**
 * Agrupa todos os parcelamentos por cartão utilizado, calculando todo o valor
 * colocado em cada cartão, quanto falta, o valor da fatura no `month` e se o
 * cartão já está pago ("Cartão pago").
 */
export function cardsSummaryForInstallments(state, month, today = todayISO()) {
  const groups = new Map();

  for (const inst of state.installments) {
    const rawKey = inst.card || 'sem-cartao';
    if (!groups.has(rawKey)) {
      groups.set(rawKey, { cardKey: rawKey, card: getCard(rawKey), items: [] });
    }
    groups.get(rawKey).items.push({ inst, info: installmentInfo(inst, today) });
  }

  return [...groups.values()]
    .map(({ cardKey, card, items }) => {
      const totalPlaced = sum(items, (x) => x.info.totalAmount);
      const totalPaid = sum(items, (x) => x.info.paidAmount);
      const totalRemaining = sum(items, (x) => x.info.remainingAmount);
      const activeCount = items.filter((x) => !x.info.finished).length;

      let monthTotal = 0;
      let monthPaid = 0;
      let monthPending = 0;
      let monthCount = 0;
      let monthPendingCount = 0;
      let canUndoMonth = false;

      for (const { inst } of items) {
        const n = monthDiff(inst.firstMonth, month) + 1;
        if (n < 1 || n > inst.totalInstallments) continue;
        monthCount += 1;
        monthTotal += inst.installmentAmount;
        if (isInstallmentParcelPaid(inst, n)) {
          monthPaid += inst.installmentAmount;
          canUndoMonth = true;
        } else {
          monthPending += inst.installmentAmount;
          monthPendingCount += 1;
        }
      }

      const isPaid = monthCount > 0 ? monthPending === 0 : totalRemaining === 0;

      return {
        cardKey,
        card,
        count: items.length,
        activeCount,
        totalPlaced,
        totalPaid,
        totalRemaining,
        monthCount,
        monthPendingCount,
        monthTotal,
        monthPaid,
        monthPending,
        isPaid,
        canUndoMonth,
      };
    })
    .sort((a, b) => (a.isPaid - b.isPaid) || (b.totalPlaced - a.totalPlaced));
}

/* ------------------------------------------------------------------ */
/* Próximos vencimentos (contas + parcelas)                            */
/* ------------------------------------------------------------------ */

export function upcomingDues(state, today = todayISO(), horizonDays = 10) {
  const limit = toISODate(new Date(parseISODate(today).getTime() + horizonDays * 86_400_000));
  const current = today.slice(0, 7);
  const items = [];

  for (const month of [addMonths(current, -1), current, addMonths(current, 1)]) {
    for (const b of billsForMonth(state, month, today)) {
      if (b.payment || b.dueDate > limit) continue;
      items.push({
        kind: 'bill', id: b.bill.id, month, title: b.bill.name, amount: b.amount,
        dueDate: b.dueDate, status: b.status, category: b.bill.category,
      });
    }
  }

  for (const inst of state.installments) {
    for (let n = 1; n <= inst.totalInstallments; n += 1) {
      if (isInstallmentParcelPaid(inst, n)) continue;
      const dueDate = installmentDueDate(inst, n);
      if (dueDate > limit) break;
      items.push({
        kind: 'installment', id: inst.id, number: n, total: inst.totalInstallments,
        title: inst.description, amount: inst.installmentAmount, dueDate,
        status: dueStatus(dueDate, today), category: inst.category,
      });
    }
  }

  return items.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}

/* ------------------------------------------------------------------ */
/* Linha do tempo: até onde acabam as contas / parcelamentos          */
/* ------------------------------------------------------------------ */

/**
 * Calcula o horizonte completo até a última conta/parcelamento com fim definido,
 * retornando mês a mês quanto há de compromissos e a lista de marcos de término.
 */
export function obligationsTimeline(state, fromMonth) {
  const activeInst = state.installments
    .map((inst) => ({ inst, info: installmentInfo(inst, `${fromMonth}-01`) }))
    .filter((x) => !x.info.finished && x.info.endMonth >= fromMonth);

  const boundedBills = state.bills.filter((b) => b.active && b.endMonth && b.endMonth >= fromMonth);
  const ongoingBills = state.bills.filter((b) => b.active && !b.endMonth);

  const endMonths = [
    ...activeInst.map((x) => x.info.endMonth),
    ...boundedBills.map((b) => b.endMonth),
  ];

  // Se houver itens com término futuro, projeta até 1 mês depois do último término (mín. 6, máx. 60 meses)
  let lastEndMonth = endMonths.reduce((max, m) => (m > max ? m : max), '');
  const span = lastEndMonth ? Math.min(60, Math.max(6, monthDiff(fromMonth, lastEndMonth) + 2)) : 12;

  const months = Array.from({ length: span }, (_, i) => {
    const month = addMonths(fromMonth, i);

    const installmentsTotal = sum(state.installments, (inst) => {
      const n = monthDiff(inst.firstMonth, month) + 1;
      return n >= 1 && n <= inst.totalInstallments && !isInstallmentParcelPaid(inst, n) ? inst.installmentAmount : 0;
    });

    const boundedBillsTotal = sum(boundedBills, (b) =>
      (b.startMonth <= month && month <= b.endMonth && !b.payments[month] ? b.amount : 0));

    const ongoingBillsTotal = sum(ongoingBills, (b) =>
      (b.startMonth <= month && !b.payments[month] ? b.amount : 0));

    return {
      month,
      installmentsTotal,
      boundedBillsTotal,
      finiteTotal: installmentsTotal + boundedBillsTotal,
      ongoingBillsTotal,
      grandTotal: installmentsTotal + boundedBillsTotal + ongoingBillsTotal,
    };
  });

  // Marcos: cada item que se encerra e em qual mês
  const milestones = [
    ...activeInst.map(({ inst, info }) => ({
      kind: 'installment',
      id: inst.id,
      title: inst.description,
      category: inst.category,
      monthlyAmount: inst.installmentAmount,
      remainingAmount: info.remainingAmount,
      remainingMonths: info.remainingCount,
      startMonth: inst.firstMonth,
      endMonth: info.endMonth,
    })),
    ...boundedBills.map((b) => {
      const remainingMonths = Math.max(0, monthDiff(fromMonth, b.endMonth) + 1);
      return {
        kind: 'bill',
        id: b.id,
        title: b.name,
        category: b.category,
        monthlyAmount: b.amount,
        remainingAmount: remainingMonths * b.amount,
        remainingMonths,
        startMonth: b.startMonth,
        endMonth: b.endMonth,
      };
    }),
  ].sort((a, b) => a.endMonth.localeCompare(b.endMonth) || b.monthlyAmount - a.monthlyAmount);

  return {
    fromMonth,
    lastEndMonth: lastEndMonth || null,
    freeMonth: lastEndMonth ? addMonths(lastEndMonth, 1) : null,
    monthsUntilFree: lastEndMonth ? Math.max(0, monthDiff(fromMonth, lastEndMonth) + 1) : 0,
    totalFiniteRemaining: sum(milestones, (m) => m.remainingAmount),
    ongoingMonthlyTotal: sum(ongoingBills, (b) => b.amount),
    ongoingCount: ongoingBills.length,
    months,
    milestones,
  };
}
