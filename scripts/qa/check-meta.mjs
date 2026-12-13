// Prebuild: kontrak metadata (README.md, Konten). Build berhenti bila judul atau alt kembar, tag bukan 3-5 kata tunggal,
// nilai featured ganda atau di luar 1-12, atau teks publik memuat frasa pagar teknis.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import YAML from 'yaml';

const DIR = 'src/content/wall';
// Frasa pagar generator (mis. instruksi negatif di prompt) yang tidak boleh bocor ke judul, alt, atau tag.
// Isi dari env GUARD_PHRASES (dipisah koma); kosong = cek dilewati.
// Bawaan: `hiddenPromptPhrases` di site.config.ts.
const fromConfig = (readFileSync('site.config.ts', 'utf8').match(/hiddenPromptPhrases:\s*\[([^\]]*)\]/)?.[1] ?? '').match(/'([^']+)'/g)?.map((w) => w.slice(1, -1)) ?? [];
const words = [...fromConfig, ...(process.env.GUARD_PHRASES ?? '').split(',')].map((w) => w.trim()).filter(Boolean);
const GUARD = words.length ? new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i') : /(?!)/;
// Tag yang dilarang (mis. pecahan frasa prompt). Isi dari env BANNED_TAGS (dipisah koma); kosong = tidak ada.
const JUNK_TAGS = new Set((process.env.BANNED_TAGS ?? '').split(',').map((w) => w.trim()).filter(Boolean));
const items = readdirSync(DIR).filter((f) => f.endsWith('.yaml')).map((f) => ({ id: f.slice(0, -5), ...YAML.parse(readFileSync(join(DIR, f), 'utf8')) }));
const problems = [];

const dupes = (key) => {
  const seen = new Map();
  for (const it of items) seen.set(it[key], [...(seen.get(it[key]) ?? []), it.id]);
  for (const [v, ids] of seen) if (ids.length > 1) problems.push(`${key} kembar di ${ids.length} file: "${String(v).slice(0, 60)}" (${ids.slice(0, 4).join(', ')}${ids.length > 4 ? ', ...' : ''})`);
};
dupes('title');
dupes('alt');

for (const it of items) {
  const tags = it.tags ?? [];
  if (tags.length < 3 || tags.length > 5) problems.push(`${it.id}: ${tags.length} tag, wajib 3-5`);
  for (const t of tags) if (!/^[a-z0-9]+$/.test(t)) problems.push(`${it.id}: tag "${t}" bukan satu kata huruf kecil`);
  for (const k of ['title', 'alt']) if (GUARD.test(String(it[k]))) problems.push(`${it.id}: ${k} memuat frasa pagar`);
  if (tags.some((t) => GUARD.test(t))) problems.push(`${it.id}: tag memuat frasa pagar`);
  const junk = tags.filter((t) => JUNK_TAGS.has(t));
  if (junk.length) problems.push(`${it.id}: tag dilarang BANNED_TAGS (${junk.join(', ')})`);
}

const featured = items.filter((it) => it.featured !== undefined).map((it) => it.featured).sort((a, b) => a - b);
if (featured.some((f, i) => !Number.isInteger(f) || f < 1 || f > 12 || f === featured[i - 1])) problems.push(`featured wajib bilangan bulat 1..12 tanpa ganda, sekarang: [${featured.join(', ')}]`);

if (problems.length) {
  console.error(`check-meta: ${problems.length} masalah di ${items.length} file`);
  for (const p of problems.slice(0, 40)) console.error(`  - ${p}`);
  if (problems.length > 40) console.error(`  ... dan ${problems.length - 40} lagi`);
  process.exit(1);
}
console.log(`check-meta: ${items.length} file lolos`);
