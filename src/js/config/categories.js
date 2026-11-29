/**
 * Categorias disponíveis para lançamentos.
 * Para personalizar, basta editar as listas abaixo.
 * IMPORTANTE: os `id` devem ser únicos e não devem ser alterados depois
 * de usados, pois ficam gravados nos lançamentos.
 */
export const CATEGORIES = {
  income: [
    { id: 'salario', label: 'Salário', color: '#22c55e' },
    { id: 'freelance', label: 'Freelance', color: '#10b981' },
    { id: 'investimentos', label: 'Investimentos', color: '#14b8a6' },
    { id: 'vendas', label: 'Vendas', color: '#84cc16' },
    { id: 'presentes', label: 'Presentes', color: '#06b6d4' },
    { id: 'outros-entrada', label: 'Outras entradas', color: '#64748b' },
  ],
  expense: [
    { id: 'moradia', label: 'Moradia', color: '#7c5cff' },
    { id: 'alimentacao', label: 'Alimentação', color: '#f59e0b' },
    { id: 'transporte', label: 'Transporte', color: '#22d3ee' },
    { id: 'contas', label: 'Contas e serviços', color: '#0ea5e9' },
    { id: 'saude', label: 'Saúde', color: '#f43f5e' },
    { id: 'educacao', label: 'Educação', color: '#3b82f6' },
    { id: 'lazer', label: 'Lazer', color: '#ec4899' },
    { id: 'compras', label: 'Compras', color: '#a855f7' },
    { id: 'assinaturas', label: 'Assinaturas', color: '#8b5cf6' },
    { id: 'impostos', label: 'Impostos e taxas', color: '#ef4444' },
    { id: 'outros', label: 'Outros', color: '#64748b' },
  ],
};

const FALLBACK = { id: 'outros', label: 'Outros', color: '#64748b' };

export function getCategory(type, id) {
  const list = CATEGORIES[type] ?? [...CATEGORIES.income, ...CATEGORIES.expense];
  return list.find((c) => c.id === id)
    ?? [...CATEGORIES.income, ...CATEGORIES.expense].find((c) => c.id === id)
    ?? FALLBACK;
}

export const categoryOptions = (type) =>
  (CATEGORIES[type] ?? []).map((c) => ({ value: c.id, label: c.label }));
