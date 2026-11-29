/**
 * Gera um conjunto de dados de exemplo relativo ao mês atual,
 * para explorar o app sem precisar cadastrar nada.
 */
import { addMonths, dueDateFor, monthKey, todayISO, uid } from '../utils.js';

// gerador pseudoaleatório determinístico (mesmos dados a cada carga)
function rng(seed = 42) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function buildSampleData(today = todayISO()) {
  const rand = rng();
  const current = monthKey(new Date(`${today}T12:00:00`));
  const currentDay = Number(today.slice(8, 10));
  const between = (min, max) => Math.round(min + rand() * (max - min));
  const transactions = [];
  const tx = (data) => {
    const t = { id: uid(), notes: '', createdAt: new Date().toISOString(), ...data };
    transactions.push(t);
    return t;
  };

  const bills = [
    { name: 'Aluguel', amount: 180000, dueDay: 10, category: 'moradia' },
    { name: 'Condomínio', amount: 45000, dueDay: 10, category: 'moradia' },
    { name: 'Energia elétrica', amount: 21000, dueDay: 15, category: 'contas' },
    { name: 'Internet', amount: 11990, dueDay: 20, category: 'contas' },
    { name: 'Plano de celular', amount: 5990, dueDay: 12, category: 'contas' },
    { name: 'Academia (plano anual)', amount: 10990, dueDay: 5, category: 'saude', endOffset: 5 },
    { name: 'Seguro residencial', amount: 6990, dueDay: 22, category: 'moradia', endOffset: 8 },
    { name: 'Streaming', amount: 5590, dueDay: 28, category: 'assinaturas' },
  ].map(({ endOffset, ...b }) => ({
    id: uid(),
    ...b,
    startMonth: addMonths(current, -5),
    endMonth: typeof endOffset === 'number' ? addMonths(current, endOffset) : null,
    active: true,
    notes: '',
    payments: {},
    createdAt: new Date().toISOString(),
  }));

  for (let offset = -5; offset <= 0; offset += 1) {
    const month = addMonths(current, offset);
    const isCurrent = offset === 0;
    const day = (d) => dueDateFor(month, d);
    const happened = (d) => !isCurrent || d <= currentDay;

    if (happened(5)) tx({ type: 'income', description: 'Salário', amount: 650000, category: 'salario', date: day(5) });
    if (offset % 2 === 0 && happened(18)) {
      tx({ type: 'income', description: 'Projeto freelance', amount: between(80000, 220000), category: 'freelance', date: day(18) });
    }
    if (happened(25)) tx({ type: 'income', description: 'Rendimento da poupança', amount: between(3000, 6000), category: 'investimentos', date: day(25) });

    const variable = [
      ['Supermercado', 'alimentacao', 3, 35000, 62000],
      ['Supermercado', 'alimentacao', 17, 28000, 50000],
      ['Restaurante', 'alimentacao', 8, 6000, 14000],
      ['Delivery', 'alimentacao', 22, 4500, 9000],
      ['Combustível', 'transporte', 6, 18000, 26000],
      ['Uber', 'transporte', 14, 2500, 6000],
      ['Farmácia', 'saude', 11, 3000, 12000],
      ['Cinema', 'lazer', 20, 5000, 9000],
      ['Roupas', 'compras', 24, 9000, 30000],
    ];
    for (const [description, category, d, min, max] of variable) {
      if (happened(d) && rand() > 0.15) tx({ type: 'expense', description, category, amount: between(min, max), date: day(d) });
    }

    for (const bill of bills) {
      const shouldPay = !isCurrent || bill.dueDay < currentDay;
      if (!shouldPay) continue;
      const amount = bill.category === 'contas' && bill.name.startsWith('Energia') ? between(17000, 26000) : bill.amount;
      const date = day(Math.max(1, bill.dueDay - 1));
      const t = tx({ type: 'expense', description: bill.name, amount, category: bill.category, date, billId: bill.id, billMonth: month });
      bill.payments[month] = { amount, date, transactionId: t.id };
    }
  }

  const installments = [
    { description: 'Notebook', category: 'compras', card: 'nubank', installmentAmount: 38990, totalInstallments: 10, start: -6 },
    { description: 'Smartphone', category: 'compras', card: 'nubank', installmentAmount: 45000, totalInstallments: 12, start: -3 },
    { description: 'Sofá', category: 'moradia', card: 'inter', installmentAmount: 24990, totalInstallments: 6, start: -1 },
    { description: 'Curso de inglês', category: 'educacao', card: 'itau', installmentAmount: 19900, totalInstallments: 5, start: -8 },
  ].map(({ start, ...data }) => {
    const firstMonth = addMonths(current, start);
    const inst = {
      id: uid(), ...data, firstMonth, dueDay: 15, paidInstallments: 0, notes: '', createdAt: new Date().toISOString(),
    };
    for (let n = 1; n <= inst.totalInstallments; n += 1) {
      const month = addMonths(firstMonth, n - 1);
      const due = dueDateFor(month, inst.dueDay);
      if (due > today || month > current) break;
      inst.paidInstallments = n;
      if (month >= addMonths(current, -5)) {
        tx({
          type: 'expense', description: `${inst.description} (${n}/${inst.totalInstallments})`, amount: inst.installmentAmount,
          category: inst.category, date: due, installmentId: inst.id, installmentNumber: n,
        });
      }
    }
    return inst;
  });

  const piggy = {
    goal: 1000000,
    entries: [
      { id: uid(), type: 'deposit', description: 'Reserva de emergência', amount: 250000, date: dueDateFor(addMonths(current, -2), 10), notes: 'CDB liquidez diária', createdAt: new Date().toISOString() },
      { id: uid(), type: 'deposit', description: 'Aporte mensal', amount: 150000, date: dueDateFor(addMonths(current, -1), 10), notes: '', createdAt: new Date().toISOString() },
      { id: uid(), type: 'withdraw', description: 'Conserto imprevisto', amount: 40000, date: dueDateFor(addMonths(current, -1), 22), notes: '', createdAt: new Date().toISOString() },
      { id: uid(), type: 'deposit', description: 'Guardado do mês', amount: 120000, date: dueDateFor(current, Math.min(currentDay, 10)), notes: '', createdAt: new Date().toISOString() },
    ],
  };

  return { version: 1, transactions, bills, installments, piggy };
}
