// Pasca-build: frasa pagar generator tidak boleh tercetak di keluaran publik (HTML, feed, sitemap).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

// Frasa pagar dari env GUARD_PHRASES (dipisah koma); kosong = cek dilewati.
// Bawaan: `hiddenPromptPhrases` di site.config.ts.
const fromConfig = (readFileSync('site.config.ts', 'utf8').match(/hiddenPromptPhrases:\s*\[([^\]]*)\]/)?.[1] ?? '').match(/'([^']+)'/g)?.map((w) => w.slice(1, -1)) ?? [];
const words = [...fromConfig, ...(process.env.GUARD_PHRASES ?? '').split(',')].map((w) => w.trim()).filter(Boolean);
const GUARD = words.length ? new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i') : /(?!)/;
const hits = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) { if (name !== 'pagefind' && name !== '_astro') walk(p); continue; }
    if (/\.(html|xml|txt|json)$/.test(name) && GUARD.test(readFileSync(p, 'utf8'))) hits.push(p);
  }
};
walk('dist');
if (hits.length) {
  console.error(`check-public: frasa pagar tercetak di ${hits.length} file, contoh: ${hits.slice(0, 5).join(', ')}`);
  process.exit(1);
}
console.log('check-public: tidak ada frasa pagar di dist/');
