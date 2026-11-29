/**
 * Camada de autenticação multi-contas e perfil Administrador do Zera.
 *
 * - Cada usuário tem seu próprio cadastro (login, nome, hash SHA-256 + salt)
 *   e seus dados financeiros ficam isolados na chave `zera:data:<userId>`.
 * - A sessão ativa fica salva no `localStorage` (`zera:session`) para que,
 *   ao entrar uma vez, os próximos acessos entrem automaticamente.
 * - Existe uma conta especial `admin` (senha inicial padrão: `admin123`,
 *   alterável nas Configurações) que pode visualizar, acessar e gerenciar
 *   todas as contas cadastradas.
 */
import { uid } from '../utils.js';
import { LEGACY_STORAGE_KEY, storageKeyForUser } from '../store.js';

export const USERS_KEY = 'zera:users';
export const SESSION_KEY = 'zera:session';
export const DEFAULT_ADMIN_USER = 'admin';
export const DEFAULT_ADMIN_PASS = 'admin123';

/* ------------------------------------------------------------------ */
/* Hash de senha (SHA-256 com salt via Web Crypto / fallback Node)    */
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
/* Gerenciador de Autenticação                                         */
/* ------------------------------------------------------------------ */

export function createAuth(storage = null) {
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

  // Migração transparente caso o navegador já tenha dados salvos da versão anterior ("moneta:*")
  function migrateFromMoneta() {
    if (!storage) return;
    const oldUsers = storage.getItem('moneta:users');
    if (oldUsers && !storage.getItem(USERS_KEY)) {
      storage.setItem(USERS_KEY, oldUsers);
      storage.removeItem('moneta:users');
    }
    const oldSession = storage.getItem('moneta:session');
    if (oldSession && !storage.getItem(SESSION_KEY)) {
      storage.setItem(SESSION_KEY, oldSession);
      storage.removeItem('moneta:session');
    }
    const oldLegacy = storage.getItem('moneta:data');
    if (oldLegacy && !storage.getItem(LEGACY_STORAGE_KEY)) {
      storage.setItem(LEGACY_STORAGE_KEY, oldLegacy);
      storage.removeItem('moneta:data');
    }
    // migra chaves por usuário se storage suportar iteração (localStorage)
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

  function saveUsers() {
    writeJSON(USERS_KEY, users);
  }

  function saveSession(next) {
    session = next;
    writeJSON(SESSION_KEY, session);
    listeners.forEach((fn) => fn(getCurrentContext()));
  }

  /** Garante que a conta `admin` exista no banco local. */
  async function ensureAdmin() {
    let admin = users.find((u) => u.role === 'admin' || u.username === DEFAULT_ADMIN_USER);
    if (!admin) {
      const { salt, hash } = await hashPassword(DEFAULT_ADMIN_PASS);
      admin = {
        id: 'admin',
        username: DEFAULT_ADMIN_USER,
        name: 'Administrador',
        role: 'admin',
        salt,
        hash,
        defaultPassword: true,
        createdAt: new Date().toISOString(),
        lastLoginAt: null,
      };
      users.unshift(admin);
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
    if (!session) return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false };
    const actor = users.find((u) => u.id === session.userId);
    if (!actor) return { authenticated: false, user: null, viewingUser: null, isAdmin: false, impersonating: false };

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
    };
  }

  return {
    init: ensureAdmin,

    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    getContext: getCurrentContext,

    listUsers() {
      return users.map(publicUser);
    },

    /** Cadastra uma nova conta pessoal. Se `autoLogin` for true (padrão), já inicia a sessão salva. */
    async register({ name, username, password }, { autoLogin = true } = {}) {
      await ensureAdmin();
      const login = cleanUsername(username);
      const displayName = String(name ?? '').trim();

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

      // Se houver dados anteriores à atualização multi-contas, migra para o 1º usuário real
      const legacy = storage?.getItem(LEGACY_STORAGE_KEY);
      if (legacy && users.filter((u) => u.role === 'user').length === 1) {
        storage?.setItem(storageKeyForUser(user.id), legacy);
        storage?.removeItem(LEGACY_STORAGE_KEY);
      }

      if (autoLogin) {
        saveSession({ userId: user.id, viewingUserId: user.id, loggedInAt: now });
      } else {
        listeners.forEach((fn) => fn(getCurrentContext()));
      }
      return publicUser(user);
    },

    /** Autentica um usuário ou o admin e mantém salvo para próximos acessos. */
    async login({ username, password }) {
      await ensureAdmin();
      const login = cleanUsername(username);
      const user = users.find((u) => u.username === login);
      if (!user) throw new Error('Usuário ou senha incorretos.');

      const ok = await verifyPassword(String(password ?? ''), user.salt, user.hash);
      if (!ok) throw new Error('Usuário ou senha incorretos.');

      const now = new Date().toISOString();
      user.lastLoginAt = now;
      saveUsers();

      // Se o admin entrar, abre a própria visão ou o primeiro usuário disponível
      saveSession({ userId: user.id, viewingUserId: user.id, loggedInAt: now });
      return publicUser(user);
    },

    logout() {
      saveSession(null);
    },

    /** Permite apenas ao admin inspecionar/gerenciar os dados de outra conta. */
    switchViewingUser(targetUserId) {
      const ctx = getCurrentContext();
      if (!ctx.isAdmin) throw new Error('Apenas o administrador pode acessar outras contas.');
      const target = users.find((u) => u.id === targetUserId);
      if (!target) throw new Error('Conta não encontrada.');
      saveSession({ ...session, viewingUserId: target.id });
    },

    /** Altera a senha do próprio usuário logado ou (se admin) de qualquer conta. */
    async changePassword({ targetUserId, currentPassword, newPassword }) {
      const ctx = getCurrentContext();
      if (!ctx.authenticated) throw new Error('Sessão inválida.');
      const targetId = targetUserId || ctx.user.id;
      if (targetId !== ctx.user.id && !ctx.isAdmin) {
        throw new Error('Sem permissão para alterar a senha de outra conta.');
      }
      if (String(newPassword ?? '').length < 4) {
        throw new Error('A nova senha deve ter pelo menos 4 caracteres.');
      }

      const user = users.find((u) => u.id === targetId);
      if (!user) throw new Error('Conta não encontrada.');

      // Se não for admin resetando outra conta, exige a senha atual
      if (!ctx.isAdmin || targetId === ctx.user.id) {
        const valid = await verifyPassword(String(currentPassword ?? ''), user.salt, user.hash);
        if (!valid) throw new Error('A senha atual está incorreta.');
      }

      const { salt, hash } = await hashPassword(newPassword);
      user.salt = salt;
      user.hash = hash;
      delete user.defaultPassword;
      saveUsers();
      listeners.forEach((fn) => fn(getCurrentContext()));
    },

    /** Admin pode excluir uma conta de usuário e seus dados. */
    deleteUser(targetUserId) {
      const ctx = getCurrentContext();
      if (!ctx.isAdmin) throw new Error('Apenas o administrador pode excluir contas.');
      const target = users.find((u) => u.id === targetUserId);
      if (!target) throw new Error('Conta não encontrada.');
      if (target.role === 'admin') throw new Error('A conta de administrador não pode ser excluída.');

      users = users.filter((u) => u.id !== targetUserId);
      saveUsers();
      storage?.removeItem(storageKeyForUser(targetUserId));

      if (session?.viewingUserId === targetUserId) {
        saveSession({ ...session, viewingUserId: ctx.user.id });
      } else {
        listeners.forEach((fn) => fn(getCurrentContext()));
      }
    },
  };
}
