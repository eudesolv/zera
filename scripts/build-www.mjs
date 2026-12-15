/**
 * Copia os arquivos estáticos do app web (index.html, src/, assets/) para `www/`,
 * pasta usada pelo Capacitor para empacotar o APK Android.
 *
 * Uso: node scripts/build-www.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'www');
const ENTRIES = ['index.html', 'src', 'assets'];

await fs.rm(OUT, { recursive: true, force: true });
await fs.mkdir(OUT, { recursive: true });

for (const entry of ENTRIES) {
  await fs.cp(path.join(ROOT, entry), path.join(OUT, entry), { recursive: true });
}

console.log(`[build-www] Arquivos web copiados para ${path.relative(ROOT, OUT)}/`);
