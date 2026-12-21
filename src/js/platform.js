/**
 * Integração com a plataforma nativa (APK Android via Capacitor).
 *
 * No navegador todas as funções têm um comportamento web equivalente, então o
 * mesmo código roda na versão web e no app Android sem bundler.
 * No Android, o Capacitor injeta `window.Capacitor.Plugins` com os plugins nativos.
 */
import { ACCENTS, APP_ICONS, androidAliasName } from './config/appearance.js';

const cap = () => globalThis.Capacitor;
const plugin = (name) => cap()?.Plugins?.[name];

export const isNativeApp = () => Boolean(cap()?.isNativePlatform?.());
export const platformName = () => (isNativeApp() ? cap().getPlatform() : 'web');

/* ------------------------------------------------------------------ */
/* Exportação de arquivos                                              */
/* ------------------------------------------------------------------ */

function webDownload(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Salva/compartilha um arquivo de texto.
 * - Web: download direto pelo navegador.
 * - Android: grava no cache do app e abre a folha de compartilhamento
 *   (salvar no Drive, Arquivos, enviar pelo WhatsApp, e-mail...).
 * @returns {Promise<'downloaded'|'shared'|'cancelled'>}
 */
export async function saveTextFile(filename, content, type = 'application/json') {
  const Filesystem = plugin('Filesystem');
  const Share = plugin('Share');
  if (!isNativeApp() || !Filesystem || !Share) {
    webDownload(filename, content, type);
    return 'downloaded';
  }
  const { uri } = await Filesystem.writeFile({
    path: filename,
    data: content,
    directory: 'CACHE',
    encoding: 'utf8',
  });
  try {
    await Share.share({ title: filename, files: [uri], dialogTitle: 'Salvar ou enviar arquivo' });
    return 'shared';
  } catch (err) {
    if (/cancel/i.test(String(err?.message ?? err))) return 'cancelled';
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* Barras do sistema e ícone do app                                    */
/* ------------------------------------------------------------------ */

let lastBarsStyle = null;
/** Ajusta a cor dos ícones da barra de status conforme o tema. */
export function syncSystemBars(theme) {
  const SystemBars = plugin('SystemBars');
  if (!isNativeApp() || !SystemBars) return;
  // "DARK" = conteúdo claro para fundos escuros (padrão Capacitor)
  const style = theme === 'dark' ? 'DARK' : 'LIGHT';
  if (style === lastBarsStyle) return;
  lastBarsStyle = style;
  SystemBars.setStyle({ style }).catch(() => {});
}

const ALL_ALIASES = APP_ICONS.flatMap((ic) => ACCENTS.map((a) => androidAliasName(ic.id, a.id)));
let lastAlias = null;

/** Disponível apenas no APK: troca o ícone do app na tela inicial do Android. */
export const canChangeLauncherIcon = () => isNativeApp() && Boolean(plugin('AppIcon'));

/**
 * Pede ao Android para usar o ícone (glifo + cor) escolhido na tela inicial.
 * A troca é aplicada quando o app vai para segundo plano.
 */
export async function syncLauncherIcon(iconId, accentValue) {
  if (!canChangeLauncherIcon()) return null;
  const alias = androidAliasName(iconId, accentValue);
  if (alias === lastAlias) return null;
  lastAlias = alias;
  try {
    return await plugin('AppIcon').setIcon({ alias, all: ALL_ALIASES });
  } catch (err) {
    console.warn('[Zera] Não foi possível trocar o ícone do app:', err);
    lastAlias = null;
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Proteção contra captura de tela (FLAG_SECURE no Android)           */
/* ------------------------------------------------------------------ */

let lastAllowScreenshots = null;

/** Disponível apenas no APK: controla se o Android permite tirar prints. */
export const canControlScreenshots = () => isNativeApp() && Boolean(plugin('ScreenSecurity'));

/** Aplica ou remove FLAG_SECURE na janela do Android conforme permissão do usuário. */
export async function syncScreenSecurity(allowScreenshots) {
  if (!canControlScreenshots()) return null;
  const allow = Boolean(allowScreenshots);
  if (allow === lastAllowScreenshots) return null;
  lastAllowScreenshots = allow;
  try {
    return await plugin('ScreenSecurity').setAllowScreenshots({ allow });
  } catch (err) {
    console.warn('[Zera] Não foi possível atualizar proteção de tela:', err);
    lastAllowScreenshots = null;
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* Botão "Voltar" do Android                                           */
/* ------------------------------------------------------------------ */

/**
 * Registra o comportamento do botão/gesto Voltar:
 * fecha janelas abertas → volta para a tela inicial → minimiza o app.
 */
export function setupBackButton() {
  const App = plugin('App');
  if (!isNativeApp() || !App) return;
  App.addListener('backButton', () => {
    const openDialog = [...document.querySelectorAll('dialog[open]')].pop();
    if (openDialog) {
      // dispara o mesmo evento da tecla Esc (o modal anima e se remove)
      const handled = !openDialog.dispatchEvent(new Event('cancel', { cancelable: true }));
      if (!handled) openDialog.close();
      return;
    }
    const route = window.location.hash.replace(/^#/, '') || '/';
    if (route !== '/') {
      window.location.hash = '#/';
      return;
    }
    (App.minimizeApp ?? App.exitApp)?.call(App);
  });
}
