/**
 * Tela de Login e Criação de Conta + Painel Administrativo de Contas.
 */
import { button, emptyState, pageHeader, statCard } from '../ui/components.js';
import { field } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { escapeHtml } from '../utils.js';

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
            ? field({ label: 'Seu nome', name: 'name', attrs: 'autofocus maxlength="50" placeholder="Ex.: Mariana Costa"' })
            : ''}
          ${field({
            label: 'Login (usuário)',
            name: 'username',
            attrs: `${authMode === 'login' ? 'autofocus' : ''} maxlength="24" placeholder="Ex.: mariana"`,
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
          <span class="cat-icon" style="--cat:#7c5cff">${icon('user')}</span>
          <div class="list-item__main">
            <strong>
              ${escapeHtml(u.name)}
              <span class="muted">@${escapeHtml(u.username)}</span>
            </strong>
            <span class="muted">Conta criada em: ${escapeHtml(createdAt)} • Último acesso: ${escapeHtml(lastLogin)}</span>
          </div>
          <div class="list-item__actions">
            <button type="button" class="btn btn--soft-expense btn--sm" data-action="delete-user" data-id="${u.id}" data-name="${escapeHtml(u.name)}" title="Apagar conta">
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
