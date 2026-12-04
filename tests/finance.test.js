import test from 'node:test';
import assert from 'node:assert/strict';

import { toCents, formatMoney, maskMoneyInput, centsToInput, addMonths, monthDiff, dueDateFor } from '../src/js/utils.js';
import { createStore, storageKeyForUser } from '../src/js/store.js';
import { createAuth, DEFAULT_ADMIN_USER } from '../src/js/services/auth.js';
import { adminView } from '../src/js/views/auth.js';
import {
  monthSummary,
  filterTransactions,
  pendingFutureIncomes,
  cashExpensesByCategory,
  cardExpensesByCategory,
  billsForMonth,
  billsSummary,
  installmentInfo,
  installmentsSummary,
  installmentProjection,
  cardsSummaryForInstallments,
  obligationsTimeline,
  piggySummary,
  totalAccountMoney,
} from '../src/js/services/finance.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
  };
}

test('conversão de moeda para centavos e máscara automática de milhares', () => {
  assert.equal(toCents('1.234,56'), 123456);
  assert.equal(toCents('19,90'), 1990);
  assert.equal(toCents('100.50'), 10050);
  assert.equal(toCents('1.500'), 150000);
  assert.equal(toCents('10.000.000'), 1000000000);
  assert.match(formatMoney(123456), /1\.234,56/);

  // máscara automática de pontos "." (dezenas, centenas, milhares, milhões)
  assert.equal(maskMoneyInput('10'), '10');
  assert.equal(maskMoneyInput('1000'), '1.000');
  assert.equal(maskMoneyInput('10000000'), '10.000.000');
  assert.equal(maskMoneyInput('1500,50'), '1.500,50');
  assert.equal(centsToInput(150000), '1.500');
  assert.equal(centsToInput(150050), '1.500,50');
});

test('operações de meses e vencimentos em meses curtos', () => {
  assert.equal(addMonths('2026-11', 3), '2027-02');
  assert.equal(monthDiff('2026-01', '2026-11'), 10);
  assert.equal(dueDateFor('2026-02', 31), '2026-02-28');
});

test('fluxo completo: entradas, saídas, contas mensais e parcelamentos', () => {
  const store = createStore(memoryStorage());

  store.addTransaction({ type: 'income', description: 'Salário', amount: 500000, category: 'salario', date: '2026-11-05' });
  store.addTransaction({ type: 'expense', description: 'Mercado', amount: 80000, category: 'alimentacao', date: '2026-11-10' });

  const bill = store.addBill({ name: 'Internet', amount: 12000, dueDay: 15, category: 'contas', startMonth: '2026-11' });
  store.payBill(bill.id, '2026-11', { amount: 12000, date: '2026-11-14', register: true });

  const inst = store.addInstallment({
    description: 'Notebook',
    category: 'compras',
    installmentAmount: 30000,
    totalInstallments: 10,
    paidInstallments: 3,
    firstMonth: '2026-08',
    dueDay: 20,
  });

  // paga a 4ª parcela
  store.payInstallment(inst.id, { date: '2026-11-20', register: true });

  const state = store.getState();
  const summary = monthSummary(state, '2026-11');
  assert.equal(summary.income, 500000);
  assert.equal(summary.expense, 80000 + 12000 + 30000);
  assert.equal(summary.balance, 500000 - 122000);

  const bills = billsSummary(billsForMonth(state, '2026-11', '2026-11-29'));
  assert.equal(bills.paidCount, 1);
  assert.equal(bills.pending, 0);

  const info = installmentInfo(state.installments[0], '2026-11-29');
  assert.equal(info.paid, 4);
  assert.equal(info.remainingCount, 6);
  assert.equal(info.remainingAmount, 180000);
  assert.equal(info.endMonth, '2027-05');

  const instSum = installmentsSummary(state, '2026-11', '2026-11-29');
  assert.equal(instSum.totalRemaining, 180000);

  const proj = installmentProjection(state, '2026-12', 6);
  assert.equal(proj.length, 6);
  assert.ok(proj.every((p) => p.total === 30000));

  // desfazer pagamento da conta remove o lançamento vinculado
  store.unpayBill(bill.id, '2026-11');
  assert.equal(monthSummary(store.getState(), '2026-11').expense, 80000 + 30000);
});

test('horizonte até onde acabam as contas (parcelas + contas com fim)', () => {
  const store = createStore(memoryStorage());
  store.addInstallment({
    description: 'TV',
    category: 'compras',
    installmentAmount: 20000,
    totalInstallments: 4,
    paidInstallments: 1,
    firstMonth: '2026-10',
    dueDay: 10,
  }); // termina em 2027-01
  store.addBill({
    name: 'Plano Academia',
    amount: 10000,
    dueDay: 5,
    category: 'saude',
    startMonth: '2026-11',
    endMonth: '2027-03',
  });
  store.addBill({
    name: 'Aluguel',
    amount: 150000,
    dueDay: 10,
    category: 'moradia',
    startMonth: '2026-01',
  });

  const tl = obligationsTimeline(store.getState(), '2026-11');
  assert.equal(tl.lastEndMonth, '2027-03');
  assert.equal(tl.freeMonth, '2027-04');
  assert.equal(tl.milestones.length, 2);
  assert.equal(tl.ongoingCount, 1);
  assert.equal(tl.ongoingMonthlyTotal, 150000);

  // No mês livre (2027-04), o total finito deve ser 0
  const freeEntry = tl.months.find((m) => m.month === '2027-04');
  assert.equal(freeEntry.finiteTotal, 0);
});

test('cofrinho soma no total em conta sem entrar no total de gastos', () => {
  const store = createStore(memoryStorage());
  store.addTransaction({ type: 'income', description: 'Salário', amount: 500000, category: 'salario', date: '2026-11-05' });
  store.addTransaction({ type: 'expense', description: 'Mercado', amount: 100000, category: 'alimentacao', date: '2026-11-10' });

  store.addPiggyEntry({ type: 'deposit', description: 'Reserva', amount: 150000, date: '2026-11-12' });
  store.addPiggyEntry({ type: 'withdraw', description: 'Emergência', amount: 30000, date: '2026-11-20' });
  store.setPiggyGoal(240000);

  const state = store.getState();
  const month = monthSummary(state, '2026-11');
  const piggy = piggySummary(state, '2026-11');

  // Gastos do mês continuam apenas R$ 1.000,00 (cofrinho não conta como gasto!)
  assert.equal(month.expense, 100000);
  // Cofrinho tem R$ 1.500 - R$ 300 = R$ 1.200,00 (50% da meta de R$ 2.400,00)
  assert.equal(piggy.balance, 120000);
  assert.equal(piggy.goalProgress, 0.5);
  // Total em conta = saldo livre (R$ 4.000,00) + cofrinho (R$ 1.200,00) = R$ 5.200,00
  assert.equal(totalAccountMoney(state, '2026-11'), 400000 + 120000);
});

test('parcelamentos agrupados por cartão e marcação de cartão pago', () => {
  const store = createStore(memoryStorage());
  store.addInstallment({
    description: 'Geladeira',
    category: 'moradia',
    card: 'nubank',
    installmentAmount: 30000,
    totalInstallments: 10,
    paidInstallments: 1,
    firstMonth: '2026-10',
    dueDay: 10,
  }); // total colocado = 300.000, parcela 2 em 2026-11
  store.addInstallment({
    description: 'Fone',
    category: 'compras',
    card: 'nubank',
    installmentAmount: 10000,
    totalInstallments: 5,
    paidInstallments: 0,
    firstMonth: '2026-11',
    dueDay: 10,
  }); // total colocado = 50.000, parcela 1 em 2026-11

  let cards = cardsSummaryForInstallments(store.getState(), '2026-11', '2026-11-05');
  assert.equal(cards.length, 1);
  assert.equal(cards[0].totalPlaced, 350000); // R$ 3.500,00 colocado no cartão
  assert.equal(cards[0].monthTotal, 40000);   // R$ 400,00 no mês
  assert.equal(cards[0].isPaid, false);

  // Marca o cartão como pago em 2026-11
  store.payCardMonth('nubank', '2026-11', { date: '2026-11-10', register: true });
  cards = cardsSummaryForInstallments(store.getState(), '2026-11', '2026-11-10');
  assert.equal(cards[0].isPaid, true);
  assert.equal(cards[0].monthPending, 0);
  assert.equal(monthSummary(store.getState(), '2026-11').expense, 40000);

  // Desfaz o pagamento do cartão no mês
  store.unpayCardMonth('nubank', '2026-11');
  cards = cardsSummaryForInstallments(store.getState(), '2026-11', '2026-11-10');
  assert.equal(cards[0].isPaid, false);
  assert.equal(monthSummary(store.getState(), '2026-11').expense, 0);
});

test('gastos por categoria separados entre dinheiro e cartão sem duplicar parcelas pagas', () => {
  const store = createStore(memoryStorage());
  // Gasto em dinheiro/Pix
  store.addTransaction({ type: 'expense', description: 'Mercado', amount: 50000, category: 'alimentacao', paymentMethod: 'cash', date: '2026-11-05' });
  // Gasto avulso no cartão
  store.addTransaction({ type: 'expense', description: 'Restaurante', amount: 12000, category: 'alimentacao', paymentMethod: 'card', date: '2026-11-08' });
  // Parcelamento no cartão Nubank (parcela de R$ 300,00 em 2026-11)
  store.addInstallment({
    description: 'Notebook',
    category: 'compras',
    card: 'nubank',
    installmentAmount: 30000,
    totalInstallments: 10,
    paidInstallments: 0,
    firstMonth: '2026-11',
    dueDay: 15,
  });

  // Antes de pagar a fatura, o gráfico do cartão já mostra os R$ 300 (compras) + R$ 120 (alimentação)
  let cashCats = cashExpensesByCategory(store.getState(), '2026-11');
  let cardCats = cardExpensesByCategory(store.getState(), '2026-11');
  assert.equal(cashCats.length, 1);
  assert.equal(cashCats[0].total, 50000);
  assert.equal(cardCats.length, 2);
  assert.equal(cardCats.find((c) => c.id === 'compras').total, 30000);
  assert.equal(cardCats.find((c) => c.id === 'alimentacao').total, 12000);

  // Após marcar o cartão como pago, NÃO duplica nem vaza para o gráfico de dinheiro
  store.payCardMonth('nubank', '2026-11', { date: '2026-11-15', register: true });
  cashCats = cashExpensesByCategory(store.getState(), '2026-11');
  cardCats = cardExpensesByCategory(store.getState(), '2026-11');
  assert.equal(cashCats.length, 1);
  assert.equal(cashCats[0].total, 50000);
  assert.equal(cardCats.find((c) => c.id === 'compras').total, 30000);
});

test('lançamentos futuros já validam no total em conta mas só constam na entrada no dia selecionado', () => {
  const store = createStore(memoryStorage());
  // Entrada já realizada no dia 01/12
  store.addTransaction({ type: 'income', description: 'Salário base', amount: 200000, category: 'salario', date: '2026-12-01' });
  // Lançamento futuro agendado para 20/12
  store.addTransaction({ type: 'income', description: 'Bônus agendado', amount: 150000, category: 'freelance', date: '2026-12-20', scheduled: true });

  const state = store.getState();

  // No dia 01/12 (antes da data agendada):
  // 1) Total em conta JÁ valida os R$ 2.000 + R$ 1.500 = R$ 3.500,00
  assert.equal(totalAccountMoney(state, '2026-12', '2026-12-01'), 350000);
  // 2) Entradas realizadas do mês mostram apenas R$ 2.000,00 (e futureIncome = R$ 1.500,00)
  const before = monthSummary(state, '2026-12', '2026-12-01');
  assert.equal(before.income, 200000);
  assert.equal(before.futureIncome, 150000);
  assert.equal(filterTransactions(state.transactions, { month: '2026-12', today: '2026-12-01' }).length, 1);
  assert.equal(pendingFutureIncomes(state, { today: '2026-12-01' }).length, 1);

  // Quando chega o dia selecionado pelo usuário (20/12):
  // 1) A entrada passa a constar automaticamente nas entradas e na lista do dia
  const onDay = monthSummary(state, '2026-12', '2026-12-20');
  assert.equal(onDay.income, 350000);
  assert.equal(onDay.futureIncome, 0);
  assert.equal(filterTransactions(state.transactions, { month: '2026-12', today: '2026-12-20' }).length, 2);
  // 2) E o Total em conta permanece R$ 3.500,00 sem duplicar!
  assert.equal(totalAccountMoney(state, '2026-12', '2026-12-20'), 350000);
});

test('autenticação multi-contas e painel admin restrito apenas a listar e apagar contas', async () => {
  const storage = memoryStorage();
  const testAdminPass = 'senha-exclusiva-de-teste';
  const auth = createAuth(storage, { localAdminPassword: testAdminPass });
  await auth.init();

  // Criação da conta Ana já deixa a sessão salva
  const ana = await auth.register({ name: 'Ana', username: 'ana', password: '1234' });
  assert.equal(auth.getContext().authenticated, true);
  assert.equal(auth.getContext().user.username, 'ana');

  // Reabrir o app (nova instância lendo o mesmo storage) mantém Ana logada automaticamente
  const reloadedAuth = createAuth(storage, { localAdminPassword: testAdminPass });
  await reloadedAuth.init();
  assert.equal(reloadedAuth.getContext().authenticated, true);
  assert.equal(reloadedAuth.getContext().user.id, ana.id);

  // Dados isolados entre Ana e Bruno
  const store = createStore(storage, storageKeyForUser(ana.id));
  store.addTransaction({ type: 'income', description: 'Salário Ana', amount: 400000, category: 'salario', date: '2026-11-05' });

  await reloadedAuth.logout();
  const bruno = await reloadedAuth.register({ name: 'Bruno', username: 'bruno', password: '5678' });
  store.switchKey(storageKeyForUser(bruno.id));
  assert.equal(store.getState().transactions.length, 0);

  // Senha errada bloqueia acesso à conta da Ana
  await reloadedAuth.logout();
  await assert.rejects(() => reloadedAuth.login({ username: 'ana', password: 'errada' }));

  // Admin consegue entrar e ver quem tem conta criada, mas NÃO pode entrar nas contas nem ver saldos
  await reloadedAuth.login({ username: DEFAULT_ADMIN_USER, password: testAdminPass });
  assert.equal(reloadedAuth.getContext().isAdmin, true);
  assert.equal(reloadedAuth.getContext().impersonating, false);
  assert.equal(reloadedAuth.switchViewingUser, undefined);
  assert.equal(reloadedAuth.listUsers().length, 3); // admin + ana + bruno

  // Admin também não pode alterar a senha de outra conta
  await assert.rejects(() =>
    reloadedAuth.changePassword({ targetUserId: ana.id, newPassword: '9999' }),
  );

  // Renderização do Painel Admin mostra quem criou conta e o botão de apagar, sem saldo e sem entrar na conta
  const html = adminView.render({ auth: reloadedAuth, rerender: () => {} });
  assert.match(html, /@ana/);
  assert.match(html, /@bruno/);
  assert.match(html, /data-action="delete-user"/);
  assert.doesNotMatch(html, /Saldo acumulado/);
  assert.doesNotMatch(html, /R\$/);
  assert.doesNotMatch(html, /inspect-user/);
  assert.doesNotMatch(html, /Acessar conta/);
  assert.doesNotMatch(html, /reset-pass/);
  assert.doesNotMatch(html, /create-user/);

  // Admin consegue apagar uma conta criada (e seus dados locais), mas não a conta admin
  await reloadedAuth.deleteUser(ana.id);
  assert.equal(reloadedAuth.listUsers().some((u) => u.id === ana.id), false);
  assert.equal(storage.getItem(storageKeyForUser(ana.id)), null);
  await assert.rejects(() => reloadedAuth.deleteUser(reloadedAuth.getContext().user.id));
});
