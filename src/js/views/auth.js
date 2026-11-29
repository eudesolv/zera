/**
 * Tela de Login e Criação de Conta + Painel Administrativo de Contas.
 */
import { DEFAULT_ADMIN_PASS } from '../services/auth.js';
import { storageKeyForUser } from '../store.js';
import { button, emptyState, money, pageHeader, statCard } from '../ui/components.js';
import { field } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { escapeHtml, sum } from '../utils.js';

let authMode = 'login'; // 'login' | 'register'
let adminLoading = false;
let adminFetchedOnce = false;

/** Renderiza a tela cheia de autenticação quando não há sessão salva. */
export function renderAuthScreen(auth) {
  return `
    <div class="auth-screen">
      <div class="auth-card card">
        <div class="auth-brand">
          <span class="brand__logo">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 6h14L5 18h14"/></svg>
          </span>
          <div>
            <h1>Zera</h1>
            <p class="muted">Controle suas contas e chegue ao zero dívidas</p>
          </div>
        </div>

        <div class="segmented" role="tablist">
          <label class="segmented__item">
            <input type="radio" name="auth-tab" value="login" ${authMode === 'login' ? 'checked' : ''} data-auth-mode="login">
            <span>Entrar</span>
          </label>
          <label class="segmented__item">
            <input type="radio" name="auth-tab" value="register" ${authMode === 'register' ? 'checked' : ''} data-auth-mode="register">
            <span>Criar conta</span>
          </label>
        </div>

        <form id="auth-form" class="auth-form" novalidate>
          ${authMode === 'register'
            ? field({ label: 'Seu nome', name: 'name', attrs: 'autofocus maxlength="50" placeholder="Ex.: João Silva"' })
            : ''}
          ${field({
            label: 'Login (usuário)',
            name: 'username',
            attrs: `${authMode === 'login' ? 'autofocus' : ''} maxlength="24" placeholder="Ex.: joao"`,
          })}
          ${field({
            label: 'Senha',
            name: 'password',
            type: 'password',
            attrs: 'placeholder="••••••"',
          })}
          ${authMode === 'register'
            ? field({ label: 'Confirmar senha', name: 'confirm', type: 'password', attrs: 'placeholder="Repita a senha"' })
            : ''}

          <p class="form-error" id="auth-error" role="alert" hidden></p>

          <button type="submit" class="btn btn--primary btn--block" id="auth-submit">
            ${icon(authMode === 'register' ? 'user' : 'lock')}
            <span>${authMode === 'register' ? 'Criar conta e entrar' : 'Entrar na minha conta'}</span>
          </button>
        </form>
      </div>
    </div>`;
}

export function bindAuthScreen(container, auth, rerender) {
  container.querySelectorAll('[data-auth-mode]').forEach((input) => {
    input.addEventListener('change', () => {
      sessionStorage.setItem('zera:authTouched', '1');
      authMode = input.value;
      rerender();
    });
  });

  const form = container.querySelector('#auth-form');
  const errorEl = container.querySelector('#auth-error');
  const submitBtn = container.querySelector('#auth-submit');

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    errorEl.hidden = true;
    submitBtn.disabled = true;
    const origText = submitBtn.querySelector('span').textContent;
    submitBtn.querySelector('span').textContent = 'Conectando...';

    try {
      if (authMode === 'register') {
        if (data.password !== data.confirm) throw new Error('As senhas digitadas não conferem.');
        const user = await auth.register(data);
        toast(`Bem-vindo(a), ${user.name}!`);
      } else {
        const user = await auth.login(data);
        toast(`Olá, ${user.name}!`);
      }
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.hidden = false;
      submitBtn.disabled = false;
      submitBtn.querySelector('span').textContent = origText;
    }
  });
}

/* ------------------------------------------------------------------ */
/* Painel Administrativo (#/admin) — exclusivo para o usuário admin   */
/* ------------------------------------------------------------------ */

function readLocalUserMetrics(storage, userId) {
  try {
    const raw = JSON.parse(storage.getItem(storageKeyForUser(userId)) || 'null');
    if (!raw) return { txCount: 0, billsCount: 0, instCount: 0, balance: 0 };
    const txs = raw.transactions || [];
    const balance = sum(txs, (t) => (t.type === 'income' ? t.amount : -t.amount));
    return {
      txCount: txs.length,
      billsCount: (raw.bills || []).length,
      instCount: (raw.installments || []).length,
      balance,
    };
  } catch {
    return { txCount: 0, billsCount: 0, instCount: 0, balance: 0 };
  }
}

export const adminView = {
  id: 'admin',
  title: 'Administração de contas',
  usesMonth: false,

  render(ctx) {
    const authCtx = ctx.auth.getContext();
    if (!authCtx.isAdmin) {
      return emptyState({
        icon: 'shield',
        title: 'Acesso restrito ao Administrador',
        text: 'Esta área só pode ser visualizada pela conta de administrador.',
      });
    }

    // Na nuvem, busca a lista completa de contas automaticamente ao abrir o painel
    if (authCtx.cloud && !adminFetchedOnce && !adminLoading) {
      adminLoading = true;
      ctx.auth.fetchAllUsers()
        .then(() => {
          adminFetchedOnce = true;
          adminLoading = false;
          ctx.rerender();
        })
        .catch((err) => {
          adminLoading = false;
          toast(err.message, { type: 'error' });
        });
    }

    const allUsers = ctx.auth.listUsers();
    const regularUsers = allUsers.filter((u) => u.role !== 'admin');
    const adminUser = allUsers.find((u) => u.role === 'admin');

    const rows = allUsers.map((u) => {
      const m = u.metrics ?? readLocalUserMetrics(window.localStorage, u.id);
      const isViewing = authCtx.viewingUser?.id === u.id;
      const lastLogin = u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('pt-BR') : 'Nunca entrou';
      return `
        <li class="list-item admin-user ${isViewing ? 'is-viewing' : ''}">
          <span class="cat-icon" style="--cat:${u.role === 'admin' ? '#f59e0b' : '#7c5cff'}">${icon(u.role === 'admin' ? 'shield' : 'user')}</span>
          <div class="list-item__main">
            <strong>
              ${escapeHtml(u.name)}
              <span class="muted">@${escapeHtml(u.username)}</span>
              ${u.role === 'admin' ? '<span class="pill">Admin</span>' : ''}
              ${isViewing ? '<span class="badge badge--success">Visualizando agora</span>' : ''}
            </strong>
            <span class="muted">${m.txCount} lançamentos • ${m.billsCount} contas • ${m.instCount} parcelamentos • Último acesso: ${escapeHtml(lastLogin)}</span>
          </div>
          <div class="list-item__end">
            <span class="small muted">Saldo acumulado</span>
            ${money(Number(m.balance) || 0, { type: Number(m.balance) >= 0 ? 'income' : 'expense' })}
          </div>
          <div class="list-item__actions">
            ${!isViewing
              ? `<button type="button" class="btn btn--soft btn--sm" data-action="inspect-user" data-id="${u.id}">${icon('eye')}<span>Acessar conta</span></button>`
              : ''}
            <button type="button" class="btn btn--ghost btn--sm" data-action="reset-pass" data-id="${u.id}" data-name="${escapeHtml(u.name)}">${icon('key')}<span>Senha</span></button>
            ${u.role !== 'admin'
              ? `<button type="button" class="icon-btn icon-btn--danger" data-action="delete-user" data-id="${u.id}" data-name="${escapeHtml(u.name)}" title="Excluir conta">${icon('trash')}</button>`
              : ''}
          </div>
        </li>`;
    }).join('');

    return `
      ${pageHeader({
        title: 'Painel do Administrador',
        subtitle: 'Gerencie todos os logins cadastrados na nuvem, redefina senhas ou acesse os dados de qualquer conta',
        actions: `
          ${authCtx.cloud ? button('Atualizar lista', { action: 'refresh-users', variant: 'ghost' }) : ''}
          ${button('Criar nova conta', { action: 'create-user', ic: 'plus' })}`,
      })}

      ${adminUser?.defaultPassword ? `
        <div class="callout callout--warn">
          ${icon('alert')}
          <span>Você ainda está usando a senha padrão do administrador (<code>${DEFAULT_ADMIN_PASS}</code>). Recomendamos alterá-la clicando em <strong>Senha</strong> ao lado do Administrador.</span>
        </div>` : ''}

      <section class="stats stats--3">
        ${statCard({ label: 'Contas de usuários', icon: 'users', variant: 'primary', value: `<span>${regularUsers.length}</span>`, footer: 'Contas sincronizadas no Supabase' })}
        ${statCard({ label: 'Conta em visualização', icon: 'eye', variant: 'violet', value: `<span>@${escapeHtml(authCtx.viewingUser?.username ?? '')}</span>`, footer: escapeHtml(authCtx.viewingUser?.name ?? '') })}
        ${statCard({ label: 'Perfil atual', icon: 'shield', variant: 'warning', value: '<span>Admin</span>', footer: 'Acesso total a todos os logins' })}
      </section>

      <article class="card">
        <header class="card__header">
          <div>
            <h2 class="card__title">Todos os logins cadastrados</h2>
            <p class="card__subtitle">Clique em "Acessar conta" para visualizar e editar as finanças daquele usuário em qualquer dispositivo</p>
          </div>
        </header>
        ${adminLoading && !allUsers.length
          ? '<p class="muted" style="padding:18px 4px">Carregando contas da nuvem...</p>'
          : `<ul class="list list--card">${rows}</ul>`}
      </article>`;
  },

  actions: {
    'refresh-users': async (el, ctx) => {
      try {
        await ctx.auth.fetchAllUsers();
        ctx.rerender();
        toast('Lista de contas atualizada.');
      } catch (err) {
        toast(err.message, { type: 'error' });
      }
    },
    'inspect-user': async (el, ctx) => {
      try {
        await ctx.auth.switchViewingUser(el.dataset.id);
        const target = ctx.auth.getContext().viewingUser;
        toast(`Agora visualizando a conta de ${target.name} (@${target.username}).`);
        window.location.hash = '#/';
      } catch (err) {
        toast(err.message, { type: 'error' });
      }
    },
    'reset-pass': (el, ctx) => {
      const targetId = el.dataset.id;
      const targetName = el.dataset.name;
      const isSelf = targetId === ctx.auth.getContext().user.id;
      openModal({
        title: `Alterar senha — ${targetName}`,
        subtitle: isSelf ? 'Defina a nova senha de administrador.' : 'Como administrador, você pode definir uma nova senha diretamente.',
        submitLabel: 'Salvar nova senha',
        body: `
          ${isSelf ? field({ label: 'Senha atual', name: 'currentPassword', type: 'password', attrs: 'autofocus' }) : ''}
          ${field({ label: 'Nova senha', name: 'newPassword', type: 'password', attrs: `${!isSelf ? 'autofocus' : ''} placeholder="Mínimo 4 caracteres"` })}
        `,
        onSubmit: async (data, form) => {
          try {
            await ctx.auth.changePassword({
              targetUserId: targetId,
              currentPassword: data.currentPassword,
              newPassword: data.newPassword,
            });
            toast(`Senha de ${targetName} atualizada.`);
            form.closest('dialog')?.close();
            ctx.rerender();
          } catch (err) {
            const errEl = form.querySelector('.form-error');
            if (errEl) {
              errEl.textContent = err.message;
              errEl.hidden = false;
            }
          }
          return false;
        },
      });
    },
    'create-user': (el, ctx) => {
      openModal({
        title: 'Nova conta de usuário',
        subtitle: 'Crie um login separado para outra pessoa.',
        submitLabel: 'Criar conta',
        body: `
          ${field({ label: 'Nome', name: 'name', attrs: 'autofocus maxlength="50" placeholder="Ex.: Maria"' })}
          ${field({ label: 'Login (usuário)', name: 'username', attrs: 'maxlength="24" placeholder="Ex.: maria"' })}
          ${field({ label: 'Senha inicial', name: 'password', type: 'password', attrs: 'placeholder="Mínimo 4 caracteres"' })}
        `,
        onSubmit: async (data, form) => {
          try {
            const created = await ctx.auth.register(data, { autoLogin: false });
            adminFetchedOnce = true;
            toast(`Conta @${created.username} criada com sucesso.`);
            form.closest('dialog')?.close();
            ctx.rerender();
          } catch (err) {
            const errEl = form.querySelector('.form-error');
            if (errEl) {
              errEl.textContent = err.message;
              errEl.hidden = false;
            }
          }
          return false;
        },
      });
    },
    'delete-user': async (el, ctx) => {
      const ok = await confirmDialog({
        title: `Excluir conta de ${el.dataset.name}?`,
        message: 'O login e todos os lançamentos, contas e parcelamentos desta pessoa serão apagados permanentemente da nuvem.',
        confirmLabel: 'Excluir conta',
      });
      if (!ok) return;
      try {
        await ctx.auth.deleteUser(el.dataset.id);
        toast('Conta removida.');
      } catch (err) {
        toast(err.message, { type: 'error' });
      }
    },
  },
};
