/**
 * Tela: Configurações, aparência, backup e dados.
 */
import {
  ACCENTS,
  DEFAULT_ACCENT,
  DEFAULT_ICON,
  isHexColor,
  normalizeAccent,
  resolveAccent,
} from '../config/appearance.js';
import { getCategory } from '../config/categories.js';
import { canControlScreenshots, saveTextFile } from '../platform.js';
import { sortTransactions } from '../services/finance.js?v=4.4';
import { button, pageHeader } from '../ui/components.js';
import { field } from '../ui/forms.js';
import { icon } from '../ui/icons.js';
import { confirmDialog, openModal } from '../ui/modal.js';
import { showRecoveryKeyModal } from '../ui/recovery.js';
import { startTutorial } from '../ui/tutorial.js';
import { logoSvg } from '../ui/theme.js?v=4.5';
import { toast } from '../ui/toast.js';
import { escapeHtml, todayISO } from '../utils.js';

export const APP_VERSION = '2.5.0';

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

function renderAppearanceCard(settings) {
  const activeAccent = normalizeAccent(settings.accent);
  const resolved = resolveAccent(activeAccent);
  const isCustomColor = isHexColor(activeAccent);
  const isDefault = activeAccent === DEFAULT_ACCENT;

  const swatches = ACCENTS.map((a) => {
    const selected = activeAccent === a.id;
    return `
      <button type="button"
        class="color-swatch ${selected ? 'is-selected' : ''}"
        style="--swatch:${a.primary}"
        data-action="set-accent"
        data-accent="${a.id}"
        title="${a.label}"
        aria-label="Cor ${a.label}"
        aria-pressed="${selected}">
        ${selected ? icon('check') : ''}
      </button>`;
  }).join('');

  return `
    <article class="card">
      <header class="card__header">
        <div>
          <h2 class="card__title">Aparência</h2>
          <p class="card__subtitle">Personalize a cor de destaque do aplicativo.</p>
        </div>
        ${!isDefault ? button('Restaurar padrão', { action: 'reset-appearance', variant: 'ghost' }) : ''}
      </header>

      <div class="appearance-block">
        <div class="appearance-block__head">
          <strong>Cor de destaque</strong>
          <span class="muted">${escapeHtml(resolved.label)}${isCustomColor ? ` (${activeAccent})` : ''}</span>
        </div>
        <div class="color-swatches">
          ${swatches}
          <label class="color-swatch color-swatch--custom ${isCustomColor ? 'is-selected' : ''}"
            style="--swatch:${resolved.primary}"
            title="Escolher cor personalizada">
            <input type="color" value="${resolved.primary}" data-change-action="pick-custom-accent" aria-label="Escolher cor personalizada">
            <span class="color-swatch__plus">${isCustomColor ? icon('check') : icon('plus')}</span>
          </label>
        </div>
      </div>
    </article>`;
}

export const settingsView = {
  id: 'config',
  title: 'Configurações',
  usesMonth: false,

  render(ctx) {
    const { state } = ctx;
    const authCtx = ctx.auth.getContext();
    return `
      ${pageHeader({ title: 'Configurações', subtitle: 'Sua conta, aparência, backup e gerenciamento dos dados' })}

      <article class="card">
        <header class="card__header"><div><h2 class="card__title">Minha conta</h2><p class="card__subtitle">Logado como <strong>${escapeHtml(authCtx.user?.name ?? '')}</strong> (@${escapeHtml(authCtx.user?.username ?? '')})</p></div></header>
        ${settingRow({
          ic: 'key',
          title: 'Alterar minha senha',
          text: 'Atualize a senha usada para entrar na sua conta.',
          control: button('Alterar senha', { action: 'change-password', variant: 'ghost' }),
        })}
        ${!authCtx.isAdmin ? settingRow({
          ic: 'lock',
          title: 'Chave de recuperação',
          text: authCtx.user?.hasRecoveryKey
            ? 'Gere uma nova chave pessoal para redefinir sua senha caso a esqueça (substitui a anterior).'
            : 'Gere sua chave pessoal para poder redefinir a senha na tela de login caso a esqueça.',
          control: button(authCtx.user?.hasRecoveryKey ? 'Gerar nova chave' : 'Gerar chave', { action: 'regenerate-recovery', variant: 'ghost' }),
        }) : ''}
        ${authCtx.cloud ? settingRow({
          ic: 'shield',
          title: 'Sessões em outros aparelhos',
          text: 'Desconecta todos os outros navegadores e celulares, mantendo apenas este aparelho conectado.',
          control: button('Encerrar outras sessões', { action: 'revoke-sessions', variant: 'ghost' }),
        }) : ''}
        ${authCtx.isAdmin ? settingRow({
          ic: 'shield',
          title: 'Painel do Administrador',
          text: 'Visualize quem possui conta criada e remova contas cadastradas.',
          control: `<a class="btn btn--soft" href="#/admin">${icon('users')}<span>Abrir painel</span></a>`,
        }) : ''}
        ${settingRow({
          ic: 'logOut',
          title: 'Trocar de conta / Sair',
          text: 'Encerra a sessão salva e volta para a tela de login.',
          control: button('Sair da conta', { action: 'logout', variant: 'ghost', ic: 'logOut' }),
        })}
      </article>

      <article class="card">
        <header class="card__header"><h2 class="card__title">Preferências</h2></header>
        ${settingRow({ ic: state.settings.theme === 'dark' ? 'moon' : 'sun', title: 'Tema escuro', text: 'Alterna entre o tema escuro e o claro.', control: toggle('toggle-theme', state.settings.theme === 'dark', 'Tema escuro') })}
        ${settingRow({ ic: 'eyeOff', title: 'Modo privacidade', text: 'Borra os valores na tela (útil em locais públicos). Atalho: tecla P.', control: toggle('toggle-privacy', state.settings.privacy, 'Modo privacidade') })}
        ${settingRow({ ic: 'sparkles', title: 'Tutorial inicial', text: 'Reveja o tour guiado mostrando todas as telas e recursos do aplicativo.', control: button('Ver tutorial', { action: 'start-tutorial', variant: 'ghost' }) })}
        ${canControlScreenshots() ? settingRow({
          ic: 'lock',
          title: 'Permitir capturas de tela (prints)',
          text: 'Por padrão, o Android bloqueia prints e gravações para proteger seus saldos. Ative apenas se desejar permitir.',
          control: toggle('toggle-screenshots', Boolean(state.settings.allowScreenshots), 'Permitir capturas de tela'),
        }) : ''}
      </article>

      ${renderAppearanceCard(state.settings)}

      <article class="card">
        <header class="card__header"><div><h2 class="card__title">Backup e exportação</h2><p class="card__subtitle">Seus dados são sincronizados automaticamente na nuvem (Supabase), e você também pode salvar cópias locais.</p></div></header>
        ${settingRow({ ic: 'download', title: 'Exportar backup (JSON)', text: 'Salva ou compartilha um arquivo com todos os seus dados.', control: button('Exportar', { action: 'export-json', variant: 'ghost' }) })}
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
        ${settingRow({ ic: 'file', title: 'Carregar dados de exemplo', text: 'Substitui os dados atuais por um exemplo para explorar o app.', control: button('Carregar exemplo', { action: 'load-sample', variant: 'ghost' }) })}
        ${settingRow({ ic: 'trash', title: 'Apagar todos os dados', text: 'Remove permanentemente lançamentos, contas e parcelamentos.', control: button('Apagar tudo', { action: 'reset', variant: 'danger' }) })}
      </article>

      <p class="about"><span class="about__logo" data-app-logo>${logoSvg()}</span> Zera v${APP_VERSION} • Sincronizado na nuvem entre computador e celular.</p>`;
  },

  actions: {
    'change-password': (el, ctx) => {
      openModal({
        title: 'Alterar minha senha',
        submitLabel: 'Salvar senha',
        body: `
          ${field({ label: 'Senha atual', name: 'currentPassword', type: 'password', attrs: 'autofocus' })}
          ${field({ label: 'Nova senha', name: 'newPassword', type: 'password', attrs: 'placeholder="Mínimo 8 caracteres"' })}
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
    'regenerate-recovery': (el, ctx) => {
      openModal({
        title: 'Gerar nova chave de recuperação',
        subtitle: 'A chave anterior (se existir) deixará de funcionar imediatamente.',
        submitLabel: 'Gerar chave',
        body: field({ label: 'Confirme sua senha atual', name: 'currentPassword', type: 'password', attrs: 'autofocus' }),
        onSubmit: async (data, form) => {
          try {
            const key = await ctx.auth.regenerateRecoveryKey({ currentPassword: data.currentPassword });
            form.closest('dialog')?.close();
            showRecoveryKeyModal(key, {
              title: 'Nova chave de recuperação',
              subtitle: 'Guarde em local seguro para redefinir sua senha se precisar.',
            });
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
    'revoke-sessions': async (el, ctx) => {
      const ok = await confirmDialog({
        title: 'Encerrar outras sessões?',
        message: 'Todos os outros computadores e celulares logados nesta conta precisarão entrar novamente.',
        confirmLabel: 'Encerrar sessões',
        danger: false,
      });
      if (!ok) return;
      try {
        const count = await ctx.auth.revokeOtherSessions();
        toast(count ? `${count} outra(s) sessão(ões) encerrada(s).` : 'Nenhuma outra sessão ativa encontrada.', { type: 'info' });
      } catch (err) {
        toast(err.message, { type: 'error' });
      }
    },
    'toggle-theme': (el, ctx) => ctx.store.updateSettings({ theme: ctx.state.settings.theme === 'dark' ? 'light' : 'dark' }),
    'toggle-privacy': (el, ctx) => ctx.store.updateSettings({ privacy: !ctx.state.settings.privacy }),
    'start-tutorial': (el, ctx) => startTutorial({ userId: ctx.auth.getContext().user?.id, restoreStartRoute: true }),
    'toggle-screenshots': async (el, ctx) => {
      const currentlyAllowed = Boolean(ctx.state.settings.allowScreenshots);
      if (currentlyAllowed) {
        ctx.store.updateSettings({ allowScreenshots: false });
        toast('Capturas de tela bloqueadas', { type: 'info' });
        return;
      }
      const ok = await confirmDialog({
        title: 'Permitir capturas de tela?',
        message: 'Enquanto estiver ativo, o Android permitirá tirar prints e gravar a tela exibindo seus saldos e lançamentos.',
        confirmLabel: 'Permitir prints',
        danger: false,
      });
      if (!ok) return;
      ctx.store.updateSettings({ allowScreenshots: true });
      toast('Capturas de tela permitidas');
    },
    'set-accent': (el, ctx) => {
      ctx.store.updateSettings({ accent: normalizeAccent(el.dataset.accent) });
    },
    'pick-custom-accent': (el, ctx) => {
      ctx.store.updateSettings({ accent: normalizeAccent(el.value) });
    },
    'reset-appearance': (el, ctx) => {
      ctx.store.updateSettings({ accent: DEFAULT_ACCENT, appIcon: DEFAULT_ICON });
      toast('Aparência padrão restaurada.');
    },
    'export-json': async (el, ctx) => {
      try {
        const mode = await saveTextFile(`zera-backup-${todayISO()}.json`, ctx.store.exportJSON());
        if (mode === 'downloaded') toast('Backup exportado.');
        else if (mode === 'shared') toast('Backup pronto para salvar ou enviar.');
      } catch (err) {
        toast(`Não foi possível exportar: ${err.message}`, { type: 'error' });
      }
    },
    'export-csv': async (el, ctx) => {
      if (!ctx.state.transactions.length) return toast('Não há lançamentos para exportar.', { type: 'info' });
      try {
        const mode = await saveTextFile(`zera-lancamentos-${todayISO()}.csv`, toCSV(ctx.state.transactions), 'text/csv;charset=utf-8');
        if (mode === 'downloaded') toast('CSV exportado.');
        else if (mode === 'shared') toast('Planilha pronta para salvar ou enviar.');
      } catch (err) {
        toast(`Não foi possível exportar: ${err.message}`, { type: 'error' });
      }
      return undefined;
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
