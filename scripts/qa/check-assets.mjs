// Prebuild: frontmatter harus cocok dengan file nyata, dan gambarnya portrait 9:16.
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const DIR = 'src/content/wall';
const problems = [];

function webpSize(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const fmt = buf.toString('ascii', 12, 16);
  if (fmt === 'VP8X') return { w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
  if (fmt === 'VP8 ') return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (fmt === 'VP8L') {
    const b = buf.readUInt32LE(21);
    return { w: 1 + (b & 0x3fff), h: 1 + ((b >> 14) & 0x3fff) };
  }
  return null;
}

if (!existsSync(DIR)) { console.log('check-assets: tidak ada konten'); process.exit(0); }
const files = readdirSync(DIR).filter((f) => f.endsWith('.yaml'));
for (const f of files) {
  const slug = f.slice(0, -5);
  const text = readFileSync(join(DIR, f), 'utf8');
  const get = (k) => (text.match(new RegExp(`^${k}:\\s*(.+)$`, 'm')) ?? [])[1]?.trim().replace(/^["']|["']$/g, '');
  const img = join(DIR, `${slug}.webp`);
  if (!existsSync(img)) { problems.push(`${f}: gambar ${slug}.webp tidak ada`); continue; }
  const bytes = statSync(img).size;
  const declared = Number(get('bytes'));
  if (!declared) problems.push(`${f}: bytes kosong`);
  else if (Math.abs(bytes - declared) > 1) problems.push(`${f}: bytes ${declared} != file ${bytes}`);
  for (const k of ['cover', 'width', 'height', 'prompt', 'alt', 'palette']) if (!get(k)) problems.push(`${f}: ${k} kosong`);
  const dim = webpSize(readFileSync(img));
  if (!dim) problems.push(`${f}: webp tidak terbaca`);
  else {
    if (String(dim.w) !== get('width') || String(dim.h) !== get('height')) {
      problems.push(`${f}: dim frontmatter ${get('width')}x${get('height')} != file ${dim.w}x${dim.h}`);
    }
    const ratio = dim.w / dim.h;
    if (Math.abs(ratio - 9 / 16) > 0.01) problems.push(`${f}: rasio ${ratio.toFixed(3)} bukan 9:16`);
    if (dim.w < 864) problems.push(`${f}: lebar ${dim.w} < 864`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`check-assets: ${files.length} entri cocok`);
