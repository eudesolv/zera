/**
 * Janelas modais baseadas no elemento nativo <dialog>.
 */
import { escapeHtml, maskMoneyInput } from '../utils.js';
import { icon } from './icons.js';

/**
 * Abre um modal com formulário.
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.body          HTML dos campos do formulário
 * @param {string} [opts.submitLabel]
 * @param {boolean} [opts.danger]
 * @param {(data: Record<string,string>, form: HTMLFormElement) => (void|false|string)} opts.onSubmit
 *        Retorne `false` ou uma mensagem de erro (string) para manter o modal aberto.
 * @param {(form: HTMLFormElement) => void} [opts.onOpen]  Para ligar eventos extras.
 */
export function openModal({ title, subtitle = '', body, submitLabel = 'Salvar', danger = false, onSubmit, onOpen }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'modal';
  dialog.innerHTML = `
    <form class="modal__card" method="dialog" novalidate>
      <header class="modal__header">
        <div>
          <h2 class="modal__title">${escapeHtml(title)}</h2>
          ${subtitle ? `<p class="modal__subtitle">${escapeHtml(subtitle)}</p>` : ''}
        </div>
        <button type="button" class="icon-btn" data-close aria-label="Fechar">${icon('x')}</button>
      </header>
      <div class="modal__body">${body}</div>
      <p class="form-error" role="alert" hidden></p>
      <footer class="modal__footer">
        <button type="button" class="btn btn--ghost" data-close>Cancelar</button>
        <button type="submit" class="btn ${danger ? 'btn--danger' : 'btn--primary'}">${escapeHtml(submitLabel)}</button>
      </footer>
    </form>`;

  const form = dialog.querySelector('form');
  const errorEl = dialog.querySelector('.form-error');

  const close = () => {
    dialog.classList.add('is-closing');
    setTimeout(() => {
      dialog.close();
      dialog.remove();
    }, 160);
  };

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('[data-close]')) close();
  });
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });

  // Formata automaticamente campos monetários (pontos de milhar e vírgula de centavos) antes dos listeners do form
  form.addEventListener('input', (e) => {
    const target = e.target;
    if (target.matches?.('[data-money-mask]')) {
      const formatted = maskMoneyInput(target.value);
      if (target.value !== formatted) {
        target.value = formatted;
        const end = formatted.length;
        try { target.setSelectionRange(end, end); } catch { /* ignora */ }
      }
    }
  }, true);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    form.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
      data[cb.name] = cb.checked;
    });
    let result;
    try {
      result = onSubmit?.(data, form);
    } catch (err) {
      result = err.message;
    }
    if (result === false) return;
    if (typeof result === 'string') {
      errorEl.textContent = result;
      errorEl.hidden = false;
      return;
    }
    close();
  });

  document.body.append(dialog);
  onOpen?.(form);
  dialog.showModal();
  form.querySelector('[autofocus]')?.focus();
  return { close, form };
}

/** Diálogo de confirmação. Resolve `true` se o usuário confirmar. */
export function confirmDialog({ title, message, confirmLabel = 'Confirmar', danger = true }) {
  return new Promise((resolve) => {
    let confirmed = false;
    const { form } = openModal({
      title,
      body: `<p class="modal__message">${escapeHtml(message)}</p>`,
      submitLabel: confirmLabel,
      danger,
      onSubmit: () => {
        confirmed = true;
      },
    });
    form.closest('dialog').addEventListener('close', () => resolve(confirmed));
  });
}
