// Verifikasi browser umum (README.md, Verifikasi). Jangan diubah per proyek:
// rute, server, dan skenario diatur di verify.config.mjs.
// Keluar dengan kode 1 bila ada pemeriksaan yang gagal.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { auditDist } from './audit-dist.mjs';

const ROOT = process.cwd();
const config = (await import(pathToFileURL(join(ROOT, 'verify.config.mjs')).href)).default;
// Default 4322, bukan 4321 milik dev server Astro, agar verify menguji hasil build.
const PORT = config.port ?? 4322;
const BASE = `http://127.0.0.1:${PORT}`;
const OUT = join(ROOT, config.outDir ?? 'verify-output');
const VIEWPORTS = config.viewports ?? [
  { name: '1440x900', width: 1440, height: 900 },
  { name: '375x812', width: 375, height: 812 },
];
const EXEMPT = ['.skip', ...(config.exemptTargets ?? [])].join(', ');
mkdirSync(OUT, { recursive: true });

const results = [];
const record = (scope, check, ok, detail = '') => results.push({ scope, check, ok, detail });

if (config.distAudit !== false) {
  const distRows = auditDist({
    rootDir: ROOT,
    dir: config.distAudit?.dir ?? config.scenario?.interactions?.distDir ?? 'dist',
    ...(typeof config.distAudit === 'object' ? config.distAudit : {}),
  });
  results.push(...distRows);
}

// Astro 7 memindahkan CLI ke bin/astro.mjs; versi lama memakai astro.js.
const ASTRO_CLI = ['node_modules/astro/bin/astro.mjs', 'node_modules/astro/astro.js'].map((p) => join(ROOT, p)).find(existsSync) ?? join(ROOT, 'node_modules/astro/astro.js');

async function startServer() {
  // Port yang sudah menjawab berarti ada server lain (mis. dev server): verify akan menguji
  // server yang salah tanpa terasa, jadi berhenti dengan pesan jelas.
  try {
    await fetch(BASE + (config.healthPath ?? '/'));
    throw new Error(`Port ${PORT} sudah dipakai proses lain. Hentikan proses itu atau ganti \`port\` di verify.config.mjs.`);
  } catch (e) {
    if (String(e.message).startsWith('Port ')) throw e;
  }
  const s = config.server ?? { command: process.execPath, args: [ASTRO_CLI, 'preview', '--port', String(PORT), '--host', '127.0.0.1'] };
  const child = spawn(s.command, s.args, { cwd: ROOT, stdio: 'pipe', env: { ...process.env, ...(s.env ?? {}) } });
  for (let i = 0; i < 120; i++) {
    try {
      const r = await fetch(BASE + (config.healthPath ?? '/'));
      if (r.ok) return child;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  child.kill();
  throw new Error('Server tidak menyala di ' + BASE);
}

async function checkPage(browser, route, vp) {
  const scope = `${route.id} @ ${vp.name}`;
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  if (route.storage) await ctx.addInitScript((entries) => { for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, v); }, route.storage);
  if (route.setup) await route.setup(ctx, BASE);
  const page = await ctx.newPage();
  const errors = [];
  const bad = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('response', (r) => {
    if (r.status() >= 400 && !(route.notFound && r.request().resourceType() === 'document')) bad.push(`${r.status()} ${r.url()}`);
  });
  page.on('requestfailed', (r) => bad.push(`gagal ${r.url()}`));

  const res = await page.goto(BASE + route.path, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);

  if (route.notFound) record(scope, 'halaman 404 tampil', res.status() === 404, `status ${res.status()}`);
  // Dokumen 404 memicu satu log "Failed to load resource" dari browser; itu yang diharapkan.
  const realErrors = route.notFound ? errors.filter((e) => !/status of 404/.test(e)) : errors;
  record(scope, 'console/pageerror', realErrors.length === 0, realErrors.join(' | '));
  record(scope, 'aset 4xx/5xx', bad.length === 0, bad.join(' | '));

  const m = await page.evaluate((exempt) => {
    const out = { overflow: document.documentElement.scrollWidth - window.innerWidth, small: [], unlabeled: [], cta: null, emDash: document.body.innerText.includes(String.fromCharCode(0x2014)) };
    const visible = (el) => {
      if (!el) return false;
      const s = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0 && !el.closest('[hidden], dialog:not([open])');
    };
    const name = (el) => (el.getAttribute('aria-label') || el.textContent || el.getAttribute('name') || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
    // Radio/checkbox tersembunyi di dalam label diukur lewat label-nya.
    const target = (el) => (el.matches('input[type=radio], input[type=checkbox]') && el.closest('label') ? el.closest('label') : el);
    for (const el of document.querySelectorAll('button, summary, input, select, textarea, a[href]')) {
      const t = target(el);
      if (!visible(t) || el.matches(exempt)) continue;
      if (el.matches('a') && el.closest('p, li p, pre, td')) continue; // tautan di dalam teks berjalan dikecualikan
      const box = t.getBoundingClientRect();
      if (box.width < 43.5 || box.height < 43.5) out.small.push(`${name(el)} ${Math.round(box.width)}x${Math.round(box.height)}`);
    }
    for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
      const labelled = (el.id && document.querySelector(`label[for="${el.id}"]`)) || el.closest('label') || el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
      if (!labelled) out.unlabeled.push(el.name || el.id || el.type);
    }
    out.ads = [...document.querySelectorAll('[data-ad-slot]')].map((el) => ({ zone: el.dataset.adSlot, h: Math.round(el.getBoundingClientRect().height) }));
    const ctas = [...document.querySelectorAll('[data-primary-cta]')].filter(visible);
    if (ctas[0]) {
      const r = ctas[0].getBoundingClientRect();
      out.cta = { text: ctas[0].textContent.trim(), top: Math.round(r.top), bottom: Math.round(r.bottom), inside: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth };
    }
    return out;
  }, EXEMPT);

  record(scope, 'tanpa overflow horizontal', m.overflow <= 0, `selisih ${m.overflow}px`);
  record(scope, 'target sentuh >= 44px', m.small.length === 0, m.small.join(', '));
  record(scope, 'input berlabel', m.unlabeled.length === 0, m.unlabeled.join(', '));
  record(scope, 'tanpa em dash di teks tampil', !m.emDash);
  if (m.ads.length) {
    const thin = m.ads.filter((a) => a.h < 90);
    record(scope, 'slot iklan memesan ruang', thin.length === 0, m.ads.map((a) => `${a.zone}:${a.h}px`).join(', '));
  } else if (route.ad) {
    record(scope, 'slot iklan memesan ruang', false, 'tidak ada [data-ad-slot]');
  }
  if (route.cta) record(scope, 'CTA utama utuh di layar awal', !!m.cta?.inside, m.cta ? `${m.cta.text} [${m.cta.top}-${m.cta.bottom}]` : 'tidak ada [data-primary-cta]');

  await page.screenshot({ path: join(OUT, `${route.id}-${vp.name}-awal.png`) });
  await page.screenshot({ path: join(OUT, `${route.id}-${vp.name}-penuh.png`), fullPage: true });
  await ctx.close();
}

const server = await startServer();
const browser = await chromium.launch();
try {
  // `scenarios` berisi nama file di scripts/scenarios/; `type` lama tetap didukung.
  const names = config.scenarios ?? (config.type ? [config.type] : []);
  const scenarios = [];
  for (const n of names) scenarios.push([n, (await import(pathToFileURL(join(ROOT, 'scripts/scenarios', `${n}.mjs`)).href)).default]);
  for (const vp of VIEWPORTS) {
    for (const route of config.routes) await checkPage(browser, route, vp);
    for (const [name, run] of scenarios) {
      const scope = `skenario ${name} @ ${vp.name}`;
      try {
        await run({ browser, base: BASE, vp, outDir: OUT, options: config.scenario ?? {}, record: (check, ok, detail) => record(scope, check, ok, detail) });
      } catch (e) {
        record(scope, 'skenario selesai tanpa exception', false, String(e).slice(0, 300));
      }
    }
  }
} finally {
  await browser.close();
  server.kill();
}

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.scope.padEnd(36)} ${r.check}${r.ok || !r.detail ? '' : `  ->  ${r.detail}`}`);
console.log(`\n${results.length - failed.length}/${results.length} pemeriksaan lulus. Screenshot: ${config.outDir ?? 'verify-output'}/`);
process.exit(failed.length ? 1 : 0);
