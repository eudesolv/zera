/**
 * Camada de dados do Zera.
 *
 * - Mantém o estado da aplicação em memória;
 * - Persiste tudo no `localStorage` do navegador (ou em qualquer objeto
 *   compatível com a interface Storage — útil para testes);
 * - Expõe "ações" que são a ÚNICA forma de alterar os dados;
 * - Notifica os assinantes (a interface) a cada alteração.
 */
import { PRESET_CARDS } from './config/cards.js';
import {
  DEFAULT_ACCENT, DEFAULT_ICON, normalizeAccent, normalizeIcon,
} from './config/appearance.js';
import { accountBalance } from './services/finance.js?v=4.4';
import { uid, todayISO, monthKey, monthDiff } from './utils.js';

export const STORAGE_KEY = 'zera:data';
export const LEGACY_STORAGE_KEY = 'zera:data';
export const OLD_MONETA_PREFIX = 'moneta:';
export const storageKeyForUser = (userId) => (userId ? `zera:data:${userId}` : STORAGE_KEY);
export const SCHEMA_VERSION = 1;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const optMonth = (v) => (typeof v === 'string' && MONTH.test(v) ? v : null);

export const createEmptyState = () => ({
  version: SCHEMA_VERSION,
  transactions: [],
  bills: [],
  installments: [],
  customCards: [],
  piggy: { goal: 0, entries: [] },
  settings: { theme: 'dark', privacy: false, allowScreenshots: false, accent: DEFAULT_ACCENT, appIcon: DEFAULT_ICON },
  updatedAt: null,
});

/* ------------------------------------------------------------------ */
/* Normalização / validação                                            */
/* ------------------------------------------------------------------ */

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, def = 0) => (Number.isFinite(Number(v)) && v !== '' && v !== null ? Math.round(Number(v)) : def);
const str = (v, def = '') => (typeof v === 'string' ? v.trim() : def);
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);
const date = (v, def = todayISO()) => (typeof v === 'string' && ISO_DATE.test(v) ? v : def);
const month = (v, def = monthKey()) => (typeof v === 'string' && MONTH.test(v) ? v : def);

export function normalizeTransaction(raw) {
  if (!isObj(raw)) return null;
  const t = {
    id: str(raw.id) || uid(),
    type: raw.type === 'income' ? 'income' : 'expense',
    description: str(raw.description) || 'Sem descrição',
    amount: Math.abs(int(raw.amount)),
    category: str(raw.category) || 'outros',
    paymentMethod: raw.paymentMethod === 'card' ? 'card' : 'cash',
    date: date(raw.date),
    notes: str(raw.notes),
    createdAt: str(raw.createdAt) || new Date().toISOString(),
  };
  if (raw.type === 'income' && raw.scheduled) {
    t.scheduled = true;
  }
  if (str(raw.billId)) {
    t.billId = raw.billId;
    t.billMonth = month(raw.billMonth, t.date.slice(0, 7));
  }
  if (str(raw.installmentId)) {
    t.installmentId = raw.installmentId;
    t.installmentNumber = Math.max(1, int(raw.installmentNumber, 1));
  }
  if (str(raw.piggyEntryId)) {
    t.piggyEntryId = str(raw.piggyEntryId);
  }
  return t;
}

export function normalizeBill(raw) {
  if (!isObj(raw)) return null;
  const payments = {};
  if (isObj(raw.payments)) {
    for (const [key, p] of Object.entries(raw.payments)) {
      if (!MONTH.test(key) || !isObj(p)) continue;
      payments[key] = {
        amount: Math.abs(int(p.amount)),
        date: date(p.date, `${key}-01`),
        transactionId: str(p.transactionId) || null,
      };
    }
  }
  return {
    id: str(raw.id) || uid(),
    name: str(raw.name) || 'Conta sem nome',
    amount: Math.abs(int(raw.amount)),
    dueDay: clamp(int(raw.dueDay, 10), 1, 31),
    category: str(raw.category) || 'contas',
    startMonth: month(raw.startMonth),
    endMonth: optMonth(raw.endMonth),
    active: raw.active !== false,
    notes: str(raw.notes),
    payments,
    createdAt: str(raw.createdAt) || new Date().toISOString(),
  };
}

export function normalizeInstallment(raw) {
  if (!isObj(raw)) return null;
  const total = Math.max(1, int(raw.totalInstallments, 1));
  let paidNumbers;
  if (Array.isArray(raw.paidNumbers)) {
    paidNumbers = [...new Set(
      raw.paidNumbers
        .map((n) => int(n, 0))
        .filter((n) => n >= 1 && n <= total),
    )].sort((a, b) => a - b);
  } else {
    const count = clamp(int(raw.paidInstallments), 0, total);
    paidNumbers = Array.from({ length: count }, (_, i) => i + 1);
  }
  return {
    id: str(raw.id) || uid(),
    description: str(raw.description) || 'Compra parcelada',
    category: str(raw.category) || 'compras',
    card: str(raw.card) || 'sem-cartao',
    installmentAmount: Math.abs(int(raw.installmentAmount)),
    totalInstallments: total,
    paidInstallments: paidNumbers.length,
    paidNumbers,
    firstMonth: month(raw.firstMonth),
    dueDay: clamp(int(raw.dueDay, 10), 1, 31),
    notes: str(raw.notes),
    createdAt: str(raw.createdAt) || new Date().toISOString(),
  };
}

export function normalizePiggyEntry(raw) {
  if (!isObj(raw)) return null;
  const entry = {
    id: str(raw.id) || uid(),
    type: raw.type === 'withdraw' ? 'withdraw' : 'deposit',
    description: str(raw.description) || (raw.type === 'withdraw' ? 'Resgate do cofrinho' : 'Depósito no cofrinho'),
    amount: Math.abs(int(raw.amount)),
    date: date(raw.date),
    notes: str(raw.notes),
    createdAt: str(raw.createdAt) || new Date().toISOString(),
  };
  if (raw.source === 'balance') entry.source = 'balance';
  if (str(raw.transactionId)) entry.transactionId = str(raw.transactionId);
  return entry;
}

/** Valida e completa um objeto de dados (usado ao carregar e ao importar backup). */
export function normalizeState(raw) {
  if (!isObj(raw)) throw new Error('Formato de dados não reconhecido.');
  const list = (v, fn) => (Array.isArray(v) ? v.map(fn).filter(Boolean) : []);
  const base = createEmptyState();
  const transactions = list(raw.transactions, normalizeTransaction);
  const bills = list(raw.bills, normalizeBill);

  // Garante que toda conta mensal já paga tenha a saída vinculada descontando do saldo da conta
  for (const bill of bills) {
    for (const [mKey, p] of Object.entries(bill.payments)) {
      const existing = transactions.find(
        (t) => (p.transactionId && t.id === p.transactionId) || (t.billId === bill.id && t.billMonth === mKey),
      );
      if (existing) {
        p.transactionId = existing.id;
      } else if (p.amount > 0) {
        const tx = normalizeTransaction({
          id: uid(),
          type: 'expense',
          description: bill.name,
          amount: p.amount,
          category: bill.category,
          date: p.date || `${mKey}-10`,
          billId: bill.id,
          billMonth: mKey,
        });
        transactions.push(tx);
        p.transactionId = tx.id;
      }
    }
  }

  return {
    version: SCHEMA_VERSION,
    transactions,
    bills,
    installments: list(raw.installments, normalizeInstallment),
    customCards: Array.isArray(raw.customCards)
      ? [...new Set(raw.customCards.map((c) => str(c)).filter(Boolean))]
      : [],
    piggy: {
      goal: Math.max(0, int(raw.piggy?.goal, 0)),
      entries: list(raw.piggy?.entries, normalizePiggyEntry),
    },
    settings: {
      theme: raw.settings?.theme === 'light' ? 'light' : base.settings.theme,
      privacy: raw.settings?.privacy === true,
      allowScreenshots: raw.settings?.allowScreenshots === true,
      accent: normalizeAccent(raw.settings?.accent),
      appIcon: normalizeIcon(raw.settings?.appIcon),
    },
    updatedAt: str(raw.updatedAt) || null,
  };
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

/**
 * Cria uma instância do store.
 * @param {Storage | null} storage objeto com getItem/setItem/removeItem (ex.: localStorage)
 * @param {string} [initialKey] chave inicial do storage (ex.: `moneta:data:<userId>`)
 */
export function createStore(storage = null, initialKey = STORAGE_KEY) {
  const listeners = new Set();
  let activeKey = initialKey;
  let state = load();

  function load() {
    try {
      const raw = storage?.getItem(activeKey);
      return raw ? normalizeState(JSON.parse(raw)) : createEmptyState();
    } catch (err) {
      console.error('[Zera] Falha ao carregar dados, iniciando vazio.', err);
      return createEmptyState();
    }
  }

  function persist() {
    state.updatedAt = new Date().toISOString();
    try {
      storage?.setItem(activeKey, JSON.stringify(state));
    } catch (err) {
      console.error('[Zera] Falha ao salvar dados.', err);
    }
  }

  function commit(mutator, { remote = false } = {}) {
    const result = mutator(state);
    persist();
    listeners.forEach((fn) => fn(state, { remote }));
    return result;
  }

  const findOrThrow = (list, id, label) => {
    const item = list.find((x) => x.id === id);
    if (!item) throw new Error(`${label} não encontrado(a).`);
    return item;
  };

  const createTx = (s, data) => {
    const tx = normalizeTransaction({ ...data, id: uid(), createdAt: new Date().toISOString() });
    s.transactions.push(tx);
    return tx;
  };

  const removeTx = (s, predicate) => {
    s.transactions = s.transactions.filter((t) => !predicate(t));
  };

  return {
    getState: () => state,
    getActiveKey: () => activeKey,

    /** Troca o escopo de dados ao alternar de conta de usuário. */
    switchKey(nextKey) {
      if (nextKey === activeKey) return;
      activeKey = nextKey;
      state = load();
      listeners.forEach((fn) => fn(state));
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    /* ---------- Lançamentos ---------- */

    addTransaction: (data) => commit((s) => createTx(s, data)),

    updateTransaction: (id, data) =>
      commit((s) => {
        const tx = findOrThrow(s.transactions, id, 'Lançamento');
        Object.assign(tx, normalizeTransaction({ ...tx, ...data, id }));
        // mantém o pagamento da conta vinculada em sincronia
        if (tx.billId) {
          const payment = s.bills.find((b) => b.id === tx.billId)?.payments[tx.billMonth];
          if (payment?.transactionId === id) Object.assign(payment, { amount: tx.amount, date: tx.date });
        }
        // mantém a transferência vinculada ao cofrinho em sincronia
        if (tx.piggyEntryId) {
          const entry = s.piggy.entries.find((e) => e.id === tx.piggyEntryId);
          if (entry) {
            Object.assign(entry, {
              description: tx.description,
              amount: tx.amount,
              date: tx.date,
              notes: tx.notes,
            });
          }
        }
        return tx;
      }),

    /** Remove o lançamento. Se estiver vinculado a uma conta/parcela, desfaz o pagamento. */
    deleteTransaction: (id) =>
      commit((s) => {
        const tx = findOrThrow(s.transactions, id, 'Lançamento');
        removeTx(s, (t) => t.id === id);
        if (tx.billId) {
          const bill = s.bills.find((b) => b.id === tx.billId);
          if (bill?.payments[tx.billMonth]?.transactionId === id) delete bill.payments[tx.billMonth];
        }
        if (tx.installmentId) {
          const inst = s.installments.find((i) => i.id === tx.installmentId);
          if (inst) {
            const current = Array.isArray(inst.paidNumbers)
              ? inst.paidNumbers
              : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
            if (current.includes(tx.installmentNumber)) {
              inst.paidNumbers = current.filter((n) => n !== tx.installmentNumber);
              inst.paidInstallments = inst.paidNumbers.length;
            }
          }
        }
        if (tx.piggyEntryId) {
          s.piggy.entries = s.piggy.entries.filter((e) => e.id !== tx.piggyEntryId && e.transactionId !== id);
        }
      }),

    /* ---------- Contas mensais ---------- */

    addBill: (data) =>
      commit((s) => {
        const bill = normalizeBill({ ...data, id: uid(), payments: {}, createdAt: new Date().toISOString() });
        s.bills.push(bill);
        return bill;
      }),

    updateBill: (id, data) =>
      commit((s) => {
        const bill = findOrThrow(s.bills, id, 'Conta');
        Object.assign(bill, normalizeBill({ ...bill, ...data, id, payments: bill.payments }));
        return bill;
      }),

    /** Exclui a conta. Os lançamentos já feitos continuam no histórico, apenas desvinculados. */
    deleteBill: (id) =>
      commit((s) => {
        s.bills = s.bills.filter((b) => b.id !== id);
        s.transactions.forEach((t) => {
          if (t.billId === id) {
            delete t.billId;
            delete t.billMonth;
          }
        });
      }),

    payBill: (id, monthKeyValue, { amount, date: payDate } = {}) =>
      commit((s) => {
        const bill = findOrThrow(s.bills, id, 'Conta');
        const prev = bill.payments[monthKeyValue];
        if (prev?.transactionId) {
          removeTx(s, (t) => t.id === prev.transactionId);
        }
        removeTx(s, (t) => t.billId === bill.id && t.billMonth === monthKeyValue);
        const value = Number.isFinite(amount) ? Math.abs(amount) : bill.amount;
        const when = payDate || todayISO();
        const transactionId = createTx(s, {
          type: 'expense',
          description: bill.name,
          amount: value,
          category: bill.category,
          date: when,
          billId: bill.id,
          billMonth: monthKeyValue,
        }).id;
        bill.payments[monthKeyValue] = { amount: value, date: when, transactionId };
      }),

    unpayBill: (id, monthKeyValue) =>
      commit((s) => {
        const bill = findOrThrow(s.bills, id, 'Conta');
        const payment = bill.payments[monthKeyValue];
        if (!payment) return;
        removeTx(
          s,
          (t) => (payment.transactionId && t.id === payment.transactionId) || (t.billId === bill.id && t.billMonth === monthKeyValue),
        );
        delete bill.payments[monthKeyValue];
      }),

    /** Paga todas as contas mensais pendentes do mês informado, descontando do saldo da conta. */
    payMonthBills: (monthKeyValue, { date: payDate } = {}) =>
      commit((s) => {
        const when = payDate || todayISO();
        let paidCount = 0;
        for (const bill of s.bills) {
          if (!bill.active || bill.startMonth > monthKeyValue) continue;
          if (bill.endMonth && monthKeyValue > bill.endMonth) continue;
          if (bill.payments[monthKeyValue]) continue;
          const transactionId = createTx(s, {
            type: 'expense',
            description: bill.name,
            amount: bill.amount,
            category: bill.category,
            date: when,
            billId: bill.id,
            billMonth: monthKeyValue,
          }).id;
          bill.payments[monthKeyValue] = { amount: bill.amount, date: when, transactionId };
          paidCount += 1;
        }
        return paidCount;
      }),

    /* ---------- Parcelamentos ---------- */

    addInstallment: (data) =>
      commit((s) => {
        const inst = normalizeInstallment({ ...data, id: uid(), createdAt: new Date().toISOString() });
        if (inst.card && !PRESET_CARDS.some((c) => c.id === inst.card.toLowerCase()) && !s.customCards.includes(inst.card)) {
          s.customCards.push(inst.card);
        }
        s.installments.push(inst);
        return inst;
      }),

    updateInstallment: (id, data) =>
      commit((s) => {
        const inst = findOrThrow(s.installments, id, 'Parcelamento');
        const nextTotal = data.totalInstallments !== undefined
          ? Math.max(1, int(data.totalInstallments, 1))
          : inst.totalInstallments;
        let nextPaidNumbers = data.paidNumbers;
        if (!Array.isArray(nextPaidNumbers)) {
          const currentClamped = (Array.isArray(inst.paidNumbers)
            ? inst.paidNumbers
            : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1)
          ).filter((n) => n >= 1 && n <= nextTotal);
          const requestedCount = data.paidInstallments !== undefined
            ? clamp(int(data.paidInstallments), 0, nextTotal)
            : currentClamped.length;
          nextPaidNumbers = requestedCount === currentClamped.length
            ? currentClamped
            : Array.from({ length: requestedCount }, (_, i) => i + 1);
        }
        Object.assign(inst, normalizeInstallment({ ...inst, ...data, paidNumbers: nextPaidNumbers, id }));
        if (inst.card && !PRESET_CARDS.some((c) => c.id === inst.card.toLowerCase()) && !s.customCards.includes(inst.card)) {
          s.customCards.push(inst.card);
        }
        return inst;
      }),

    deleteInstallment: (id) =>
      commit((s) => {
        s.installments = s.installments.filter((i) => i.id !== id);
        s.transactions.forEach((t) => {
          if (t.installmentId === id) {
            delete t.installmentId;
            delete t.installmentNumber;
          }
        });
      }),

    /** Paga a parcela do mês informado (ou uma parcela específica / próxima em aberto), descontando do saldo da conta. */
    payInstallment: (id, { date: payDate, month: targetMonth = null, number: targetNumber = null } = {}) =>
      commit((s) => {
        const inst = findOrThrow(s.installments, id, 'Parcelamento');
        const paidList = Array.isArray(inst.paidNumbers)
          ? [...inst.paidNumbers]
          : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
        let number = null;
        if (targetNumber !== null && targetNumber !== undefined) {
          number = int(targetNumber, 0);
        } else if (targetMonth) {
          number = monthDiff(inst.firstMonth, targetMonth) + 1;
        } else {
          for (let n = 1; n <= inst.totalInstallments; n += 1) {
            if (!paidList.includes(n)) {
              number = n;
              break;
            }
          }
        }
        if (!number || number < 1 || number > inst.totalInstallments || paidList.includes(number)) return;
        removeTx(s, (t) => t.installmentId === inst.id && t.installmentNumber === number);
        createTx(s, {
          type: 'expense',
          description: `${inst.description} (${number}/${inst.totalInstallments})`,
          amount: inst.installmentAmount,
          category: inst.category,
          paymentMethod: inst.card && inst.card !== 'sem-cartao' ? 'card' : 'cash',
          date: payDate || todayISO(),
          installmentId: inst.id,
          installmentNumber: number,
        });
        paidList.push(number);
        inst.paidNumbers = [...new Set(paidList)].sort((a, b) => a - b);
        inst.paidInstallments = inst.paidNumbers.length;
      }),

    /** Desfaz o pagamento de uma parcela (do mês informado, número específico ou última paga). */
    undoInstallment: (id, { month: targetMonth = null, number: targetNumber = null } = {}) =>
      commit((s) => {
        const inst = findOrThrow(s.installments, id, 'Parcelamento');
        const paidList = Array.isArray(inst.paidNumbers)
          ? [...inst.paidNumbers]
          : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
        if (!paidList.length) return;
        let number = null;
        if (targetNumber !== null && targetNumber !== undefined) {
          number = int(targetNumber, 0);
        } else if (targetMonth) {
          number = monthDiff(inst.firstMonth, targetMonth) + 1;
        } else {
          number = paidList[paidList.length - 1];
        }
        if (!paidList.includes(number)) return;
        removeTx(s, (t) => t.installmentId === id && t.installmentNumber === number);
        inst.paidNumbers = paidList.filter((n) => n !== number);
        inst.paidInstallments = inst.paidNumbers.length;
      }),

    /** Paga todas as parcelas pendentes do mês selecionado ("Pagar mensal"), descontando do saldo da conta. */
    payMonthInstallments: (monthKeyValue, { date: payDate, cardKey = null } = {}) =>
      commit((s) => {
        const when = payDate || todayISO();
        let paidCount = 0;
        for (const inst of s.installments) {
          if (cardKey !== null && (inst.card || 'sem-cartao') !== cardKey) continue;
          const number = monthDiff(inst.firstMonth, monthKeyValue) + 1;
          if (number < 1 || number > inst.totalInstallments) continue;
          const paidList = Array.isArray(inst.paidNumbers)
            ? [...inst.paidNumbers]
            : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
          if (paidList.includes(number)) continue;
          removeTx(s, (t) => t.installmentId === inst.id && t.installmentNumber === number);
          createTx(s, {
            type: 'expense',
            description: `${inst.description} (${number}/${inst.totalInstallments})`,
            amount: inst.installmentAmount,
            category: inst.category,
            paymentMethod: inst.card && inst.card !== 'sem-cartao' ? 'card' : 'cash',
            date: when,
            installmentId: inst.id,
            installmentNumber: number,
          });
          paidList.push(number);
          inst.paidNumbers = [...new Set(paidList)].sort((a, b) => a - b);
          inst.paidInstallments = inst.paidNumbers.length;
          paidCount += 1;
        }
        return paidCount;
      }),

    /** Desfaz o pagamento das parcelas do mês selecionado (geral, de um cartão ou de IDs específicos). */
    unpayMonthInstallments: (monthKeyValue, { cardKey = null, ids = null } = {}) =>
      commit((s) => {
        const idSet = Array.isArray(ids) ? new Set(ids) : null;
        let undoneCount = 0;
        for (const inst of s.installments) {
          if (idSet && !idSet.has(inst.id)) continue;
          if (cardKey !== null && (inst.card || 'sem-cartao') !== cardKey) continue;
          const number = monthDiff(inst.firstMonth, monthKeyValue) + 1;
          if (number < 1 || number > inst.totalInstallments) continue;
          const paidList = Array.isArray(inst.paidNumbers)
            ? [...inst.paidNumbers]
            : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
          if (!paidList.includes(number)) continue;
          removeTx(s, (t) => t.installmentId === inst.id && t.installmentNumber === number);
          inst.paidNumbers = paidList.filter((n) => n !== number);
          inst.paidInstallments = inst.paidNumbers.length;
          undoneCount += 1;
        }
        return undoneCount;
      }),

    /** Marca como pagas todas as parcelas em aberto de um cartão no mês selecionado ("Pagar cartão"), descontando do saldo da conta. */
    payCardMonth: (cardKey, monthKeyValue, { date: payDate } = {}) =>
      commit((s) => {
        const when = payDate || todayISO();
        let paidCount = 0;
        for (const inst of s.installments) {
          if ((inst.card || 'sem-cartao') !== cardKey) continue;
          const number = monthDiff(inst.firstMonth, monthKeyValue) + 1;
          if (number < 1 || number > inst.totalInstallments) continue;
          const paidList = Array.isArray(inst.paidNumbers)
            ? [...inst.paidNumbers]
            : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
          if (paidList.includes(number)) continue;
          removeTx(s, (t) => t.installmentId === inst.id && t.installmentNumber === number);
          createTx(s, {
            type: 'expense',
            description: `${inst.description} (${number}/${inst.totalInstallments})`,
            amount: inst.installmentAmount,
            category: inst.category,
            paymentMethod: inst.card && inst.card !== 'sem-cartao' ? 'card' : 'cash',
            date: when,
            installmentId: inst.id,
            installmentNumber: number,
          });
          paidList.push(number);
          inst.paidNumbers = [...new Set(paidList)].sort((a, b) => a - b);
          inst.paidInstallments = inst.paidNumbers.length;
          paidCount += 1;
        }
        return paidCount;
      }),

    /** Desfaz o pagamento das parcelas de um cartão no mês selecionado. */
    unpayCardMonth: (cardKey, monthKeyValue) =>
      commit((s) => {
        for (const inst of s.installments) {
          if ((inst.card || 'sem-cartao') !== cardKey) continue;
          const number = monthDiff(inst.firstMonth, monthKeyValue) + 1;
          if (number < 1 || number > inst.totalInstallments) continue;
          const paidList = Array.isArray(inst.paidNumbers)
            ? [...inst.paidNumbers]
            : Array.from({ length: inst.paidInstallments }, (_, i) => i + 1);
          if (!paidList.includes(number)) continue;
          removeTx(s, (t) => t.installmentId === inst.id && t.installmentNumber === number);
          inst.paidNumbers = paidList.filter((n) => n !== number);
          inst.paidInstallments = inst.paidNumbers.length;
        }
      }),

    /* ---------- Cofrinho (dinheiro guardado) ---------- */

    addPiggyEntry: (data) =>
      commit((s) => {
        const entry = normalizePiggyEntry({ ...data, id: uid(), createdAt: new Date().toISOString() });
        s.piggy.entries.push(entry);
        return entry;
      }),

    /** Transfere dinheiro disponível do saldo da conta diretamente para o cofrinho (sem contar como gasto). */
    transferToPiggy: (data, today = todayISO()) =>
      commit((s) => {
        const amount = Math.abs(int(data?.amount));
        if (amount <= 0) throw new Error('Informe um valor válido maior que zero.');
        const available = accountBalance(s, null, today);
        if (available <= 0 || amount > available) {
          throw new Error('Saldo disponível na conta insuficiente para esta transferência.');
        }
        const entryId = uid();
        const now = new Date().toISOString();
        const description = str(data?.description) || 'Transferência do saldo para o cofrinho';
        const tx = createTx(s, {
          type: 'expense',
          description,
          amount,
          category: 'outros',
          paymentMethod: 'cash',
          date: date(data?.date, today),
          notes: data?.notes,
          piggyEntryId: entryId,
        });
        const entry = normalizePiggyEntry({
          id: entryId,
          type: 'deposit',
          description,
          amount,
          date: tx.date,
          notes: tx.notes,
          source: 'balance',
          transactionId: tx.id,
          createdAt: now,
        });
        s.piggy.entries.push(entry);
        return { entry, transaction: tx };
      }),

    updatePiggyEntry: (id, data) =>
      commit((s) => {
        const entry = findOrThrow(s.piggy.entries, id, 'Movimentação do cofrinho');
        const next = normalizePiggyEntry({ ...entry, ...data, id });
        if (entry.transactionId) {
          const tx = s.transactions.find((t) => t.id === entry.transactionId || t.piggyEntryId === id);
          if (tx) {
            if (next.type === 'withdraw') {
              throw new Error('Não é possível converter uma transferência do saldo em retirada. Exclua e crie uma nova.');
            }
            const availableWithCurrent = accountBalance(s, null, todayISO()) + tx.amount;
            if (next.amount > availableWithCurrent) {
              throw new Error('Saldo disponível na conta insuficiente para este valor.');
            }
            Object.assign(tx, {
              description: next.description,
              amount: next.amount,
              date: next.date,
              notes: next.notes,
            });
          }
        }
        Object.assign(entry, next);
        return entry;
      }),

    deletePiggyEntry: (id) =>
      commit((s) => {
        const entry = s.piggy.entries.find((e) => e.id === id);
        s.piggy.entries = s.piggy.entries.filter((e) => e.id !== id);
        if (entry?.transactionId) {
          removeTx(s, (t) => t.id === entry.transactionId || t.piggyEntryId === id);
        } else {
          removeTx(s, (t) => t.piggyEntryId === id);
        }
      }),

    setPiggyGoal: (goalCents) =>
      commit((s) => {
        s.piggy.goal = Math.max(0, int(goalCents, 0));
      }),

    /* ---------- Configurações e dados ---------- */

    updateSettings: (patch) => commit((s) => Object.assign(s.settings, patch)),

    /** Substitui todos os dados (importação de backup ou carga da nuvem). */
    replaceAll: (data, { remote = false } = {}) =>
      commit((s) => {
        const next = normalizeState(data);
        if (!data?.settings) next.settings = { ...s.settings };
        Object.assign(s, next);
      }, { remote }),

    reset: () =>
      commit((s) => {
        const { settings } = s;
        Object.assign(s, createEmptyState(), { settings: { ...settings } });
      }),

    exportJSON: () => JSON.stringify({ app: 'zera', exportedAt: new Date().toISOString(), ...state }, null, 2),
  };
}
