-- ============================================================================
-- ZERA • Script de Configuração do Banco de Dados no Supabase
-- Como usar:
-- 1. Abra https://supabase.com/dashboard/project/nybrnvuurzwqdctbbvvd/sql/new
-- 2. Cole TODO este conteúdo e clique no botão verde "Run" (ou Ctrl+Enter).
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. Tabela de contas (usuários + admin) e seus dados financeiros em JSONB
create table if not exists public.zera_accounts (
  id uuid primary key default gen_random_uuid(),
  username text unique not null check (username ~ '^[a-z0-9._-]{3,24}$'),
  name text not null,
  role text not null default 'user' check (role in ('user', 'admin')),
  password_hash text not null,
  recovery_key_hash text,
  default_password boolean not null default false,
  failed_login_attempts integer not null default 0,
  locked_until timestamptz,
  recovery_failed_attempts integer not null default 0,
  recovery_locked_until timestamptz,
  finance_data jsonb not null default '{"version":1,"transactions":[],"bills":[],"installments":[],"settings":{"theme":"dark","privacy":false},"updatedAt":null}'::jsonb,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  updated_at timestamptz not null default now()
);

-- Migração idempotente caso a tabela já exista de versões anteriores
alter table public.zera_accounts add column if not exists recovery_key_hash text;
alter table public.zera_accounts add column if not exists failed_login_attempts integer not null default 0;
alter table public.zera_accounts add column if not exists locked_until timestamptz;
alter table public.zera_accounts add column if not exists recovery_failed_attempts integer not null default 0;
alter table public.zera_accounts add column if not exists recovery_locked_until timestamptz;

-- 2. Tabela de sessões ativas (tokens aleatórios com expiração de 30 dias)
create table if not exists public.zera_sessions (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.zera_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

alter table public.zera_sessions alter column expires_at set default (now() + interval '30 days');

-- 3. Ativa Row Level Security (bloqueia qualquer leitura/escrita direta às tabelas!)
-- Todo acesso passa exclusivamente pelas funções RPC autenticadas abaixo.
alter table public.zera_accounts enable row level security;
alter table public.zera_sessions enable row level security;

-- Helper para verificar senha/chave tanto em bcrypt ($2a$/$2b$) quanto em sha256 legado
create or replace function public.zera_check_password(p_plain text, p_stored text)
returns boolean
language plpgsql
immutable
set search_path = public, extensions
as $$
declare
  v_parts text[];
begin
  if p_stored is null then
    return false;
  end if;
  if p_stored like 'sha256$%' then
    v_parts := string_to_array(p_stored, '$');
    return encode(digest(v_parts[2] || ':' || coalesce(p_plain, ''), 'sha256'), 'hex') = v_parts[3];
  end if;
  return p_stored = crypt(coalesce(p_plain, ''), p_stored);
end;
$$;

-- Helper para gerar chave pessoal de recuperação (80 bits de entropia -> ZERA-XXXX-XXXX-XXXX-XXXX-XXXX)
create or replace function public.zera_generate_recovery_key()
returns text
language sql
volatile
set search_path = public, extensions
as $$
  with raw as (
    select upper(encode(gen_random_bytes(10), 'hex')) as h
  )
  select 'ZERA-' || substr(h, 1, 4) || '-' || substr(h, 5, 4) || '-' || substr(h, 9, 4) || '-' || substr(h, 13, 4) || '-' || substr(h, 17, 4)
  from raw;
$$;

create or replace function public.zera_normalize_recovery_key(p_key text)
returns text
language sql
immutable
as $$
  select upper(regexp_replace(coalesce(p_key, ''), '[^a-zA-Z0-9]', '', 'g'));
$$;

-- 4. Cria a conta de Administrador APENAS se ainda não existir (com hash aleatório em bcrypt).
-- Nunca sobrescreve uma conta admin já existente e não expõe nenhuma senha no código-fonte.
-- Para definir ou trocar a senha do admin no painel SQL do Supabase, execute separadamente:
--   update public.zera_accounts
--      set password_hash = crypt('SUA_SENHA_FORTE_AQUI', gen_salt('bf')),
--          default_password = false
--    where username = 'admin';
insert into public.zera_accounts (username, name, role, password_hash, default_password)
values ('admin', 'Administrador', 'admin', crypt(encode(gen_random_bytes(24), 'hex'), gen_salt('bf')), true)
on conflict (username) do nothing;

-- Helper interno: valida um token de sessão e retorna a linha da conta logada
create or replace function public.zera_actor(p_token uuid)
returns public.zera_accounts
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_acc public.zera_accounts;
begin
  if p_token is null then
    raise exception 'Sessão inválida. Faça login novamente.';
  end if;

  select a.* into v_acc
  from public.zera_sessions s
  join public.zera_accounts a on a.id = s.user_id
  where s.token = p_token and s.expires_at > now();

  if not found then
    raise exception 'Sessão expirada ou inválida. Faça login novamente.';
  end if;

  return v_acc;
end;
$$;

-- Helper interno: serializa usuário sem expor password_hash nem recovery_key_hash
create or replace function public.zera_public_user(p_acc public.zera_accounts)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object(
    'id', p_acc.id,
    'username', p_acc.username,
    'name', p_acc.name,
    'role', p_acc.role,
    'defaultPassword', p_acc.default_password,
    'hasRecoveryKey', (p_acc.recovery_key_hash is not null),
    'createdAt', p_acc.created_at,
    'lastLoginAt', p_acc.last_login_at
  );
$$;

-- RPC 1: Registrar nova conta (exige >= 8 caracteres e gera Chave de Recuperação única)
create or replace function public.zera_register(
  p_name text,
  p_username text,
  p_password text,
  p_initial_data jsonb default null,
  p_admin_token uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_login text := lower(trim(coalesce(p_username, '')));
  v_name text := trim(coalesce(p_name, ''));
  v_acc public.zera_accounts;
  v_token uuid := null;
  v_actor public.zera_accounts;
  v_recovery_key text := null;
  v_recovery_hash text := null;
begin
  if v_name = '' or length(v_name) > 50 then
    raise exception 'Informe um nome válido (até 50 caracteres).';
  end if;
  if v_login !~ '^[a-z0-9._-]{3,24}$' then
    raise exception 'O login deve ter de 3 a 24 caracteres (letras, números, ponto, traço ou underline).';
  end if;
  if length(coalesce(p_password, '')) < 8 then
    raise exception 'A senha deve ter pelo menos 8 caracteres.';
  end if;
  if p_initial_data is not null and (
    jsonb_typeof(p_initial_data) <> 'object'
    or octet_length(p_initial_data::text) > 5242880
  ) then
    raise exception 'Dados iniciais inválidos ou muito grandes.';
  end if;

  if p_admin_token is not null then
    v_actor := public.zera_actor(p_admin_token);
    if v_actor.role <> 'admin' then
      raise exception 'Apenas o administrador pode criar contas por aqui.';
    end if;
  end if;

  if exists (select 1 from public.zera_accounts where username = v_login) then
    raise exception 'Este login já está em uso. Escolha outro.';
  end if;

  v_recovery_key := public.zera_generate_recovery_key();
  v_recovery_hash := crypt(public.zera_normalize_recovery_key(v_recovery_key), gen_salt('bf'));

  insert into public.zera_accounts (username, name, role, password_hash, recovery_key_hash, finance_data, last_login_at)
  values (
    v_login,
    v_name,
    'user',
    crypt(p_password, gen_salt('bf')),
    v_recovery_hash,
    coalesce(p_initial_data, '{"version":1,"transactions":[],"bills":[],"installments":[],"settings":{"theme":"dark","privacy":false},"updatedAt":null}'::jsonb),
    case when p_admin_token is null then now() else null end
  )
  returning * into v_acc;

  if p_admin_token is null then
    insert into public.zera_sessions (user_id) values (v_acc.id) returning token into v_token;
  end if;

  return jsonb_build_object(
    'token', v_token,
    'user', public.zera_public_user(v_acc),
    'data', v_acc.finance_data,
    'recoveryKey', case when p_admin_token is null then v_recovery_key else null end
  );
end;
$$;

-- RPC 2: Login com usuário, senha e bloqueio progressivo após 5 erros consecutivos
create or replace function public.zera_login(
  p_username text,
  p_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_login text := lower(trim(coalesce(p_username, '')));
  v_acc public.zera_accounts;
  v_token uuid;
  v_attempts integer;
  v_mins integer;
begin
  delete from public.zera_sessions where expires_at <= now();

  select * into v_acc
  from public.zera_accounts
  where username = v_login;

  if not found then
    raise exception 'Usuário ou senha incorretos.';
  end if;

  if v_acc.locked_until is not null and v_acc.locked_until > now() then
    v_mins := greatest(1, ceil(extract(epoch from (v_acc.locked_until - now())) / 60.0)::integer);
    raise exception 'Muitas tentativas incorretas. Aguarde % minuto(s) e tente novamente.', v_mins;
  end if;

  if not public.zera_check_password(p_password, v_acc.password_hash) then
    v_attempts := coalesce(v_acc.failed_login_attempts, 0) + 1;
    update public.zera_accounts
    set failed_login_attempts = v_attempts,
        locked_until = case when v_attempts >= 5 then now() + interval '15 minutes' else null end
    where id = v_acc.id;
    raise exception 'Usuário ou senha incorretos.';
  end if;

  update public.zera_accounts
  set last_login_at = now(),
      failed_login_attempts = 0,
      locked_until = null,
      -- Atualiza automaticamente qualquer hash SHA-256 legado para bcrypt ao autenticar
      password_hash = case
        when password_hash like 'sha256$%' then crypt(p_password, gen_salt('bf'))
        else password_hash
      end
  where id = v_acc.id
  returning * into v_acc;

  insert into public.zera_sessions (user_id) values (v_acc.id) returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'user', public.zera_public_user(v_acc),
    'data', v_acc.finance_data
  );
end;
$$;

-- RPC 3: Retomar sessão salva + buscar dados atualizados da própria conta na nuvem
create or replace function public.zera_fetch_session(
  p_token uuid,
  p_viewing_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor public.zera_accounts;
begin
  v_actor := public.zera_actor(p_token);

  return jsonb_build_object(
    'user', public.zera_public_user(v_actor),
    'viewingUser', public.zera_public_user(v_actor),
    'data', v_actor.finance_data
  );
end;
$$;

-- RPC 4: Salvar dados financeiros na nuvem (exclusivamente na própria conta logada, máx. 5 MB)
create or replace function public.zera_save_data(
  p_token uuid,
  p_data jsonb,
  p_target_user_id uuid default null
)
returns timestamptz
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor public.zera_accounts;
  v_now timestamptz := now();
begin
  v_actor := public.zera_actor(p_token);
  if p_target_user_id is not null and p_target_user_id <> v_actor.id then
    raise exception 'Sem permissão para alterar dados de outra conta.';
  end if;
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Formato de dados inválido.';
  end if;
  if octet_length(p_data::text) > 5242880 then
    raise exception 'Tamanho máximo de dados excedido (limite de 5 MB).';
  end if;

  update public.zera_accounts
  set finance_data = p_data,
      updated_at = v_now
  where id = v_actor.id;

  return v_now;
end;
$$;

-- RPC 5: Encerrar sessão (logout)
create or replace function public.zera_logout(p_token uuid)
returns void
language sql
security definer
set search_path = public, extensions
as $$
  delete from public.zera_sessions where token = p_token;
$$;

-- RPC 6: Alterar a própria senha (exige senha atual, >= 8 caracteres e encerra outras sessões)
create or replace function public.zera_change_password(
  p_token uuid,
  p_current_password text,
  p_new_password text,
  p_target_user_id uuid default null
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor public.zera_accounts;
begin
  v_actor := public.zera_actor(p_token);
  if p_target_user_id is not null and p_target_user_id <> v_actor.id then
    raise exception 'Sem permissão para alterar a senha de outra conta.';
  end if;
  if length(coalesce(p_new_password, '')) < 8 then
    raise exception 'A nova senha deve ter pelo menos 8 caracteres.';
  end if;
  if not public.zera_check_password(p_current_password, v_actor.password_hash) then
    raise exception 'A senha atual está incorreta.';
  end if;

  update public.zera_accounts
  set password_hash = crypt(p_new_password, gen_salt('bf')),
      default_password = false,
      updated_at = now()
  where id = v_actor.id;

  delete from public.zera_sessions
  where user_id = v_actor.id
    and token <> p_token;
end;
$$;

-- RPC 7: Redefinir senha na tela de login usando a Chave de Recuperação pessoal (uso único + rotação)
create or replace function public.zera_reset_password(
  p_username text,
  p_recovery_key text,
  p_new_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_login text := lower(trim(coalesce(p_username, '')));
  v_norm_key text := public.zera_normalize_recovery_key(p_recovery_key);
  v_acc public.zera_accounts;
  v_attempts integer;
  v_mins integer;
  v_new_key text;
  v_token uuid;
begin
  if length(coalesce(p_new_password, '')) < 8 then
    raise exception 'A nova senha deve ter pelo menos 8 caracteres.';
  end if;
  if v_norm_key = '' then
    raise exception 'Informe sua chave de recuperação.';
  end if;

  select * into v_acc
  from public.zera_accounts
  where username = v_login;

  if not found or v_acc.role = 'admin' or v_acc.recovery_key_hash is null then
    raise exception 'Não foi possível redefinir a senha. Verifique o login e a chave de recuperação.';
  end if;

  if v_acc.recovery_locked_until is not null and v_acc.recovery_locked_until > now() then
    v_mins := greatest(1, ceil(extract(epoch from (v_acc.recovery_locked_until - now())) / 60.0)::integer);
    raise exception 'Muitas tentativas incorretas. Aguarde % minuto(s) e tente novamente.', v_mins;
  end if;

  if not public.zera_check_password(v_norm_key, v_acc.recovery_key_hash) then
    v_attempts := coalesce(v_acc.recovery_failed_attempts, 0) + 1;
    update public.zera_accounts
    set recovery_failed_attempts = v_attempts,
        recovery_locked_until = case when v_attempts >= 5 then now() + interval '15 minutes' else null end
    where id = v_acc.id;
    raise exception 'Não foi possível redefinir a senha. Verifique o login e a chave de recuperação.';
  end if;

  v_new_key := public.zera_generate_recovery_key();

  update public.zera_accounts
  set password_hash = crypt(p_new_password, gen_salt('bf')),
      recovery_key_hash = crypt(public.zera_normalize_recovery_key(v_new_key), gen_salt('bf')),
      default_password = false,
      failed_login_attempts = 0,
      locked_until = null,
      recovery_failed_attempts = 0,
      recovery_locked_until = null,
      last_login_at = now(),
      updated_at = now()
  where id = v_acc.id
  returning * into v_acc;

  -- Revoga todas as sessões anteriores e cria uma nova
  delete from public.zera_sessions where user_id = v_acc.id;
  insert into public.zera_sessions (user_id) values (v_acc.id) returning token into v_token;

  return jsonb_build_object(
    'token', v_token,
    'user', public.zera_public_user(v_acc),
    'data', v_acc.finance_data,
    'recoveryKey', v_new_key
  );
end;
$$;

-- RPC 8: Gerar ou regenerar Chave de Recuperação (exige senha atual)
create or replace function public.zera_regenerate_recovery_key(
  p_token uuid,
  p_current_password text
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor public.zera_accounts;
  v_new_key text;
begin
  v_actor := public.zera_actor(p_token);
  if not public.zera_check_password(p_current_password, v_actor.password_hash) then
    raise exception 'A senha atual está incorreta.';
  end if;

  v_new_key := public.zera_generate_recovery_key();

  update public.zera_accounts
  set recovery_key_hash = crypt(public.zera_normalize_recovery_key(v_new_key), gen_salt('bf')),
      updated_at = now()
  where id = v_actor.id
  returning * into v_actor;

  return jsonb_build_object(
    'recoveryKey', v_new_key,
    'user', public.zera_public_user(v_actor)
  );
end;
$$;

-- RPC 9: Encerrar todas as outras sessões ativas em outros dispositivos
create or replace function public.zera_revoke_other_sessions(p_token uuid)
returns integer
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor public.zera_accounts;
  v_deleted integer;
begin
  v_actor := public.zera_actor(p_token);
  delete from public.zera_sessions
  where user_id = v_actor.id
    and token <> p_token;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- RPC 10: Listar contas cadastradas sem expor saldo ou dados financeiros (exclusivo Admin)
create or replace function public.zera_admin_list_users(p_token uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor public.zera_accounts;
  v_result jsonb;
begin
  v_actor := public.zera_actor(p_token);
  if v_actor.role <> 'admin' then
    raise exception 'Acesso restrito ao administrador.';
  end if;

  select coalesce(jsonb_agg(
    public.zera_public_user(a)
    order by (a.role = 'admin') desc, a.created_at asc
  ), '[]'::jsonb)
  into v_result
  from public.zera_accounts a;

  return v_result;
end;
$$;

-- RPC 11: Excluir uma conta de usuário (exclusivo Admin)
create or replace function public.zera_admin_delete_user(
  p_token uuid,
  p_target_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_actor public.zera_accounts;
  v_target public.zera_accounts;
begin
  v_actor := public.zera_actor(p_token);
  if v_actor.role <> 'admin' then
    raise exception 'Apenas o administrador pode excluir contas.';
  end if;

  select * into v_target from public.zera_accounts where id = p_target_user_id;
  if not found then
    raise exception 'Conta não encontrada.';
  end if;
  if v_target.role = 'admin' then
    raise exception 'A conta de administrador não pode ser excluída.';
  end if;

  delete from public.zera_accounts where id = p_target_user_id;
end;
$$;

-- Permissões de execução das funções RPC para a chave pública do app
grant execute on function public.zera_register(text, text, text, jsonb, uuid) to anon, authenticated;
grant execute on function public.zera_login(text, text) to anon, authenticated;
grant execute on function public.zera_fetch_session(uuid, uuid) to anon, authenticated;
grant execute on function public.zera_save_data(uuid, jsonb, uuid) to anon, authenticated;
grant execute on function public.zera_logout(uuid) to anon, authenticated;
grant execute on function public.zera_change_password(uuid, text, text, uuid) to anon, authenticated;
grant execute on function public.zera_reset_password(text, text, text) to anon, authenticated;
grant execute on function public.zera_regenerate_recovery_key(uuid, text) to anon, authenticated;
grant execute on function public.zera_revoke_other_sessions(uuid) to anon, authenticated;
grant execute on function public.zera_admin_list_users(uuid) to anon, authenticated;
grant execute on function public.zera_admin_delete_user(uuid, uuid) to anon, authenticated;
