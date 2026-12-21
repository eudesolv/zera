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
    { id: 'moradia', label: 'Moradia', color: '#6366f1' },
    { id: 'alimentacao', label: 'Alimentação', color: '#d97706' },
    { id: 'transporte', label: 'Transporte', color: '#0891b2' },
    { id: 'contas', label: 'Contas e serviços', color: '#0ea5e9' },
    { id: 'saude', label: 'Saúde', color: '#e5484d' },
    { id: 'educacao', label: 'Educação', color: '#3b82f6' },
    { id: 'lazer', label: 'Lazer', color: '#e11d48' },
    { id: 'compras', label: 'Compras', color: '#ea580c' },
    { id: 'assinaturas', label: 'Assinaturas', color: '#64748b' },
    { id: 'impostos', label: 'Impostos e taxas', color: '#dc2626' },
    { id: 'outros', label: 'Outros', color: '#71717a' },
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
