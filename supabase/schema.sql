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
  default_password boolean not null default false,
  finance_data jsonb not null default '{"version":1,"transactions":[],"bills":[],"installments":[],"settings":{"theme":"dark","privacy":false},"updatedAt":null}'::jsonb,
  created_at timestamptz not null default now(),
  last_login_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 2. Tabela de sessões ativas (tokens aleatórios seguros para manter logado no PC e celular)
create table if not exists public.zera_sessions (
  token uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.zera_accounts(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '365 days')
);

-- 3. Ativa Row Level Security (bloqueia qualquer leitura/escrita direta às tabelas!)
-- Todo acesso passa exclusivamente pelas funções RPC autenticadas abaixo.
alter table public.zera_accounts enable row level security;
alter table public.zera_sessions enable row level security;

-- Helper para verificar senha tanto em bcrypt ($2a$/$2b$) quanto em sha256 com salt (formato "sha256$<salt>$<hex>")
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

-- 4. Cria automaticamente a conta do Administrador apenas com o HASH pré-calculado (a senha real NUNCA aparece no código)
insert into public.zera_accounts (username, name, role, password_hash, default_password)
values ('admin', 'Administrador', 'admin', 'sha256$zera-admin-v1$8652016a71e0a3b79a41e31141dfff3594c00e871d76a43ae3d4b2e123d72ebc', false)
on conflict (username) do update
  set password_hash = excluded.password_hash,
      default_password = false;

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

-- Helper interno: serializa usuário sem expor password_hash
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
    'createdAt', p_acc.created_at,
    'lastLoginAt', p_acc.last_login_at
  );
$$;

-- RPC 1: Registrar nova conta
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
begin
  if v_name = '' then
    raise exception 'Informe seu nome.';
  end if;
  if v_login !~ '^[a-z0-9._-]{3,24}$' then
    raise exception 'O login deve ter de 3 a 24 caracteres (letras, números, ponto, traço ou underline).';
  end if;
  if length(coalesce(p_password, '')) < 4 then
    raise exception 'A senha deve ter pelo menos 4 caracteres.';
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

  insert into public.zera_accounts (username, name, role, password_hash, finance_data, last_login_at)
  values (
    v_login,
    v_name,
    'user',
    crypt(p_password, gen_salt('bf')),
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
    'data', v_acc.finance_data
  );
end;
$$;

-- RPC 2: Login com usuário e senha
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
begin
  select * into v_acc
  from public.zera_accounts
  where username = v_login
    and public.zera_check_password(p_password, password_hash);

  if not found then
    raise exception 'Usuário ou senha incorretos.';
  end if;

  update public.zera_accounts
  set last_login_at = now()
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

-- RPC 3: Retomar sessão salva + buscar dados atualizados da nuvem (próprios ou de usuário inspecionado pelo admin)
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
  v_target public.zera_accounts;
begin
  v_actor := public.zera_actor(p_token);

  if v_actor.role = 'admin' and p_viewing_user_id is not null and p_viewing_user_id <> v_actor.id then
    select * into v_target from public.zera_accounts where id = p_viewing_user_id;
    if not found then
      v_target := v_actor;
    end if;
  else
    v_target := v_actor;
  end if;

  return jsonb_build_object(
    'user', public.zera_public_user(v_actor),
    'viewingUser', public.zera_public_user(v_target),
    'data', v_target.finance_data
  );
end;
$$;

-- RPC 4: Salvar dados financeiros na nuvem (própria conta ou conta inspecionada pelo admin)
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
  v_target_id uuid;
  v_now timestamptz := now();
begin
  v_actor := public.zera_actor(p_token);
  v_target_id := case
    when v_actor.role = 'admin' and p_target_user_id is not null then p_target_user_id
    else v_actor.id
  end;

  update public.zera_accounts
  set finance_data = p_data,
      updated_at = v_now
  where id = v_target_id;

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

-- RPC 6: Alterar senha (própria ou reset pelo Admin)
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
  v_target public.zera_accounts;
begin
  v_actor := public.zera_actor(p_token);
  if length(coalesce(p_new_password, '')) < 4 then
    raise exception 'A nova senha deve ter pelo menos 4 caracteres.';
  end if;

  if p_target_user_id is not null and p_target_user_id <> v_actor.id then
    if v_actor.role <> 'admin' then
      raise exception 'Sem permissão para alterar a senha de outra conta.';
    end if;
    select * into v_target from public.zera_accounts where id = p_target_user_id;
  else
    v_target := v_actor;
    if not public.zera_check_password(p_current_password, v_target.password_hash) then
      raise exception 'A senha atual está incorreta.';
    end if;
  end if;

  if v_target.id is null then
    raise exception 'Conta não encontrada.';
  end if;

  update public.zera_accounts
  set password_hash = crypt(p_new_password, gen_salt('bf')),
      default_password = false,
      updated_at = now()
  where id = v_target.id;
end;
$$;

-- RPC 7: Listar todas as contas com métricas resumidas (exclusivo Admin)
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
    public.zera_public_user(a) || jsonb_build_object(
      'metrics', jsonb_build_object(
        'txCount', jsonb_array_length(coalesce(a.finance_data->'transactions', '[]'::jsonb)),
        'billsCount', jsonb_array_length(coalesce(a.finance_data->'bills', '[]'::jsonb)),
        'instCount', jsonb_array_length(coalesce(a.finance_data->'installments', '[]'::jsonb)),
        'balance', coalesce((
          select sum(
            case when (t->>'type') = 'income'
                 then coalesce((t->>'amount')::bigint, 0)
                 else -coalesce((t->>'amount')::bigint, 0)
            end
          )
          from jsonb_array_elements(coalesce(a.finance_data->'transactions', '[]'::jsonb)) as t
        ), 0) + coalesce((
          select sum(
            case when (p->>'type') = 'deposit'
                 then coalesce((p->>'amount')::bigint, 0)
                 else -coalesce((p->>'amount')::bigint, 0)
            end
          )
          from jsonb_array_elements(coalesce(a.finance_data->'piggy'->'entries', '[]'::jsonb)) as p
        ), 0)
      )
    )
    order by (a.role = 'admin') desc, a.created_at asc
  ), '[]'::jsonb)
  into v_result
  from public.zera_accounts a;

  return v_result;
end;
$$;

-- RPC 8: Excluir uma conta de usuário (exclusivo Admin)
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
grant execute on function public.zera_admin_list_users(uuid) to anon, authenticated;
grant execute on function public.zera_admin_delete_user(uuid, uuid) to anon, authenticated;
