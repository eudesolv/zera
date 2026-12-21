/**
 * Aplica a aparência personalizada (cor de destaque + ícone do app) na interface:
 * variáveis CSS, favicon da aba, logos da barra lateral/topo e login, e — no APK
 * Android — o ícone da tela inicial.
 */
import {
  accentCssVars, appIconSvg, iconGlyphSvg, normalizeAccent, normalizeIcon,
} from '../config/appearance.js';
import { syncLauncherIcon } from '../platform.js';

/** Cache local usado para pintar a cor certa antes do JS carregar (ver index.html). */
export const APPEARANCE_CACHE_KEY = 'zera:appearance';

export function cachedAppearance() {
  try {
    const parsed = JSON.parse(localStorage.getItem(APPEARANCE_CACHE_KEY));
    return parsed?.v === 2 ? parsed : {};
  } catch {
    return {};
  }
}

/** SVG do glifo do logo (herda a cor do contêiner). */
export const logoSvg = (iconId = cachedAppearance().appIcon) => iconGlyphSvg(normalizeIcon(iconId), { strokeWidth: 2.2 });

let lastKey = '';

/** Aplica a aparência; retorna `true` se algo mudou. */
export function applyAppearance({ accent, appIcon } = {}) {
  const a = normalizeAccent(accent);
  const ic = normalizeIcon(appIcon);
  const key = `${a}|${ic}`;
  if (key === lastKey) return false;
  lastKey = key;

  const root = document.documentElement;
  const vars = accentCssVars(a);
  Object.entries(vars).forEach(([k, v]) => root.style.setProperty(k, v));

  const favicon = `data:image/svg+xml,${encodeURIComponent(appIconSvg(ic, a))}`;
  document.querySelectorAll('link[rel="icon"]').forEach((l) => {
    l.setAttribute('href', favicon);
    l.setAttribute('type', 'image/svg+xml');
  });
  document.querySelectorAll('[data-app-logo]').forEach((el) => {
    el.innerHTML = logoSvg(ic);
  });

  try {
    localStorage.setItem(APPEARANCE_CACHE_KEY, JSON.stringify({ v: 2, accent: a, appIcon: ic, vars, favicon }));
  } catch { /* armazenamento cheio/indisponível */ }

  syncLauncherIcon(ic, a);
  return true;
}
