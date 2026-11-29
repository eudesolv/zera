/**
 * Configuração pública do Supabase para sincronização em nuvem (PC ↔ Celular).
 * A segurança dos dados é garantida por Row Level Security (RLS) + funções RPC
 * autenticadas por token no banco (veja `supabase/schema.sql`).
 */
export const SUPABASE_URL = 'https://nybrnvuurzwqdctbbvvd.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_UBl46-PSsz8Q6t2JIOD2RA_7OlUeUK8';

export const isCloudConfigured = () =>
  Boolean(SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY && typeof globalThis.fetch === 'function');

/**
 * Chama uma função RPC (`public.<fnName>`) no Supabase via REST sem precisar de SDK externo.
 */
export async function callRpc(fnName, params = {}) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fnName}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_PUBLISHABLE_KEY,
      Authorization: `Bearer ${SUPABASE_PUBLISHABLE_KEY}`,
    },
    body: JSON.stringify(params),
  });

  const text = await res.text();
  let payload = null;
  if (text) {
    try { payload = JSON.parse(text); } catch { payload = text; }
  }

  if (!res.ok) {
    const code = payload?.code || '';
    const msg = payload?.message || payload?.error_description || payload?.hint || 'Erro ao comunicar com o banco na nuvem.';
    // PGRST202 = função RPC ainda não foi criada no SQL Editor do Supabase
    if (code === 'PGRST202' || String(msg).includes('Could not find the function')) {
      const err = new Error('O banco de dados Supabase ainda precisa ser inicializado: execute o arquivo supabase/schema.sql no SQL Editor do Supabase.');
      err.code = 'SCHEMA_MISSING';
      throw err;
    }
    throw new Error(msg);
  }

  return payload;
}
