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
import { LEGACY_STORAGE_KEY, storageKeyForUser } from '../store.js?v=4.4';
import { uid } from '../utils.js';

export const USERS_KEY = 'zera:users';
export const SESSION_KEY = 'zera:session';
export const DEFAULT_ADMIN_USER = 'admin';
export const MIN_PASSWORD_LENGTH = 8;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

/* ------------------------------------------------------------------ */
/* Hash de senha e chave de recuperação (usado no modo local / testes) */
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
  if (!salt || !expectedHash) return false;
  const { hash } = await hashPassword(password, salt);
  return hash === expectedHash;
}

export function normalizeRecoveryKey(key) {
  return String(key ?? '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

export function generateRecoveryKey() {
  const bytes = new Uint8Array(10);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase()).join('');
  return `ZERA-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}`;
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
  let pendingRecoveryKey = null;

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
      const initialPass = localAdminPassword || `${uid()}-${uid()}`;
      const creds = await hashPassword(initialPass);
      admin = {
        id: 'admin',
        username: DEFAULT_ADMIN_USER,
        name: 'Administrador',
        role: 'admin',
        salt: creds.salt,
        hash: creds.hash,
        defaultPassword: !localAdminPassword,
        failedLoginAttempts: 0,
        lockedUntil: null,
        recoveryFailedAttempts: 0,
        recoveryLockedUntil: null,
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
      };
      users.unshift(admin);
      saveUsers();
    } else if (localAdminPassword) {
      const matches = await verifyPassword(localAdminPassword, admin.salt, admin.hash);
      if (!matches) {
        const creds = await hashPassword(localAdminPassword);
        admin.salt = creds.salt;
        admin.hash = creds.hash;
        admin.defaultPassword = false;
        saveUsers();
      }
    }
    return admin;
  }

  function publicUser(u) {
    if (!u) return null;
    const {
      salt: _s,
      hash: _h,
      recoverySalt: _rs,
      recoveryHash: _rh,
      failedLoginAttempts: _fa,
      lockedUntil: _lu,
      recoveryFailedAttempts: _rfa,
      recoveryLockedUntil: _rlu,
      ...safe
    } = u;
    return {
      ...safe,
      hasRecoveryKey: Boolean(u.recoveryHash || u.hasRecoveryKey),
    };
  }

  function getCurrentContext() {
    if (useCloud) {
      if (!session?.token || !session?.user) {
        return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false, cloud: true, cloudStatus };
      }
      const actor = session.user;
      const isAdmin = actor.role === 'admin';
      return {
        authenticated: true,
        user: actor,
        viewingUser: actor,
        isAdmin,
        impersonating: false,
        cloud: true,
        cloudStatus,
      };
    }

    if (!session) return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false, cloud: false, cloudStatus: 'local' };
    const actor = users.find((u) => u.id === session.userId);
    if (!actor) return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false, cloud: false, cloudStatus: 'local' };

    const isAdmin = actor.role === 'admin';
    const safeActor = publicUser(actor);

    return {
      authenticated: true,
      user: safeActor,
      viewingUser: safeActor,
      isAdmin,
      impersonating: false,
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

  function assertNotLocked(user, lockField = 'lockedUntil') {
    const until = user?.[lockField];
    if (until && until > Date.now()) {
      const mins = Math.max(1, Math.ceil((until - Date.now()) / 60000));
      throw new Error(`Muitas tentativas incorretas. Aguarde ${mins} minuto(s) e tente novamente.`);
    }
  }

  function recordFailedAttempt(user, attemptsField = 'failedLoginAttempts', lockField = 'lockedUntil') {
    const attempts = (user[attemptsField] || 0) + 1;
    user[attemptsField] = attempts;
    user[lockField] = attempts >= MAX_FAILED_ATTEMPTS ? Date.now() + LOCKOUT_MS : null;
    saveUsers();
  }

  return {
    isCloud: () => useCloud,
    getCloudStatus: () => cloudStatus,

    /** Retorna e limpa a chave de recuperação recém-gerada (exibida uma única vez na UI). */
    consumePendingRecoveryKey() {
      const key = pendingRecoveryKey;
      pendingRecoveryKey = null;
      return key;
    },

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
        });
        cloudStatus = 'online';
        cacheCloudData(res.user.id, res.data);
        session = {
          ...session,
          user: res.user,
          viewingUser: res.user,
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

    /** Busca lista atualizada de contas no Supabase (exclusivo Admin, sem saldos ou dados financeiros). */
    async fetchAllUsers() {
      if (!useCloud) return users.map(publicUser);
      if (!session?.token) return [];
      const list = await callRpc('zera_admin_list_users', { p_token: session.token });
      cloudUsersCache = Array.isArray(list)
        ? list.map(({ metrics: _m, ...safe }) => safe)
        : [];
      cloudStatus = 'online';
      return cloudUsersCache;
    },

    /** Baixa os dados mais recentes da própria conta logada na nuvem. */
    async pullCloudData() {
      if (!useCloud || !session?.token) return null;
      const res = await callRpc('zera_fetch_session', {
        p_token: session.token,
      });
      cloudStatus = 'online';
      cacheCloudData(res.user.id, res.data);
      session = { ...session, user: res.user, viewingUser: res.user };
      writeJSON(SESSION_KEY, session);
      return res.data;
    },

    /** Envia o estado atual da própria conta logada para o Supabase. */
    async pushCloudData(data) {
      if (!useCloud || !session?.token) return;
      await callRpc('zera_save_data', {
        p_token: session.token,
        p_data: data,
      });
      cloudStatus = 'online';
    },

    /** Cadastra uma nova conta pessoal (na nuvem ou local) e gera sua Chave de Recuperação. */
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
          pendingRecoveryKey = res.recoveryKey || null;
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
        return { ...res.user, recoveryKey: res.recoveryKey || null };
      }

      await ensureLocalAdmin();
      if (!displayName || displayName.length > 50) throw new Error('Informe um nome válido (até 50 caracteres).');
      if (!/^[a-z0-9._-]{3,24}$/.test(login)) {
        throw new Error('O login deve ter de 3 a 24 caracteres (letras, números, ponto, traço ou underline).');
      }
      if (String(password ?? '').length < MIN_PASSWORD_LENGTH) {
        throw new Error(`A senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      }
      if (users.some((u) => u.username === login)) {
        throw new Error('Este login já está em uso. Escolha outro.');
      }

      const { salt, hash } = await hashPassword(password);
      const recoveryKey = generateRecoveryKey();
      const recoveryCreds = await hashPassword(normalizeRecoveryKey(recoveryKey));
      const now = new Date().toISOString();
      const user = {
        id: uid(),
        username: login,
        name: displayName,
        role: 'user',
        salt,
        hash,
        recoverySalt: recoveryCreds.salt,
        recoveryHash: recoveryCreds.hash,
        failedLoginAttempts: 0,
        lockedUntil: null,
        recoveryFailedAttempts: 0,
        recoveryLockedUntil: null,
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
        pendingRecoveryKey = recoveryKey;
        saveSession({ userId: user.id, viewingUserId: user.id, loggedInAt: now });
      } else {
        notify();
      }
      return { ...publicUser(user), recoveryKey: autoLogin ? recoveryKey : null };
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

      assertNotLocked(user);

      const ok = await verifyPassword(String(password ?? ''), user.salt, user.hash);
      if (!ok) {
        recordFailedAttempt(user);
        throw new Error('Usuário ou senha incorretos.');
      }

      const now = new Date().toISOString();
      user.lastLoginAt = now;
      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
      saveUsers();
      saveSession({ userId: user.id, viewingUserId: user.id, loggedInAt: now });
      return publicUser(user);
    },

    async logout() {
      const oldToken = session?.token;
      pendingRecoveryKey = null;
      saveSession(null);
      if (useCloud && oldToken) {
        await callRpc('zera_logout', { p_token: oldToken }).catch(() => {});
      }
    },

    /** Altera exclusivamente a senha do próprio usuário logado (exige senha atual). */
    async changePassword({ targetUserId, currentPassword, newPassword }) {
      const ctx = getCurrentContext();
      if (!ctx.authenticated) throw new Error('Sessão inválida.');
      if (targetUserId && targetUserId !== ctx.user.id) {
        throw new Error('Sem permissão para alterar a senha de outra conta.');
      }

      if (useCloud) {
        await callRpc('zera_change_password', {
          p_token: session.token,
          p_current_password: currentPassword || null,
          p_new_password: String(newPassword ?? ''),
        });
        session = { ...session, user: { ...session.user, defaultPassword: false } };
        writeJSON(SESSION_KEY, session);
        notify();
        return;
      }

      if (String(newPassword ?? '').length < MIN_PASSWORD_LENGTH) {
        throw new Error(`A nova senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      }

      const user = users.find((u) => u.id === ctx.user.id);
      if (!user) throw new Error('Conta não encontrada.');

      const valid = await verifyPassword(String(currentPassword ?? ''), user.salt, user.hash);
      if (!valid) throw new Error('A senha atual está incorreta.');

      const { salt, hash } = await hashPassword(newPassword);
      user.salt = salt;
      user.hash = hash;
      delete user.defaultPassword;
      saveUsers();
      notify();
    },

    /** Redefine a senha na tela de login usando a Chave de Recuperação (rotaciona a chave após uso). */
    async resetPassword({ username, recoveryKey, newPassword }) {
      const login = cleanUsername(username);
      const normKey = normalizeRecoveryKey(recoveryKey);

      if (useCloud) {
        const res = await callRpc('zera_reset_password', {
          p_username: login,
          p_recovery_key: String(recoveryKey ?? ''),
          p_new_password: String(newPassword ?? ''),
        });
        cloudStatus = 'online';
        cacheCloudData(res.user.id, res.data);
        pendingRecoveryKey = res.recoveryKey || null;
        saveSession({
          token: res.token,
          user: res.user,
          viewingUser: res.user,
          loggedInAt: new Date().toISOString(),
        });
        return { ...res.user, recoveryKey: res.recoveryKey || null };
      }

      await ensureLocalAdmin();
      if (String(newPassword ?? '').length < MIN_PASSWORD_LENGTH) {
        throw new Error(`A nova senha deve ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`);
      }
      if (!normKey) {
        throw new Error('Informe sua chave de recuperação.');
      }

      const user = users.find((u) => u.username === login);
      if (!user || user.role === 'admin' || !user.recoveryHash) {
        throw new Error('Não foi possível redefinir a senha. Verifique o login e a chave de recuperação.');
      }

      assertNotLocked(user, 'recoveryLockedUntil');

      const valid = await verifyPassword(normKey, user.recoverySalt, user.recoveryHash);
      if (!valid) {
        recordFailedAttempt(user, 'recoveryFailedAttempts', 'recoveryLockedUntil');
        throw new Error('Não foi possível redefinir a senha. Verifique o login e a chave de recuperação.');
      }

      const { salt, hash } = await hashPassword(newPassword);
      const nextKey = generateRecoveryKey();
      const nextRecovery = await hashPassword(normalizeRecoveryKey(nextKey));
      const now = new Date().toISOString();

      user.salt = salt;
      user.hash = hash;
      user.recoverySalt = nextRecovery.salt;
      user.recoveryHash = nextRecovery.hash;
      user.failedLoginAttempts = 0;
      user.lockedUntil = null;
      user.recoveryFailedAttempts = 0;
      user.recoveryLockedUntil = null;
      user.lastLoginAt = now;
      delete user.defaultPassword;
      saveUsers();

      pendingRecoveryKey = nextKey;
      saveSession({ userId: user.id, viewingUserId: user.id, loggedInAt: now });
      return { ...publicUser(user), recoveryKey: nextKey };
    },

    /** Gera/regenera a Chave de Recuperação do usuário logado (exige senha atual). */
    async regenerateRecoveryKey({ currentPassword }) {
      const ctx = getCurrentContext();
      if (!ctx.authenticated) throw new Error('Sessão inválida.');

      if (useCloud) {
        const res = await callRpc('zera_regenerate_recovery_key', {
          p_token: session.token,
          p_current_password: currentPassword || null,
        });
        session = { ...session, user: res.user, viewingUser: res.user };
        writeJSON(SESSION_KEY, session);
        notify();
        return res.recoveryKey;
      }

      const user = users.find((u) => u.id === ctx.user.id);
      if (!user) throw new Error('Conta não encontrada.');

      const valid = await verifyPassword(String(currentPassword ?? ''), user.salt, user.hash);
      if (!valid) throw new Error('A senha atual está incorreta.');

      const nextKey = generateRecoveryKey();
      const nextRecovery = await hashPassword(normalizeRecoveryKey(nextKey));
      user.recoverySalt = nextRecovery.salt;
      user.recoveryHash = nextRecovery.hash;
      saveUsers();
      notify();
      return nextKey;
    },

    /** Encerra todas as outras sessões em outros aparelhos (mantém apenas a sessão atual). */
    async revokeOtherSessions() {
      const ctx = getCurrentContext();
      if (!ctx.authenticated) throw new Error('Sessão inválida.');
      if (!useCloud || !session?.token) return 0;
      return await callRpc('zera_revoke_other_sessions', { p_token: session.token });
    },

    /** Admin pode excluir uma conta de usuário criada e seus dados. */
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
        notify();
        return;
      }

      const target = users.find((u) => u.id === targetUserId);
      if (!target) throw new Error('Conta não encontrada.');
      if (target.role === 'admin') throw new Error('A conta de administrador não pode ser excluída.');

      users = users.filter((u) => u.id !== targetUserId);
      saveUsers();
      storage?.removeItem(storageKeyForUser(targetUserId));
      notify();
    },
  };
}
