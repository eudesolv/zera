/**
 * Gera os ícones do launcher Android (um para cada combinação ícone × cor)
 * a partir da mesma configuração usada no app web (`src/js/config/appearance.js`),
 * e atualiza os `<activity-alias>` do AndroidManifest.xml.
 *
 * O usuário escolhe o ícone/cor em Configurações → Aparência, e o plugin nativo
 * `AppIcon` (AppIconPlugin.java) ativa o alias correspondente.
 *
 * Uso: node scripts/android-icons.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ACCENTS, APP_ICONS, DEFAULT_ACCENT, DEFAULT_ICON, androidAliasName,
} from '../src/js/config/appearance.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const RES = path.join(ROOT, 'android', 'app', 'src', 'main', 'res');
const MANIFEST = path.join(ROOT, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
const START = '<!-- ZERA_ICON_ALIASES:START (gerado por scripts/android-icons.mjs) -->';
const END = '<!-- ZERA_ICON_ALIASES:END -->';
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';

// Glifo 24×24 centralizado no canvas 108×108 do ícone adaptativo, dentro da zona segura (66dp).
const SCALE = 1.9;
const OFFSET = Number(((108 - 24 * SCALE) / 2).toFixed(2));

const foreground = (ic) => `<?xml version="1.0" encoding="utf-8"?>
<vector ${NS}
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="108"
    android:viewportHeight="108">
    <group
        android:translateX="${OFFSET}"
        android:translateY="${OFFSET}"
        android:scaleX="${SCALE}"
        android:scaleY="${SCALE}">
${ic.paths.map((d) => `        <path
            android:pathData="${d}"
            android:fillColor="#00000000"
            android:strokeColor="#FFFFFF"
            android:strokeWidth="2.4"
            android:strokeLineCap="round"
            android:strokeLineJoin="round" />`).join('\n')}
    </group>
</vector>
`;

const background = (a) => `<?xml version="1.0" encoding="utf-8"?>
<shape ${NS} android:shape="rectangle">
    <gradient
        android:type="linear"
        android:angle="315"
        android:startColor="${a.grad[0]}"
        android:centerColor="${a.grad[1]}"
        android:endColor="${a.grad[2]}" />
</shape>
`;

const adaptive = (ic, a) => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon ${NS}>
    <background android:drawable="@drawable/zbg_${a.id}" />
    <foreground android:drawable="@drawable/zfg_${ic.id}" />
    <monochrome android:drawable="@drawable/zfg_${ic.id}" />
</adaptive-icon>
`;

const splash = () => {
  const a = ACCENTS.find((x) => x.id === DEFAULT_ACCENT);
  return `<?xml version="1.0" encoding="utf-8"?>
<layer-list ${NS}>
    <item>
        <color android:color="#0b0d17" />
    </item>
    <item android:gravity="center" android:width="104dp" android:height="104dp">
        <shape android:shape="rectangle">
            <corners android:radius="30dp" />
            <gradient android:type="linear" android:angle="315" android:startColor="${a.grad[0]}" android:centerColor="${a.grad[1]}" android:endColor="${a.grad[2]}" />
        </shape>
    </item>
    <item android:gravity="center" android:width="104dp" android:height="104dp" android:drawable="@drawable/zfg_${DEFAULT_ICON}" />
</layer-list>
`;
};

async function write(rel, content) {
  const file = path.join(RES, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, content, 'utf8');
}

// limpa ícones gerados anteriormente
for (const dir of ['drawable', 'mipmap-anydpi-v26']) {
  const full = path.join(RES, dir);
  const files = await fs.readdir(full).catch(() => []);
  await Promise.all(files.filter((f) => /^z(fg|bg|ic)_/.test(f)).map((f) => fs.rm(path.join(full, f))));
}

for (const ic of APP_ICONS) await write(`drawable/zfg_${ic.id}.xml`, foreground(ic));
for (const a of ACCENTS) await write(`drawable/zbg_${a.id}.xml`, background(a));
for (const ic of APP_ICONS) {
  for (const a of ACCENTS) await write(`mipmap-anydpi-v26/zic_${ic.id}_${a.id}.xml`, adaptive(ic, a));
}
await write('drawable/splash.xml', splash());

// activity-alias: um por combinação; apenas o padrão começa habilitado
const defaultAlias = androidAliasName(DEFAULT_ICON, DEFAULT_ACCENT);
const aliases = APP_ICONS.flatMap((ic) => ACCENTS.map((a) => {
  const name = androidAliasName(ic.id, a.id);
  return `        <activity-alias
            android:name=".${name}"
            android:targetActivity=".MainActivity"
            android:label="@string/app_name"
            android:icon="@mipmap/zic_${ic.id}_${a.id}"
            android:roundIcon="@mipmap/zic_${ic.id}_${a.id}"
            android:enabled="${name === defaultAlias}"
            android:exported="true">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity-alias>`;
}));

let manifest = await fs.readFile(MANIFEST, 'utf8');
const block = `${START}\n${aliases.join('\n')}\n        ${END}`;
const re = new RegExp(`${START.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\s\\S]*?${END}`);
if (!re.test(manifest)) throw new Error('Marcadores ZERA_ICON_ALIASES não encontrados no AndroidManifest.xml');
manifest = manifest.replace(re, block);
await fs.writeFile(MANIFEST, manifest, 'utf8');

console.log(`[android-icons] ${APP_ICONS.length} ícones × ${ACCENTS.length} cores = ${aliases.length} variações geradas (padrão: ${defaultAlias}).`);
