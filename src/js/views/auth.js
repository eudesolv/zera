/**
 * Tela de Login, Criação de Conta e Redefinição de Senha + Painel Administrativo.
 */
import { button, emptyState, pageHeader, statCard } from '../ui/components.js';
import { field } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { escapeHtml } from '../utils.js';
import { logoSvg } from '../ui/theme.js';

let authMode = 'login'; // 'login' | 'register' | 'reset'
let adminLoading = false;
let adminFetchedOnce = false;

const AUTH_MODE_COPY = {
  login: { icon: 'lock', submit: 'Entrar na minha conta', loading: 'Conectando...' },
  register: { icon: 'user', submit: 'Criar conta e entrar', loading: 'Criando conta...' },
  reset: { icon: 'key', submit: 'Redefinir senha e entrar', loading: 'Redefinindo...' },
};

/** Renderiza a tela cheia de autenticação quando não há sessão salva. */
export function renderAuthScreen() {
  const meta = AUTH_MODE_COPY[authMode] ?? AUTH_MODE_COPY.login;

  let formFields = '';
  if (authMode === 'register') {
    formFields = `
      ${field({ label: 'Seu nome', name: 'name', attrs: 'autofocus maxlength="50" placeholder="Mariana Costa"' })}
      ${field({ label: 'Login', name: 'username', attrs: 'maxlength="24" placeholder="mariana"' })}
      ${field({ label: 'Senha', name: 'password', type: 'password', attrs: 'placeholder="Mínimo 8 caracteres"' })}
      ${field({ label: 'Confirmar senha', name: 'confirm', type: 'password', attrs: 'placeholder="Repita a senha"' })}`;
  } else if (authMode === 'reset') {
    formFields = `
      <div class="callout">
        ${icon('key')}
        <span>Use a chave de recuperação gerada ao criar sua conta. Após redefinir, você receberá uma nova chave.</span>
      </div>
      ${field({ label: 'Login', name: 'username', attrs: 'autofocus maxlength="24" placeholder="mariana"' })}
      ${field({ label: 'Chave de recuperação', name: 'recoveryKey', attrs: 'autocomplete="off" spellcheck="false" placeholder="ZERA-XXXX-XXXX-XXXX-XXXX-XXXX"' })}
      ${field({ label: 'Nova senha', name: 'password', type: 'password', attrs: 'placeholder="Mínimo 8 caracteres"' })}
      ${field({ label: 'Confirmar nova senha', name: 'confirm', type: 'password', attrs: 'placeholder="Repita a nova senha"' })}`;
  } else {
    formFields = `
      ${field({ label: 'Login', name: 'username', attrs: 'autofocus maxlength="24" placeholder="mariana"' })}
      ${field({ label: 'Senha', name: 'password', type: 'password', attrs: 'placeholder="••••••"' })}
      <div class="auth-link-row">
        <button type="button" class="link auth-link-btn" data-switch-auth="reset">Esqueci minha senha</button>
      </div>`;
  }

  return `
    <div class="auth-screen">
      <div class="auth-card card">
        <div class="auth-brand">
          <span class="brand__logo" data-app-logo>
            ${logoSvg()}
          </span>
          <div>
            <h1>Zera</h1>
            <p class="muted">Controle financeiro e horizonte até zerar as contas</p>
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
          <label class="segmented__item">
            <input type="radio" name="auth-tab" value="reset" ${authMode === 'reset' ? 'checked' : ''} data-auth-mode="reset">
            <span>Redefinir</span>
          </label>
        </div>

        <form id="auth-form" class="auth-form" novalidate>
          ${formFields}

          <p class="form-error" id="auth-error" role="alert" hidden></p>

          <button type="submit" class="btn btn--primary btn--block" id="auth-submit">
            ${icon(meta.icon)}
            <span>${meta.submit}</span>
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

  container.querySelectorAll('[data-switch-auth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sessionStorage.setItem('zera:authTouched', '1');
      authMode = btn.dataset.switchAuth;
      rerender();
    });
  });

  const form = container.querySelector('#auth-form');
  const errorEl = container.querySelector('#auth-error');
  const submitBtn = container.querySelector('#auth-submit');

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    const meta = AUTH_MODE_COPY[authMode] ?? AUTH_MODE_COPY.login;
    errorEl.hidden = true;
    submitBtn.disabled = true;
    const origText = submitBtn.querySelector('span').textContent;
    submitBtn.querySelector('span').textContent = meta.loading;

    try {
      if (authMode === 'register') {
        if (data.password !== data.confirm) throw new Error('As senhas digitadas não conferem.');
        const user = await auth.register(data);
        toast(`Conta criada para ${user.name}`);
      } else if (authMode === 'reset') {
        if (data.password !== data.confirm) throw new Error('As senhas digitadas não conferem.');
        const user = await auth.resetPassword({
          username: data.username,
          recoveryKey: data.recoveryKey,
          newPassword: data.password,
        });
        toast(`Senha redefinida para ${user.name}`);
      } else {
        const user = await auth.login(data);
        toast(`Sessão iniciada como ${user.name}`);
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

    // Na nuvem, busca a lista de contas automaticamente ao abrir o painel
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

    const rows = regularUsers.map((u) => {
      const createdAt = u.createdAt ? new Date(u.createdAt).toLocaleDateString('pt-BR') : '—';
      const lastLogin = u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('pt-BR') : 'Nunca entrou';
      return `
        <li class="list-item admin-user">
          <span class="cat-icon" style="--cat:var(--primary)">${icon('user')}</span>
          <div class="list-item__main">
            <strong>
              ${escapeHtml(u.name)}
              <span class="muted">@${escapeHtml(u.username)}</span>
            </strong>
            <span class="muted">Conta criada em: ${escapeHtml(createdAt)} • Último acesso: ${escapeHtml(lastLogin)}</span>
          </div>
          <div class="list-item__actions">
            <button type="button" class="btn btn--soft-expense btn--sm" data-action="delete-user" data-id="${escapeHtml(u.id)}" data-name="${escapeHtml(u.name)}" title="Apagar conta">
              ${icon('trash')}<span>Apagar conta</span>
            </button>
          </div>
        </li>`;
    }).join('');

    let listContent;
    if (adminLoading && !allUsers.length) {
      listContent = '<p class="muted" style="padding:18px 4px">Carregando contas cadastradas...</p>';
    } else if (!regularUsers.length) {
      listContent = emptyState({
        icon: 'users',
        title: 'Nenhuma conta criada ainda',
        text: 'Quando usuários criarem suas contas, elas aparecerão listadas aqui.',
      });
    } else {
      listContent = `<ul class="list list--card">${rows}</ul>`;
    }

    return `
      ${pageHeader({
        title: 'Painel do Administrador',
        subtitle: 'Veja quem possui conta criada e apague contas cadastradas quando necessário',
        actions: authCtx.cloud ? button('Atualizar lista', { action: 'refresh-users', variant: 'ghost' }) : '',
      })}

      <section class="stats stats--3">
        ${statCard({ label: 'Contas criadas', icon: 'users', variant: 'primary', value: `<span>${regularUsers.length}</span>`, footer: 'Usuários com conta cadastrada' })}
        ${statCard({ label: 'Perfil atual', icon: 'shield', variant: 'warning', value: `<span>@${escapeHtml(authCtx.user?.username ?? 'admin')}</span>`, footer: 'Apenas listagem e exclusão de contas' })}
        ${statCard({ label: 'Segurança e privacidade', icon: 'lock', variant: 'income', value: '<span>Ativa</span>', footer: 'Saldos e acesso às contas bloqueados' })}
      </section>

      <article class="card">
        <header class="card__header">
          <div>
            <h2 class="card__title">Contas de usuários criadas</h2>
            <p class="card__subtitle">Por questão de segurança, saldos e dados das contas pessoais são privados e inacessíveis pelo administrador</p>
          </div>
        </header>
        ${listContent}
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
    'delete-user': async (el, ctx) => {
      const ok = await confirmDialog({
        title: `Apagar conta de ${el.dataset.name}?`,
        message: 'O login e todos os dados vinculados a esta conta serão apagados permanentemente.',
        confirmLabel: 'Apagar conta',
      });
      if (!ok) return;
      try {
        await ctx.auth.deleteUser(el.dataset.id);
        toast('Conta apagada com sucesso.');
      } catch (err) {
        toast(err.message, { type: 'error' });
      }
    },
  },
};
