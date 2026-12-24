/**
 * Exibe a Chave de Recuperação pessoal uma única vez após criar conta,
 * redefinir a senha ou regenerar a chave em Configurações.
 */
import { escapeHtml } from '../utils.js';
import { icon } from './icons.js';
import { openModal } from './modal.js';
import { toast } from './toast.js';

export function showRecoveryKeyModal(
  recoveryKey,
  {
    title = 'Guarde sua chave de recuperação',
    subtitle = 'Ela é a única forma de redefinir sua senha caso você a esqueça.',
    onClose = null,
  } = {},
) {
  if (!recoveryKey) return;
  const { form } = openModal({
    title,
    subtitle,
    submitLabel: 'Já anotei a chave',
    body: `
      <div class="callout callout--warn">
        ${icon('alert')}
        <span>Esta chave aparece apenas agora e não pode ser exibida novamente.</span>
      </div>
      <div class="recovery-key-box">
        <code id="recovery-key-value">${escapeHtml(recoveryKey)}</code>
        <button type="button" class="btn btn--soft btn--sm" data-copy-recovery>
          ${icon('file')}<span>Copiar</span>
        </button>
      </div>`,
    onOpen: (form) => {
      form.querySelector('[data-close]')?.remove();
      const cancelBtn = form.querySelector('.modal__footer .btn--ghost');
      if (cancelBtn) cancelBtn.remove();
      form.querySelector('[data-copy-recovery]')?.addEventListener('click', async () => {
        try {
          await navigator.clipboard.writeText(recoveryKey);
          toast('Chave de recuperação copiada!');
        } catch {
          toast('Selecione e copie a chave manualmente.', { type: 'info' });
        }
      });
    },
    onSubmit: () => {},
  });
  if (typeof onClose === 'function') {
    form.closest('dialog')?.addEventListener('close', () => onClose(), { once: true });
  }
}
