// Budget muat pertama (README.md). Gagal bila home > 260 KB atau detail > 200 KB pada 375px.
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const PORT = 4395;
const BASE = `http://127.0.0.1:${PORT}`;
const BUDGET = { '/': 260 * 1024, '/wall/sp-soft-002/': 200 * 1024 };
const CLI = ['node_modules/astro/bin/astro.mjs', 'node_modules/astro/astro.js'].map((p) => join(process.cwd(), p)).find(existsSync);

// VERIFY_STATIC=1: server statis sendiri, untuk saat `astro preview` proyek ini sedang dipakai sesi lain.
const serverArgs = process.env.VERIFY_STATIC ? ['scripts/qa/static-server.mjs', 'dist', String(PORT)] : [CLI, 'preview', '--port', String(PORT), '--host', '127.0.0.1'];
const server = spawn(process.execPath, serverArgs, { stdio: 'ignore' });
const stop = () => server.kill();
for (let i = 0; i < 120; i++) {
  try { await fetch(BASE + '/'); break; } catch { await new Promise((r) => setTimeout(r, 250)); }
}

let failed = false;
const browser = await chromium.launch();
for (const [path, budget] of Object.entries(BUDGET)) {
  const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
  let bytes = 0;
  page.on('response', async (r) => {
    const type = r.request().resourceType();
    if (!['document', 'style', 'font', 'image', 'script'].includes(type)) return;
    const len = Number(r.headers()['content-length'] || 0);
    bytes += len || (await r.body().catch(() => Buffer.alloc(0))).length;
  });
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
  await page.evaluate(() => Promise.all([...document.images].filter((i) => i.loading !== 'lazy').map((i) => i.decode().catch(() => {}))));
  const kb = Math.round(bytes / 1024);
  const ok = bytes <= budget;
  if (!ok) failed = true;
  console.log(`${ok ? 'PASS' : 'FAIL'}  muat pertama ${path} ${kb} KB (budget ${Math.round(budget / 1024)} KB)`);
  await page.close();
}
await browser.close();
stop();
process.exit(failed ? 1 : 0);
