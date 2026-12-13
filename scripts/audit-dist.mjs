// Audit artefak terbuild dist/ (Pasca-G5 / Pra-Rilis).
// Berjalan dengan Node stdlib saja (tanpa browser/Playwright), juga dipanggil oleh scripts/verify.mjs.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const TEXT_EXTS = new Set(['.html', '.htm', '.js', '.mjs', '.cjs', '.css', '.json', '.xml', '.txt', '.webmanifest']);
const HTML_EXTS = new Set(['.html', '.htm']);
const IGNORED_ORIGINS = new Set(['www.w3.org', 'schema.org', 'ogp.me', 'xmlns.com', 'purl.org', 'localhost', '127.0.0.1']);

const DEFAULT_SECRET_PATTERNS = [
  { name: 'Stripe live/restricted key', re: /\b(?:sk|rk)_live_[0-9a-zA-Z]{16,}\b/g },
  { name: 'Stripe webhook secret', re: /\bwhsec_[0-9a-zA-Z]{16,}\b/g },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: 'GitHub token', re: /\b(?:ghp_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{20,})\b/g },
  { name: 'Slack token', re: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g },
  { name: 'Private key block', re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
  { name: 'Database URI with credentials', re: /\bpostgres(?:ql)?:\/\/[^:\s"'<>]+:[^@\s"'<>]+@[^/\s"'<>]+/gi },
  { name: 'Exposed service role / DB env', re: /\b(?:SUPABASE_SERVICE_ROLE_KEY|DATABASE_URL)\s*[:=]\s*["'][^"']{12,}["']/g },
];

function walkFiles(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

function maskMatch(s) {
  if (s.length <= 12) return `${s.slice(0, 4)}***`;
  return `${s.slice(0, 6)}...${s.slice(-4)}`;
}

export function auditDist(opts = {}) {
  const rootDir = resolve(opts.rootDir ?? process.cwd());
  const distDir = resolve(rootDir, opts.dir ?? opts.distDir ?? 'dist');
  const results = [];
  const record = (check, ok, detail = '') => results.push({ scope: 'dist/', check, ok, detail });

  if (!existsSync(distDir)) {
    record('direktori dist/ tersedia', false, `tidak ditemukan: ${distDir}`);
    return results;
  }

  const allFiles = walkFiles(distDir);
  const mapFiles = [];
  const secretHits = [];
  const isiHits = [];
  const emDashMetaHits = [];
  const insecureHttpHits = [];
  const foundOrigins = new Set();

  const customPatterns = (opts.secretPatterns ?? []).map((p, idx) =>
    p instanceof RegExp ? { name: `Custom secret #${idx + 1}`, re: new RegExp(p.source, p.flags.includes('g') ? p.flags : `${p.flags}g`) }
      : { name: p.name ?? `Custom secret #${idx + 1}`, re: new RegExp(p.re.source ?? p.re, (p.re.flags ?? 'g').includes('g') ? (p.re.flags ?? 'g') : `${p.re.flags ?? ''}g`) }
  );
  const secretPatterns = [...DEFAULT_SECRET_PATTERNS, ...customPatterns];

  for (const full of allFiles) {
    const rel = relative(distDir, full).replace(/\\/g, '/');
    const ext = extname(full).toLowerCase();

    if (ext === '.map') {
      mapFiles.push(rel);
      continue;
    }
    if (!TEXT_EXTS.has(ext)) continue;

    const text = readFileSync(full, 'utf8');

    if (/\/\/[#@]\s*sourceMappingURL=\s*([^\s]+)/.test(text)) {
      mapFiles.push(`${rel} (sourceMappingURL)`);
    }

    for (const pat of secretPatterns) {
      pat.re.lastIndex = 0;
      const m = pat.re.exec(text);
      if (m) secretHits.push(`${rel}: ${pat.name} (${maskMatch(m[0])})`);
    }

    if (HTML_EXTS.has(ext) || ext === '.json' || ext === '.xml') {
      const isi = text.match(/\[ISI(?::[^\]]*)?\]/gi);
      if (isi) isiHits.push(`${rel}: ${[...new Set(isi)].slice(0, 3).join(', ')}`);
    }

    if (HTML_EXTS.has(ext)) {
      const titles = [...text.matchAll(/<title[^>]*>([\s\S]*?)<\/title>/gi)].map((m) => m[1]);
      const metas = [...text.matchAll(/<meta\b[^>]*\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')[^>]*>/gi)].map((m) => m[1] ?? m[2] ?? '');
      const jsonLds = [...text.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]);
      if ([...titles, ...metas, ...jsonLds].some((chunk) => chunk.includes('\u2014'))) {
        emDashMetaHits.push(rel);
      }
    }

    if (HTML_EXTS.has(ext) || ext === '.js' || ext === '.mjs') {
      for (const m of text.matchAll(/\b(https?):\/\/([a-zA-Z0-9.-]+(?::\d+)?)/g)) {
        const scheme = m[1].toLowerCase();
        const host = m[2].toLowerCase().replace(/:\d+$/, '');
        if (IGNORED_ORIGINS.has(host)) continue;
        if (opts.siteOrigin && host === String(opts.siteOrigin).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')) continue;
        foundOrigins.add(host);
        if (scheme === 'http') insecureHttpHits.push(`${rel}: http://${host}`);
      }
    }
  }

  if (!opts.allowSourceMaps) {
    record('tanpa source map (.map / sourceMappingURL) di dist/', mapFiles.length === 0, mapFiles.slice(0, 5).join(', '));
  }
  record('tanpa secret/kredensial di aset dist/', secretHits.length === 0, secretHits.slice(0, 5).join(' | '));
  if (!opts.allowIsi) {
    record('tanpa slot [ISI: ...] lolos ke dist/', isiHits.length === 0, isiHits.slice(0, 5).join(' | '));
  }
  if (opts.failOnEmDashMeta !== false) {
    record('tanpa em dash di <title>, <meta>, dan JSON-LD dist/', emDashMetaHits.length === 0, emDashMetaHits.slice(0, 5).join(', '));
  }
  record('tanpa origin eksternal http:// tidak aman di dist/', insecureHttpHits.length === 0, insecureHttpHits.slice(0, 5).join(', '));

  if (Array.isArray(opts.allowedOrigins)) {
    const allowed = new Set(opts.allowedOrigins.map((h) => String(h).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '')));
    const unexpected = [...foundOrigins].filter((h) => !allowed.has(h));
    record('origin eksternal di dist/ sesuai allowedOrigins', unexpected.length === 0, unexpected.join(', ') || [...foundOrigins].join(', '));
  } else {
    record('inventaris origin eksternal dist/ tercatat', true, [...foundOrigins].join(', ') || 'tidak ada origin eksternal');
  }

  return results;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  const dirArg = process.argv[2] ?? 'dist';
  const rows = auditDist({ dir: dirArg });
  const failed = rows.filter((r) => !r.ok);
  for (const r of rows) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.scope.padEnd(10)} ${r.check}${!r.detail ? '' : `  ->  ${r.detail}`}`);
  process.exit(failed.length ? 1 : 0);
}
