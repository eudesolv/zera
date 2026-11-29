/**
 * Helpers para montar campos de formulário em HTML.
 */
import { escapeHtml } from '../utils.js';

let seq = 0;

/**
 * @param {object} f
 * @param {string} f.label
 * @param {string} f.name
 * @param {'text'|'number'|'date'|'month'|'money'|'select'|'textarea'|'checkbox'} [f.type]
 * @param {string|number|boolean} [f.value]
 * @param {{value:string,label:string}[]} [f.options]   (para select)
 * @param {string} [f.hint]
 * @param {string} [f.attrs]   atributos HTML extras
 * @param {string} [f.className]
 */
export function field({ label, name, type = 'text', value = '', options = [], hint = '', attrs = '', className = '' }) {
  const id = `f-${name}-${(seq += 1)}`;
  const v = escapeHtml(value ?? '');
  let control;

  switch (type) {
    case 'select':
      control = `<select id="${id}" name="${name}" class="input" ${attrs}>${options
        .map((o) => `<option value="${escapeHtml(o.value)}" ${String(o.value) === String(value) ? 'selected' : ''}>${escapeHtml(o.label)}</option>`)
        .join('')}</select>`;
      break;
    case 'textarea':
      control = `<textarea id="${id}" name="${name}" class="input" rows="2" ${attrs}>${v}</textarea>`;
      break;
    case 'checkbox':
      return `
        <label class="check ${className}" for="${id}">
          <input type="checkbox" id="${id}" name="${name}" ${value ? 'checked' : ''} ${attrs}>
          <span class="check__box"></span>
          <span class="check__label">${escapeHtml(label)}${hint ? `<small>${escapeHtml(hint)}</small>` : ''}</span>
        </label>`;
    case 'money':
      control = `<div class="input-money"><span>R$</span><input id="${id}" name="${name}" class="input" type="text" inputmode="numeric" data-money-mask placeholder="0,00" value="${v}" autocomplete="off" ${attrs}></div>`;
      break;
    default:
      control = `<input id="${id}" name="${name}" class="input" type="${type}" value="${v}" autocomplete="off" ${attrs}>`;
  }

  return `
    <div class="field ${className}">
      <label for="${id}" class="field__label">${escapeHtml(label)}</label>
      ${control}
      ${hint ? `<small class="field__hint">${hint}</small>` : ''}
    </div>`;
}

/** Controle segmentado (radio) — ex.: Entrada / Saída. */
export function segmented({ name, value, options, className = '' }) {
  return `
    <div class="segmented ${className}" role="radiogroup">
      ${options.map((o) => `
        <label class="segmented__item ${o.className ?? ''}">
          <input type="radio" name="${name}" value="${escapeHtml(o.value)}" ${o.value === value ? 'checked' : ''}>
          <span>${o.icon ?? ''}${escapeHtml(o.label)}</span>
        </label>`).join('')}
    </div>`;
}

export const row = (...fields) => `<div class="form-row">${fields.join('')}</div>`;
