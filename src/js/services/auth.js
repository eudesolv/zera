/**
 * Camada de autenticação multi-contas e perfil Administrador do Zera.
 *
 * Suporta dois modos:
 * 1. **Modo Nuvem (Supabase — padrão no navegador)**:
 *    - Contas, sessões e dados financeiros ficam sincronizados no PostgreSQL
 *      do Supabase via funções RPC seguras (`supabase/schema.sql`), permitindo
 *      acessar a mesma conta pelo computador e pelo celular via GitHub Pages.
 *    - Mantém cache local no `localStorage` para abrir instantaneamente.
 * 2. **Modo Local (offline / testes Node.js)**:
 *    - Salva usuários e dados diretamente no `storage` passado.
 */
import { callRpc, isCloudConfigured } from '../config/supabase.js';
import { LEGACY_STORAGE_KEY, storageKeyForUser } from '../store.js';
import { uid } from '../utils.js';

export const USERS_KEY = 'zera:users';
export const SESSION_KEY = 'zera:session';
export const DEFAULT_ADMIN_USER = 'admin';
// Hash SHA-256 pré-computado (a senha em texto plano não existe no código-fonte)
const LOCAL_ADMIN_SALT = 'zera-admin-v1';
const LOCAL_ADMIN_HASH = '8652016a71e0a3b79a41e31141dfff3594c00e871d76a43ae3d4b2e123d72ebc';

/* ------------------------------------------------------------------ */
/* Hash de senha (usado no modo local / testes)                        */
/* ------------------------------------------------------------------ */

async function sha256Hex(input) {
  const bytes = new TextEncoder().encode(input);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
  }
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(bytes).digest('hex');
}

export async function hashPassword(password, salt = uid()) {
  const hash = await sha256Hex(`${salt}:${password}`);
  return { salt, hash };
}

export async function verifyPassword(password, salt, expectedHash) {
  const { hash } = await hashPassword(password, salt);
  return hash === expectedHash;
}

const cleanUsername = (u) => String(u ?? '').trim().toLowerCase();

/* ------------------------------------------------------------------ */
/* Gerenciador de Autenticação (Nuvem Supabase + Fallback Local)       */
/* ------------------------------------------------------------------ */

/**
 * @param {Storage | null} storage
 * @param {{ cloud?: boolean, localAdminPassword?: string }} [options]
 */
export function createAuth(storage = null, { cloud = false, localAdminPassword = null } = {}) {
  const useCloud = Boolean(cloud && isCloudConfigured());
  const listeners = new Set();

  function readJSON(key, fallback) {
    try {
      const raw = storage?.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    if (value === null || value === undefined) storage?.removeItem(key);
    else storage?.setItem(key, JSON.stringify(value));
  }

  // Migração transparente de chaves legadas "moneta:*"
  function migrateFromMoneta() {
    if (!storage) return;
    for (const [oldK, newK] of [['moneta:users', USERS_KEY], ['moneta:session', SESSION_KEY], ['moneta:data', LEGACY_STORAGE_KEY]]) {
      const val = storage.getItem(oldK);
      if (val && !storage.getItem(newK)) {
        storage.setItem(newK, val);
        storage.removeItem(oldK);
      }
    }
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const toMove = [];
      for (let i = 0; i < storage.length; i += 1) {
        const k = storage.key(i);
        if (k?.startsWith('moneta:data:')) toMove.push(k);
      }
      for (const k of toMove) {
        const suffix = k.slice('moneta:data:'.length);
        const targetKey = storageKeyForUser(suffix);
        if (!storage.getItem(targetKey)) storage.setItem(targetKey, storage.getItem(k));
        storage.removeItem(k);
      }
    }
  }

  migrateFromMoneta();
  let users = readJSON(USERS_KEY, []);
  let session = readJSON(SESSION_KEY, null);
  let cloudUsersCache = [];
  let cloudStatus = useCloud ? 'connecting' : 'local'; // 'connecting' | 'online' | 'schema-missing' | 'offline' | 'local'

  const notify = () => listeners.forEach((fn) => fn(getCurrentContext()));

  function saveUsers() {
    writeJSON(USERS_KEY, users);
  }

  function saveSession(next) {
    session = next;
    writeJSON(SESSION_KEY, session);
    notify();
  }

  function cacheCloudData(userId, data) {
    if (userId && data) {
      writeJSON(storageKeyForUser(userId), data);
    }
  }

  async function ensureLocalAdmin() {
    let admin = users.find((u) => u.role === 'admin' || u.username === DEFAULT_ADMIN_USER);
    if (!admin) {
      const creds = localAdminPassword
        ? await hashPassword(localAdminPassword)
        : { salt: LOCAL_ADMIN_SALT, hash: LOCAL_ADMIN_HASH };
      admin = {
        id: 'admin',
        username: DEFAULT_ADMIN_USER,
        name: 'Administrador',
        role: 'admin',
        salt: creds.salt,
        hash: creds.hash,
        defaultPassword: false,
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
      };
      users.unshift(admin);
      saveUsers();
    } else if (admin.defaultPassword && !localAdminPassword) {
      // Atualiza automaticamente qualquer hash antigo salvo localmente
      admin.salt = LOCAL_ADMIN_SALT;
      admin.hash = LOCAL_ADMIN_HASH;
      admin.defaultPassword = false;
      saveUsers();
    }
    return admin;
  }

  function publicUser(u) {
    if (!u) return null;
    const { salt: _s, hash: _h, ...safe } = u;
    return safe;
  }

  function getCurrentContext() {
    if (useCloud) {
      if (!session?.token || !session?.user) {
        return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false, cloud: true, cloudStatus };
      }
      const actor = session.user;
      const isAdmin = actor.role === 'admin';
      const target = isAdmin && session.viewingUser ? session.viewingUser : actor;
      return {
        authenticated: true,
        user: actor,
        viewingUser: target,
        isAdmin,
        impersonating: isAdmin && target.id !== actor.id,
        cloud: true,
        cloudStatus,
      };
    }

    if (!session) return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false, cloud: false, cloudStatus: 'local' };
    const actor = users.find((u) => u.id === session.userId);
    if (!actor) return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false, cloud: false, cloudStatus: 'local' };

    const isAdmin = actor.role === 'admin';
    const target = isAdmin && session.viewingUserId
      ? (users.find((u) => u.id === session.viewingUserId) ?? actor)
      : actor;

    return {
      authenticated: true,
      user: publicUser(actor),
      viewingUser: publicUser(target),
      isAdmin,
      impersonating: isAdmin && target.id !== actor.id,
      cloud: false,
      cloudStatus: 'local',
    };
  }

  /** Procura dados locais anteriores para enviar automaticamente na 1ª conta criada na nuvem. */
  function findLocalInitialData(login) {
    const matchingLocal = users.find((u) => u.username === login && u.role === 'user');
    if (matchingLocal) {
      const d = readJSON(storageKeyForUser(matchingLocal.id), null);
      if (d && (d.transactions?.length || d.bills?.length || d.installments?.length)) return d;
    }
    const legacy = readJSON(LEGACY_STORAGE_KEY, null);
    if (legacy && (legacy.transactions?.length || legacy.bills?.length || legacy.installments?.length)) return legacy;
    return null;
  }

  return {
    isCloud: () => useCloud,
    getCloudStatus: () => cloudStatus,

    async init() {
      if (!useCloud) {
        await ensureLocalAdmin();
        return null;
      }

      // Sessão antiga puramente local (sem token UUID da nuvem) -> limpa para autenticar na nuvem
      if (session && !session.token) {
        session = null;
        writeJSON(SESSION_KEY, null);
      }

      if (!session?.token) {
        cloudStatus = 'online';
        return null;
      }

      try {
        const res = await callRpc('zera_fetch_session', {
          p_token: session.token,
          p_viewing_user_id: session.viewingUser?.id || session.user?.id || null,
        });
        cloudStatus = 'online';
        cacheCloudData(res.viewingUser.id, res.data);
        session = {
          ...session,
          user: res.user,
          viewingUser: res.viewingUser,
        };
        writeJSON(SESSION_KEY, session);
        return res.data;
      } catch (err) {
        if (err.code === 'SCHEMA_MISSING') {
          cloudStatus = 'schema-missing';
          return null;
        }
        // Se a sessão expirou no servidor, desloga; se foi falha de rede, mantém cache offline
        if (String(err.message).includes('Sessão')) {
          saveSession(null);
        } else {
          cloudStatus = 'offline';
        }
        return null;
      }
    },

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    getContext: getCurrentContext,

    listUsers() {
      return useCloud ? cloudUsersCache : users.map(publicUser);
    },

    /** Busca lista atualizada de contas no Supabase (exclusivo Admin). */
    async fetchAllUsers() {
      if (!useCloud) return users.map(publicUser);
      if (!session?.token) return [];
      const list = await callRpc('zera_admin_list_users', { p_token: session.token });
      cloudUsersCache = Array.isArray(list) ? list : [];
      cloudStatus = 'online';
      return cloudUsersCache;
    },

    /** Baixa os dados mais recentes da conta em visualização na nuvem. */
    async pullCloudData() {
      if (!useCloud || !session?.token) return null;
      const res = await callRpc('zera_fetch_session', {
        p_token: session.token,
        p_viewing_user_id: session.viewingUser?.id || session.user?.id || null,
      });
      cloudStatus = 'online';
      cacheCloudData(res.viewingUser.id, res.data);
      session = { ...session, user: res.user, viewingUser: res.viewingUser };
      writeJSON(SESSION_KEY, session);
      return res.data;
    },

    /** Envia o estado atual da conta em visualização para o Supabase. */
    async pushCloudData(data) {
      if (!useCloud || !session?.token) return;
      const targetId = session.viewingUser?.id || session.user?.id;
      await callRpc('zera_save_data', {
        p_token: session.token,
        p_data: data,
        p_target_user_id: targetId,
      });
      cloudStatus = 'online';
    },

    /** Cadastra uma nova conta pessoal (na nuvem ou local). */
    async register({ name, username, password }, { autoLogin = true } = {}) {
      const login = cleanUsername(username);
      const displayName = String(name ?? '').trim();

      if (useCloud) {
        const initialData = autoLogin ? findLocalInitialData(login) : null;
        const res = await callRpc('zera_register', {
          p_name: displayName,
          p_username: login,
          p_password: String(password ?? ''),
          p_initial_data: initialData,
          p_admin_token: autoLogin ? null : session?.token,
        });
        cloudStatus = 'online';
        cacheCloudData(res.user.id, res.data);
        if (autoLogin && res.token) {
          saveSession({
            token: res.token,
            user: res.user,
            viewingUser: res.user,
            loggedInAt: new Date().toISOString(),
          });
        } else {
          await this.fetchAllUsers().catch(() => {});
          notify();
        }
        return res.user;
      }

      await ensureLocalAdmin();
      if (!displayName) throw new Error('Informe seu nome.');
      if (!/^[a-z0-9._-]{3,24}$/.test(login)) {
        throw new Error('O login deve ter de 3 a 24 caracteres (letras, números, ponto, traço ou underline).');
      }
      if (String(password ?? '').length < 4) {
        throw new Error('A senha deve ter pelo menos 4 caracteres.');
      }
      if (users.some((u) => u.username === login)) {
        throw new Error('Este login já está em uso. Escolha outro.');
      }

      const { salt, hash } = await hashPassword(password);
      const now = new Date().toISOString();
      const user = {
        id: uid(),
        username: login,
        name: displayName,
        role: 'user',
        salt,
        hash,
        createdAt: now,
        lastLoginAt: autoLogin ? now : null,
      };
      users.push(user);
      saveUsers();

      const legacy = storage?.getItem(LEGACY_STORAGE_KEY);
      if (legacy && users.filter((u) => u.role === 'user').length === 1) {
        storage?.setItem(storageKeyForUser(user.id), legacy);
        storage?.removeItem(LEGACY_STORAGE_KEY);
      }

      if (autoLogin) {
        saveSession({ userId: user.id, viewingUserId: user.id, loggedInAt: now });
      } else {
        notify();
      }
      return publicUser(user);
    },

    /** Autentica um usuário ou o admin e mantém salvo para próximos acessos. */
    async login({ username, password }) {
      const login = cleanUsername(username);

      if (useCloud) {
        const res = await callRpc('zera_login', {
          p_username: login,
          p_password: String(password ?? ''),
        });
        cloudStatus = 'online';
        cacheCloudData(res.user.id, res.data);
        saveSession({
          token: res.token,
          user: res.user,
          viewingUser: res.user,
          loggedInAt: new Date().toISOString(),
        });
        return res.user;
      }

      await ensureLocalAdmin();
      const user = users.find((u) => u.username === login);
      if (!user) throw new Error('Usuário ou senha incorretos.');

      const ok = await verifyPassword(String(password ?? ''), user.salt, user.hash);
      if (!ok) throw new Error('Usuário ou senha incorretos.');

      const now = new Date().toISOString();
      user.lastLoginAt = now;
      saveUsers();
      saveSession({ userId: user.id, viewingUserId: user.id, loggedInAt: now });
      return publicUser(user);
    },

    async logout() {
      const oldToken = session?.token;
      saveSession(null);
      if (useCloud && oldToken) {
        await callRpc('zera_logout', { p_token: oldToken }).catch(() => {});
      }
    },

    /** Permite apenas ao admin inspecionar/gerenciar os dados de outra conta. */
    async switchViewingUser(targetUserId) {
      const ctx = getCurrentContext();
      if (!ctx.isAdmin) throw new Error('Apenas o administrador pode acessar outras contas.');

      if (useCloud) {
        const res = await callRpc('zera_fetch_session', {
          p_token: session.token,
          p_viewing_user_id: targetUserId,
        });
        cacheCloudData(res.viewingUser.id, res.data);
        saveSession({ ...session, user: res.user, viewingUser: res.viewingUser });
        return res.data;
      }

      const target = users.find((u) => u.id === targetUserId);
      if (!target) throw new Error('Conta não encontrada.');
      saveSession({ ...session, viewingUserId: target.id });
      return null;
    },

    /** Altera a senha do próprio usuário logado ou (se admin) de qualquer conta. */
    async changePassword({ targetUserId, currentPassword, newPassword }) {
      const ctx = getCurrentContext();
      if (!ctx.authenticated) throw new Error('Sessão inválida.');

      if (useCloud) {
        await callRpc('zera_change_password', {
          p_token: session.token,
          p_current_password: currentPassword || null,
          p_new_password: String(newPassword ?? ''),
          p_target_user_id: targetUserId || ctx.user.id,
        });
        if (!targetUserId || targetUserId === ctx.user.id) {
          session = { ...session, user: { ...session.user, defaultPassword: false } };
          writeJSON(SESSION_KEY, session);
        }
        await this.fetchAllUsers().catch(() => {});
        notify();
        return;
      }

      const targetId = targetUserId || ctx.user.id;
      if (targetId !== ctx.user.id && !ctx.isAdmin) {
        throw new Error('Sem permissão para alterar a senha de outra conta.');
      }
      if (String(newPassword ?? '').length < 4) {
        throw new Error('A nova senha deve ter pelo menos 4 caracteres.');
      }

      const user = users.find((u) => u.id === targetId);
      if (!user) throw new Error('Conta não encontrada.');

      if (!ctx.isAdmin || targetId === ctx.user.id) {
        const valid = await verifyPassword(String(currentPassword ?? ''), user.salt, user.hash);
        if (!valid) throw new Error('A senha atual está incorreta.');
      }

      const { salt, hash } = await hashPassword(newPassword);
      user.salt = salt;
      user.hash = hash;
      delete user.defaultPassword;
      saveUsers();
      notify();
    },

    /** Admin pode excluir uma conta de usuário e seus dados. */
    async deleteUser(targetUserId) {
      const ctx = getCurrentContext();
      if (!ctx.isAdmin) throw new Error('Apenas o administrador pode excluir contas.');

      if (useCloud) {
        await callRpc('zera_admin_delete_user', {
          p_token: session.token,
          p_target_user_id: targetUserId,
        });
        storage?.removeItem(storageKeyForUser(targetUserId));
        await this.fetchAllUsers().catch(() => {});
        if (session?.viewingUser?.id === targetUserId) {
          await this.switchViewingUser(ctx.user.id);
        } else {
          notify();
        }
        return;
      }

      const target = users.find((u) => u.id === targetUserId);
      if (!target) throw new Error('Conta não encontrada.');
      if (target.role === 'admin') throw new Error('A conta de administrador não pode ser excluída.');

      users = users.filter((u) => u.id !== targetUserId);
      saveUsers();
      storage?.removeItem(storageKeyForUser(targetUserId));

      if (session?.viewingUserId === targetUserId) {
        saveSession({ ...session, viewingUserId: ctx.user.id });
      } else {
        notify();
      }
    },
  };
}
