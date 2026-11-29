/**
 * Cartões pré-definidos e suporte a cartões personalizados nos parcelamentos.
 */
export const PRESET_CARDS = [
  { id: 'nubank', label: 'Nubank', color: '#8b5cf6' },
  { id: 'inter', label: 'Inter', color: '#f97316' },
  { id: 'itau', label: 'Itaú', color: '#fb923c' },
  { id: 'bradesco', label: 'Bradesco', color: '#ef4444' },
  { id: 'santander', label: 'Santander', color: '#dc2626' },
  { id: 'bb', label: 'Banco do Brasil', color: '#eab308' },
  { id: 'caixa', label: 'Caixa', color: '#0ea5e9' },
  { id: 'c6', label: 'C6 Bank', color: '#94a3b8' },
  { id: 'mercadopago', label: 'Mercado Pago', color: '#38bdf8' },
  { id: 'picpay', label: 'PicPay', color: '#22c55e' },
  { id: 'xp', label: 'XP', color: '#facc15' },
  { id: 'btg', label: 'BTG Pactual', color: '#3b82f6' },
  { id: 'sem-cartao', label: 'Sem cartão / Boleto', color: '#64748b' },
];

const CUSTOM_PALETTE = ['#a855f7', '#06b6d4', '#10b981', '#f43f5e', '#f59e0b', '#6366f1'];

function hashColor(text) {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) >>> 0;
  return CUSTOM_PALETTE[h % CUSTOM_PALETTE.length];
}

/** Retorna `{ id, label, color }` para um ID padrão ou nome de cartão personalizado. */
export function getCard(cardValue) {
  const raw = String(cardValue ?? '').trim();
  if (!raw) return PRESET_CARDS.find((c) => c.id === 'sem-cartao');
  const preset = PRESET_CARDS.find((c) => c.id === raw.toLowerCase() || c.label.toLowerCase() === raw.toLowerCase());
  if (preset) return preset;
  return { id: raw, label: raw, color: hashColor(raw.toLowerCase()) };
}

/** Monta a lista de opções de cartão combinando os padrões + cartões personalizados já usados. */
export function cardOptions(state) {
  const options = PRESET_CARDS.map((c) => ({ value: c.id, label: c.label }));
  const seen = new Set(options.map((o) => o.value.toLowerCase()));
  const seenLabels = new Set(options.map((o) => o.label.toLowerCase()));

  const extras = [
    ...(state?.customCards ?? []),
    ...(state?.installments ?? []).map((i) => i.card),
  ];

  for (const item of extras) {
    const clean = String(item ?? '').trim();
    if (!clean) continue;
    if (seen.has(clean.toLowerCase()) || seenLabels.has(clean.toLowerCase())) continue;
    seen.add(clean.toLowerCase());
    options.splice(options.length - 1, 0, { value: clean, label: clean });
  }

  options.push({ value: '__custom__', label: '+ Outro cartão...' });
  return options;
}
