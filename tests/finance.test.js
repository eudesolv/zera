import test from 'node:test';
import assert from 'node:assert/strict';

import { toCents, formatMoney, maskMoneyInput, centsToInput, addMonths, monthDiff, dueDateFor } from '../src/js/utils.js';
import { createStore, storageKeyForUser } from '../src/js/store.js';
import {
  DEFAULT_ACCENT,
  DEFAULT_ICON,
  androidAliasName,
  nearestPresetAccent,
  resolveAccent,
} from '../src/js/config/appearance.js';
import { createAuth, DEFAULT_ADMIN_USER } from '../src/js/services/auth.js';
import { adminView, renderAuthScreen } from '../src/js/views/auth.js';
import { dashboardView } from '../src/js/views/dashboard.js';
import { installmentsView } from '../src/js/views/installments.js';
import { piggyView } from '../src/js/views/piggy.js';
import { settingsView } from '../src/js/views/settings.js';
import {
  accountBalance,
  balanceUntil,
  monthSummary,
  filterTransactions,
  pendingFutureIncomes,
  cashExpensesByCategory,
  cardExpensesByCategory,
  billsForMonth,
  billsSummary,
  installmentInfo,
  installmentsForMonth,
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

  // Senhas curtas (< 8 caracteres) são rejeitadas
  await assert.rejects(() => auth.register({ name: 'Ana', username: 'ana', password: '1234' }));

  // Criação da conta Ana já deixa a sessão salva e gera chave de recuperação
  const ana = await auth.register({ name: 'Ana', username: 'ana', password: '12345678' });
  assert.equal(auth.getContext().authenticated, true);
  assert.equal(auth.getContext().user.username, 'ana');
  assert.equal(Boolean(ana.recoveryKey), true);
  assert.equal(auth.getContext().user.hasRecoveryKey, true);

  // Reabrir o app (nova instância lendo o mesmo storage) mantém Ana logada automaticamente
  const reloadedAuth = createAuth(storage, { localAdminPassword: testAdminPass });
  await reloadedAuth.init();
  assert.equal(reloadedAuth.getContext().authenticated, true);
  assert.equal(reloadedAuth.getContext().user.id, ana.id);

  // Dados isolados entre Ana e Bruno
  const store = createStore(storage, storageKeyForUser(ana.id));
  store.addTransaction({ type: 'income', description: 'Salário Ana', amount: 400000, category: 'salario', date: '2026-11-05' });

  await reloadedAuth.logout();
  const bruno = await reloadedAuth.register({ name: 'Bruno', username: 'bruno', password: '56781234' });
  store.switchKey(storageKeyForUser(bruno.id));
  assert.equal(store.getState().transactions.length, 0);

  // Senha errada bloqueia acesso à conta da Ana e bloqueia após 5 tentativas
  await reloadedAuth.logout();
  for (let i = 0; i < 5; i += 1) {
    await assert.rejects(() => reloadedAuth.login({ username: 'ana', password: 'errada' }));
  }
  await assert.rejects(() => reloadedAuth.login({ username: 'ana', password: '12345678' }), /Aguarde/);

  // Redefinição de senha com chave de recuperação funciona mesmo após bloqueio e rotaciona a chave
  await assert.rejects(() => reloadedAuth.resetPassword({ username: 'ana', recoveryKey: 'ZERA-0000', newPassword: 'nova1234' }));
  const resetUser = await reloadedAuth.resetPassword({ username: 'ana', recoveryKey: ana.recoveryKey, newPassword: 'nova1234' });
  assert.equal(resetUser.id, ana.id);
  assert.notEqual(resetUser.recoveryKey, ana.recoveryKey);

  // Chave antiga não funciona mais (rotação de uso único)
  await reloadedAuth.logout();
  await assert.rejects(() => reloadedAuth.resetPassword({ username: 'ana', recoveryKey: ana.recoveryKey, newPassword: 'outra1234' }));

  // Login funciona com a nova senha e regenerar chave exige senha atual
  await reloadedAuth.login({ username: 'ana', password: 'nova1234' });
  await assert.rejects(() => reloadedAuth.regenerateRecoveryKey({ currentPassword: 'errada' }));
  const rotatedKey = await reloadedAuth.regenerateRecoveryKey({ currentPassword: 'nova1234' });
  assert.ok(rotatedKey.startsWith('ZERA-'));
  await reloadedAuth.logout();

  // Admin consegue entrar e ver quem tem conta criada, mas NÃO pode entrar nas contas nem ver saldos
  await reloadedAuth.login({ username: DEFAULT_ADMIN_USER, password: testAdminPass });
  assert.equal(reloadedAuth.getContext().isAdmin, true);
  assert.equal(reloadedAuth.getContext().impersonating, false);
  assert.equal(reloadedAuth.switchViewingUser, undefined);
  assert.equal(reloadedAuth.listUsers().length, 3); // admin + ana + bruno

  // Admin também não pode alterar a senha de outra conta nem ter senha redefinida via tela pública
  await assert.rejects(() =>
    reloadedAuth.changePassword({ targetUserId: ana.id, newPassword: '99991234' }),
  );
  await assert.rejects(() =>
    reloadedAuth.resetPassword({ username: DEFAULT_ADMIN_USER, recoveryKey: rotatedKey, newPassword: '99991234' }),
  );

  // Tela de login expõe opção de redefinir senha
  const loginHtml = renderAuthScreen();
  assert.match(loginHtml, /data-auth-mode="reset"/);
  assert.match(loginHtml, /Esqueci minha senha/);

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

test('pagamento mensal nos parcelamentos: paga o mensal, não deixa nenhum parcelamento à mostra quando quitado e exibe só se tiver no mês seguinte', () => {
  const store = createStore(memoryStorage());

  // 1) Geladeira: 3x de R$ 400 começando em 2026-12 (dez/26, jan/27, fev/27)
  const geladeira = store.addInstallment({
    description: 'Geladeira Inox',
    category: 'moradia',
    card: 'nubank',
    installmentAmount: 40000,
    totalInstallments: 3,
    paidInstallments: 0,
    firstMonth: '2026-12',
    dueDay: 10,
  });

  // 2) Microfone: parcela única em 2026-12 de R$ 150 — fica totalmente quitado ao pagar dez/26
  const microfone = store.addInstallment({
    description: 'Microfone USB',
    category: 'compras',
    card: 'inter',
    installmentAmount: 15000,
    totalInstallments: 1,
    paidInstallments: 0,
    firstMonth: '2026-12',
    dueDay: 15,
  });

  // 3) Item já quitado anteriormente — NUNCA pode ficar à mostra em nenhum mês
  store.addInstallment({
    description: 'Cadeira Escritório',
    category: 'moradia',
    card: 'itau',
    installmentAmount: 20000,
    totalInstallments: 2,
    paidInstallments: 2,
    firstMonth: '2026-10',
    dueDay: 10,
  });

  // 4) Sofá Futuro: começa somente em 2027-01 (2x de R$ 300) — NÃO pode aparecer em 2026-12
  const sofa = store.addInstallment({
    description: 'Sofá Retrátil',
    category: 'moradia',
    card: 'nubank',
    installmentAmount: 30000,
    totalInstallments: 2,
    paidInstallments: 0,
    firstMonth: '2027-01',
    dueDay: 12,
  });

  const renderForMonth = (month, today = '2026-12-05') =>
    installmentsView.render({
      store,
      state: store.getState(),
      month,
      today,
      setMonth: () => {},
      rerender: () => {},
    });

  // Em 2026-11 (sem cobrança em aberto): nenhum parcelamento aparece
  const novHtml = renderForMonth('2026-11', '2026-11-10');
  assert.equal(installmentsForMonth(store.getState(), '2026-11').filter((x) => !x.paid).length, 0);
  assert.doesNotMatch(novHtml, /inst-card/);
  assert.doesNotMatch(novHtml, /Geladeira Inox/);
  assert.doesNotMatch(novHtml, /Microfone USB/);
  assert.doesNotMatch(novHtml, /Cadeira Escritório/);
  assert.doesNotMatch(novHtml, /Sofá Retrátil/);

  // Em 2026-12: aparecem apenas Geladeira (R$ 400) + Microfone (R$ 150) = R$ 550,00
  // Cadeira (já quitada) e Sofá (só no mês seguinte) NÃO ficam à mostra e não há abas de "Quitados"/"Pagos"
  let decSummary = installmentsSummary(store.getState(), '2026-12', '2026-12-05');
  assert.equal(decSummary.monthTotal, 55000);
  assert.equal(decSummary.monthPending, 55000);
  assert.equal(decSummary.monthPendingCount, 2);

  let decHtml = renderForMonth('2026-12');
  assert.match(decHtml, /Pagar mensal/);
  assert.match(decHtml, /550,00/);
  assert.match(decHtml, /Geladeira Inox/);
  assert.match(decHtml, /Microfone USB/);
  assert.doesNotMatch(decHtml, /Cadeira Escritório/);
  assert.doesNotMatch(decHtml, /Sofá Retrátil/);
  assert.doesNotMatch(decHtml, /role="tablist"/);

  // Pagando individualmente o Microfone em 2026-12: ele fica quitado e some imediatamente
  store.payInstallment(microfone.id, { date: '2026-12-05', register: true, month: '2026-12' });
  decSummary = installmentsSummary(store.getState(), '2026-12', '2026-12-05');
  assert.equal(decSummary.monthPending, 40000);
  assert.equal(decSummary.monthPaid, 15000);

  decHtml = renderForMonth('2026-12');
  assert.doesNotMatch(decHtml, /Microfone USB/);
  assert.match(decHtml, /Geladeira Inox/);

  // Clicando em "Pagar mensal" em 2026-12: quita o restante (Geladeira) e NENHUM parcelamento ou cartão fica à mostra
  const paidCount = store.payMonthInstallments('2026-12', { date: '2026-12-10', register: true });
  assert.equal(paidCount, 1);
  assert.equal(monthSummary(store.getState(), '2026-12').expense, 55000);

  decSummary = installmentsSummary(store.getState(), '2026-12', '2026-12-10');
  assert.equal(decSummary.monthPending, 0);
  assert.equal(decSummary.monthIsPaid, true);

  decHtml = renderForMonth('2026-12', '2026-12-10');
  assert.doesNotMatch(decHtml, /class="inst-card/);
  assert.doesNotMatch(decHtml, /card-summary-list/);
  assert.doesNotMatch(decHtml, /Geladeira Inox/);
  assert.doesNotMatch(decHtml, /Microfone USB/);
  assert.doesNotMatch(decHtml, /Cadeira Escritório/);
  assert.match(decHtml, /Tudo pago em/);

  // No mês seguinte (2027-01):
  // - Geladeira (2/3) aparece pois ainda tem parcela em 2027-01;
  // - Sofá Retrátil (1/2) aparece pois tem parcela em 2027-01;
  // - Microfone USB e Cadeira Escritório NÃO aparecem pois já estão quitados!
  const janSummary = installmentsSummary(store.getState(), '2027-01', '2027-01-05');
  assert.equal(janSummary.monthPending, 40000 + 30000);
  assert.equal(janSummary.monthPendingCount, 2);

  let janHtml = renderForMonth('2027-01', '2027-01-05');
  assert.match(janHtml, /Geladeira Inox/);
  assert.match(janHtml, /2\/3/);
  assert.match(janHtml, /Sofá Retrátil/);
  assert.match(janHtml, /1\/2/);
  assert.doesNotMatch(janHtml, /Microfone USB/);
  assert.doesNotMatch(janHtml, /Cadeira Escritório/);
  assert.match(janHtml, /700,00/);

  // Quitando jan/27 e fev/27, tudo fica 100% quitado e nenhum parcelamento aparece nem em fev/27 nem em mar/27
  store.payMonthInstallments('2027-01', { date: '2027-01-10', register: true });
  janHtml = renderForMonth('2027-01', '2027-01-10');
  assert.doesNotMatch(janHtml, /class="inst-card/);
  assert.doesNotMatch(janHtml, /Geladeira Inox/);
  assert.doesNotMatch(janHtml, /Sofá Retrátil/);

  store.payMonthInstallments('2027-02', { date: '2027-02-10', register: true });
  const febHtml = renderForMonth('2027-02', '2027-02-10');
  assert.doesNotMatch(febHtml, /class="inst-card/);
  assert.match(febHtml, /Nenhum parcelamento pendente para o mês seguinte/);

  const marHtml = renderForMonth('2027-03', '2027-03-05');
  assert.doesNotMatch(marHtml, /class="inst-card/);
  assert.doesNotMatch(marHtml, /Geladeira Inox/);
  assert.doesNotMatch(marHtml, /Sofá Retrátil/);

  // Desfazer seletivamente apenas o Sofá em 2027-02 restaura somente ele; desfazer tudo em 2026-12 restaura os 2 de dez/26
  assert.equal(store.unpayMonthInstallments('2027-02', { ids: [sofa.id] }), 1);
  const febAfterSelectiveUndo = renderForMonth('2027-02', '2027-02-10');
  assert.match(febAfterSelectiveUndo, /Sofá Retrátil/);
  assert.doesNotMatch(febAfterSelectiveUndo, /Geladeira Inox/);

  const undone = store.unpayMonthInstallments('2026-12');
  assert.equal(undone, 2);
  assert.equal(monthSummary(store.getState(), '2026-12').expense, 0);
  assert.equal(store.getState().installments.find((i) => i.id === geladeira.id).paidInstallments, 2); // jan e fev continuam pagos
  decHtml = renderForMonth('2026-12', '2026-12-10');
  assert.match(decHtml, /Geladeira Inox/);
  assert.match(decHtml, /Microfone USB/);
});

test('qualquer pagamento (cartão, contas mensais, mensal, parcelas e antecipações) diminui o saldo da conta sem alterar o cofrinho', () => {
  const store = createStore(memoryStorage());
  const today = '2026-12-08';

  // Saldo inicial na conta: R$ 5.000,00 | Cofrinho à parte: R$ 1.000,00
  store.addTransaction({ type: 'income', description: 'Salário', amount: 500000, category: 'salario', date: '2026-12-05' });
  store.addPiggyEntry({ type: 'deposit', description: 'Reserva separada', amount: 100000, date: '2026-12-05' });

  assert.equal(accountBalance(store.getState(), '2026-12', today), 500000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 100000);
  assert.equal(totalAccountMoney(store.getState(), '2026-12', today), 600000);

  // 1) Pagamento de conta mensal individual (R$ 150,00) — mesmo sem passar register, desconta obrigatoriamente
  const luz = store.addBill({ name: 'Luz', amount: 15000, dueDay: 10, category: 'contas', startMonth: '2026-12' });
  const agua = store.addBill({ name: 'Água', amount: 8000, dueDay: 12, category: 'contas', startMonth: '2026-12' });
  const net = store.addBill({ name: 'Internet', amount: 12000, dueDay: 15, category: 'contas', startMonth: '2026-12' });

  store.payBill(luz.id, '2026-12', { date: today, register: false });
  assert.equal(accountBalance(store.getState(), '2026-12', today), 485000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 100000); // cofrinho intacto

  // 2) Pagamento em lote das demais contas mensais do mês (R$ 80 + R$ 120 = R$ 200,00)
  assert.equal(store.payMonthBills('2026-12', { date: today }), 2);
  assert.equal(accountBalance(store.getState(), '2026-12', today), 465000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 100000);

  // 3) Pagamento de cartão ("Pagar cartão") — Nubank em 2026-12 (R$ 400,00)
  const tv = store.addInstallment({
    description: 'Smart TV',
    category: 'compras',
    card: 'nubank',
    installmentAmount: 40000,
    totalInstallments: 2,
    paidInstallments: 0,
    firstMonth: '2026-12',
    dueDay: 10,
  });
  const mesa = store.addInstallment({
    description: 'Mesa',
    category: 'moradia',
    card: 'inter',
    installmentAmount: 25000,
    totalInstallments: 2,
    paidInstallments: 0,
    firstMonth: '2026-12',
    dueDay: 15,
  });

  store.payCardMonth('nubank', '2026-12', { date: today, register: false });
  assert.equal(accountBalance(store.getState(), '2026-12', today), 425000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 100000);

  // 4) Pagamento do restante do mensal de parcelamentos em 2026-12 (Mesa: R$ 250,00)
  store.payMonthInstallments('2026-12', { date: today, register: false });
  assert.equal(accountBalance(store.getState(), '2026-12', today), 400000);

  // 5) Pagamento antecipado de parcela do mês seguinte (2027-01, mesmo com data em 2027-01-10):
  // deve diminuir imediatamente o saldo da conta no mês atual (2026-12)!
  store.payInstallment(tv.id, { date: '2027-01-10', month: '2027-01' });
  assert.equal(balanceUntil(store.getState(), '2026-12', today), 360000);
  assert.equal(accountBalance(store.getState(), '2026-12', today), 360000);
  assert.equal(totalAccountMoney(store.getState(), '2026-12', today), 460000); // 3.600 saldo + 1.000 cofrinho
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 100000); // cofrinho permanece 100% à parte

  // 6) Desfazer pagamentos devolve o valor ao saldo da conta sem tocar no cofrinho
  store.undoInstallment(tv.id, { month: '2027-01' });
  assert.equal(accountBalance(store.getState(), '2026-12', today), 400000);
  store.unpayBill( agua.id, '2026-12');
  store.unpayBill(net.id, '2026-12');
  assert.equal(accountBalance(store.getState(), '2026-12', today), 420000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 100000);

  // 7) Backup/estado antigo com conta paga sem transactionId passa a descontar do saldo ao carregar
  store.replaceAll({
    version: 1,
    transactions: [{ id: 't1', type: 'income', description: 'Salário', amount: 200000, category: 'salario', date: '2026-12-01' }],
    bills: [{
      id: 'b1', name: 'Condomínio', amount: 50000, dueDay: 10, category: 'moradia', startMonth: '2026-12', active: true,
      payments: { '2026-12': { amount: 50000, date: '2026-12-08', transactionId: null } },
    }],
    installments: [],
    piggy: { goal: 0, entries: [{ id: 'p1', type: 'deposit', description: 'Cofrinho', amount: 30000, date: '2026-12-02' }] },
  });
  assert.equal(accountBalance(store.getState(), '2026-12', today), 150000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 30000);
  assert.equal(totalAccountMoney(store.getState(), '2026-12', today), 180000);
});

test('personalização de cor e ícone persiste no store e resolve variações Android', () => {
  const store = createStore(memoryStorage());
  assert.equal(store.getState().settings.accent, DEFAULT_ACCENT);
  assert.equal(store.getState().settings.appIcon, DEFAULT_ICON);

  store.updateSettings({ accent: 'verde', appIcon: 'cofrinho' });
  assert.equal(store.getState().settings.accent, 'verde');
  assert.equal(store.getState().settings.appIcon, 'cofrinho');
  assert.equal(androidAliasName('cofrinho', 'verde'), 'ZeraIcon_cofrinho_verde');

  // Cor personalizada em hex funciona na web e aproxima para o preset mais próximo no ícone Android
  store.updateSettings({ accent: '#10B981', appIcon: 'diamante' });
  const exported = JSON.parse(store.exportJSON());
  store.replaceAll(exported);
  assert.equal(store.getState().settings.accent, '#10b981');
  assert.equal(store.getState().settings.appIcon, 'diamante');
  assert.equal(resolveAccent('#10b981').custom, true);
  assert.equal(nearestPresetAccent('#10b981'), 'verde');
  assert.equal(androidAliasName('diamante', '#10b981'), 'ZeraIcon_diamante_verde');

  // Valores inválidos voltam para o padrão
  store.updateSettings({ accent: 'inexistente', appIcon: 'desconhecido' });
  store.replaceAll(JSON.parse(store.exportJSON()));
  assert.equal(store.getState().settings.accent, DEFAULT_ACCENT);
  assert.equal(store.getState().settings.appIcon, DEFAULT_ICON);

  // Tela de Configurações não exibe mais a opção de escolher ícone do aplicativo
  const auth = createAuth(memoryStorage());
  const settingsHtml = settingsView.render({ auth, state: store.getState() });
  assert.doesNotMatch(settingsHtml, /Ícone do aplicativo/);
  assert.doesNotMatch(settingsHtml, /data-action="set-app-icon"/);
});

test('transferência do saldo da conta para o cofrinho desconta do saldo sem contar como gasto', () => {
  const store = createStore(memoryStorage());
  const today = '2026-12-19';

  // Sem saldo na conta: botão de transferir do saldo não aparece e tentativa de transferir falha
  const emptyPiggyHtml = piggyView.render({ state: store.getState(), today });
  assert.doesNotMatch(emptyPiggyHtml, /data-action="transfer-from-balance"/);
  assert.throws(() => store.transferToPiggy({ amount: 10000, date: today }, today), /insuficiente/i);

  // Entra R$ 2.500,00 de salário na conta
  store.addTransaction({ type: 'income', description: 'Salário', amount: 250000, category: 'salario', date: '2026-12-05' });
  assert.equal(accountBalance(store.getState(), '2026-12', today), 250000);

  // Com saldo disponível: botão aparece no cofrinho, mas não no card do dashboard
  const piggyHtmlWithBalance = piggyView.render({ state: store.getState(), today });
  assert.match(piggyHtmlWithBalance, /data-action="transfer-from-balance"/);
  const dashHtmlWithBalance = dashboardView.render({ state: store.getState(), month: '2026-12', today });
  assert.doesNotMatch(dashHtmlWithBalance, /data-action="transfer-to-piggy"/);

  // Não permite transferir mais do que o saldo disponível
  assert.throws(() => store.transferToPiggy({ amount: 300000, date: today }, today), /insuficiente/i);

  // Transfere R$ 800,00 do saldo da conta para o cofrinho
  const { entry, transaction } = store.transferToPiggy({
    description: 'Reserva de emergência',
    amount: 80000,
    date: today,
    notes: 'Transferência mensal',
  }, today);

  assert.equal(entry.source, 'balance');
  assert.equal(entry.transactionId, transaction.id);
  assert.equal(transaction.piggyEntryId, entry.id);

  // Saldo da conta cai para R$ 1.700,00 e cofrinho sobe para R$ 800,00; total em conta continua R$ 2.500,00
  assert.equal(accountBalance(store.getState(), '2026-12', today), 170000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 80000);
  assert.equal(totalAccountMoney(store.getState(), '2026-12', today), 250000);

  // Não entra nos gastos do mês nem no gráfico de categorias
  assert.equal(monthSummary(store.getState(), '2026-12', today).expense, 0);
  assert.equal(cashExpensesByCategory(store.getState(), '2026-12').length, 0);

  // Exportar/importar (backup ou sync) preserva o vínculo sem virar gasto
  store.replaceAll(JSON.parse(store.exportJSON()));
  assert.equal(monthSummary(store.getState(), '2026-12', today).expense, 0);
  assert.equal(accountBalance(store.getState(), '2026-12', today), 170000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 80000);

  // Editar valor no cofrinho atualiza também o saldo da conta
  store.updatePiggyEntry(entry.id, { amount: 100000 });
  assert.equal(accountBalance(store.getState(), '2026-12', today), 150000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 100000);

  // Excluir a movimentação no cofrinho devolve o valor para o saldo da conta
  store.deletePiggyEntry(entry.id);
  assert.equal(accountBalance(store.getState(), '2026-12', today), 250000);
  assert.equal(piggySummary(store.getState(), '2026-12').balance, 0);
  assert.equal(store.getState().transactions.some((t) => t.id === transaction.id), false);
});
