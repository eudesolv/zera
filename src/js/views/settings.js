/**
 * Tela: Configurações, backup e dados.
 */
import { getCategory } from '../config/categories.js';
import { sortTransactions } from '../services/finance.js?v=4.3';
import { button, pageHeader } from '../ui/components.js';
import { field } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { toast } from '../ui/toast.js';
import { downloadFile, escapeHtml, todayISO } from '../utils.js';

export const APP_VERSION = '2.0.0';

function toCSV(transactions) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const header = ['Data', 'Tipo', 'Descrição', 'Categoria', 'Valor', 'Observações'];
  const rows = sortTransactions(transactions).map((t) => [
    t.date,
    t.type === 'income' ? 'Entrada' : 'Saída',
    t.description,
    getCategory(t.type, t.category).label,
    ((t.type === 'income' ? 1 : -1) * t.amount / 100).toFixed(2).replace('.', ','),
    t.notes,
  ]);
  // BOM + ";" para abrir corretamente no Excel em português
  return `\uFEFF${[header, ...rows].map((r) => r.map(esc).join(';')).join('\r\n')}`;
}

function settingRow({ ic, title, text, control }) {
  return `
    <div class="setting">
      <span class="setting__icon">${icon(ic)}</span>
      <div class="setting__text"><strong>${title}</strong><span class="muted">${text}</span></div>
      <div class="setting__control">${control}</div>
    </div>`;
}

const toggle = (action, on, label) => `
  <button type="button" class="switch ${on ? 'is-on' : ''}" role="switch" aria-checked="${on}" aria-label="${label}" data-action="${action}"><span></span></button>`;

export const settingsView = {
  id: 'config',
  title: 'Configurações',
  usesMonth: false,

  render(ctx) {
    const { state } = ctx;
    const authCtx = ctx.auth.getContext();
    const updated = state.updatedAt ? new Date(state.updatedAt).toLocaleString('pt-BR') : 'nunca';
    return `
      ${pageHeader({ title: 'Configurações', subtitle: 'Sua conta, preferências, backup e gerenciamento dos dados' })}

      <article class="card">
        <header class="card__header"><div><h2 class="card__title">Minha conta</h2><p class="card__subtitle">Logado como <strong>${escapeHtml(authCtx.user?.name ?? '')}</strong> (@${escapeHtml(authCtx.user?.username ?? '')})</p></div></header>
        ${settingRow({
          ic: 'key',
          title: 'Alterar minha senha',
          text: 'Atualize a senha usada para entrar na sua conta.',
          control: button('Alterar senha', { action: 'change-password', variant: 'ghost' }),
        })}
        ${authCtx.isAdmin ? settingRow({
          ic: 'shield',
          title: 'Painel do Administrador',
          text: 'Visualize quem possui conta criada e remova contas cadastradas.',
          control: `<a class="btn btn--soft" href="#/admin">${icon('users')}<span>Abrir painel</span></a>`,
        }) : ''}
        ${settingRow({
          ic: 'logOut',
          title: 'Trocar de conta / Sair',
          text: 'Encerra a sessão salva neste navegador e volta para a tela de login.',
          control: button('Sair da conta', { action: 'logout', variant: 'ghost', ic: 'logOut' }),
        })}
      </article>

      <article class="card">
        <header class="card__header"><h2 class="card__title">Preferências</h2></header>
        ${settingRow({ ic: state.settings.theme === 'dark' ? 'moon' : 'sun', title: 'Tema escuro', text: 'Alterna entre o tema escuro e o claro.', control: toggle('toggle-theme', state.settings.theme === 'dark', 'Tema escuro') })}
        ${settingRow({ ic: 'eyeOff', title: 'Modo privacidade', text: 'Borra os valores na tela (útil em locais públicos). Atalho: tecla P.', control: toggle('toggle-privacy', state.settings.privacy, 'Modo privacidade') })}
      </article>

      <article class="card">
        <header class="card__header"><div><h2 class="card__title">Backup e exportação</h2><p class="card__subtitle">Seus dados são sincronizados automaticamente na nuvem (Supabase), e você também pode baixar cópias locais.</p></div></header>
        ${settingRow({ ic: 'download', title: 'Exportar backup (JSON)', text: 'Baixa um arquivo com todos os seus dados.', control: button('Exportar', { action: 'export-json', variant: 'ghost' }) })}
        ${settingRow({ ic: 'upload', title: 'Importar backup', text: 'Restaura um arquivo exportado anteriormente. Substitui os dados atuais.', control: `${button('Importar', { action: 'import-json', variant: 'ghost' })}<input type="file" accept="application/json,.json" id="import-file" hidden>` })}
        ${settingRow({ ic: 'file', title: 'Exportar lançamentos (CSV)', text: 'Planilha compatível com Excel e Google Sheets.', control: button('Exportar CSV', { action: 'export-csv', variant: 'ghost' }) })}
      </article>

      <article class="card">
        <header class="card__header"><h2 class="card__title">Dados</h2></header>
        <div class="data-stats">
          <div><strong>${state.transactions.length}</strong><span>lançamentos</span></div>
          <div><strong>${state.bills.length}</strong><span>contas mensais</span></div>
          <div><strong>${state.installments.length}</strong><span>parcelamentos</span></div>
          <div><strong>${state.piggy?.entries?.length ?? 0}</strong><span>no cofrinho</span></div>
        </div>
        ${settingRow({ ic: 'sparkles', title: 'Carregar dados de exemplo', text: 'Substitui os dados atuais por um exemplo para explorar o app.', control: button('Carregar exemplo', { action: 'load-sample', variant: 'ghost' }) })}
        ${settingRow({ ic: 'trash', title: 'Apagar todos os dados', text: 'Remove permanentemente lançamentos, contas e parcelamentos.', control: button('Apagar tudo', { action: 'reset', variant: 'danger' }) })}
      </article>

      <p class="about">${icon('logo')} Zera v${APP_VERSION} • Sincronizado na nuvem entre computador e celular.</p>`;
  },

  actions: {
    'change-password': (el, ctx) => {
      openModal({
        title: 'Alterar minha senha',
        submitLabel: 'Salvar senha',
        body: `
          ${field({ label: 'Senha atual', name: 'currentPassword', type: 'password', attrs: 'autofocus' })}
          ${field({ label: 'Nova senha', name: 'newPassword', type: 'password', attrs: 'placeholder="Mínimo 4 caracteres"' })}
        `,
        onSubmit: async (data, form) => {
          try {
            await ctx.auth.changePassword({
              currentPassword: data.currentPassword,
              newPassword: data.newPassword,
            });
            toast('Sua senha foi alterada com sucesso.');
            form.closest('dialog')?.close();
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
    logout: (el, ctx) => {
      ctx.auth.logout();
      toast('Você saiu da sua conta.', { type: 'info' });
    },
    'toggle-theme': (el, ctx) => ctx.store.updateSettings({ theme: ctx.state.settings.theme === 'dark' ? 'light' : 'dark' }),
    'toggle-privacy': (el, ctx) => ctx.store.updateSettings({ privacy: !ctx.state.settings.privacy }),
    'export-json': (el, ctx) => {
      downloadFile(`zera-backup-${todayISO()}.json`, ctx.store.exportJSON());
      toast('Backup exportado.');
    },
    'export-csv': (el, ctx) => {
      if (!ctx.state.transactions.length) return toast('Não há lançamentos para exportar.', { type: 'info' });
      downloadFile(`zera-lancamentos-${todayISO()}.csv`, toCSV(ctx.state.transactions), 'text/csv;charset=utf-8');
      return toast('CSV exportado.');
    },
    'import-json': (el, ctx, root) => {
      const input = root.querySelector('#import-file');
      input.value = '';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const data = JSON.parse(await file.text());
          const ok = await confirmDialog({
            title: 'Importar backup?',
            message: `Os dados atuais serão substituídos pelo conteúdo de "${file.name}" (${data.transactions?.length ?? 0} lançamentos, ${data.bills?.length ?? 0} contas, ${data.installments?.length ?? 0} parcelamentos).`,
            confirmLabel: 'Importar',
            danger: false,
          });
          if (!ok) return;
          ctx.store.replaceAll(data);
          toast('Backup importado com sucesso.');
        } catch (err) {
          toast(`Não foi possível importar: ${err.message}`, { type: 'error', duration: 6000 });
        }
      };
      input.click();
    },
    'load-sample': (el, ctx) => ctx.loadSample(),
    reset: async (el, ctx) => {
      const ok = await confirmDialog({
        title: 'Apagar todos os dados?',
        message: 'Esta ação não pode ser desfeita. Recomendamos exportar um backup antes.',
        confirmLabel: 'Apagar tudo',
      });
      if (!ok) return;
      ctx.store.reset();
      toast('Todos os dados foram apagados.', { type: 'info' });
    },
  },
};
