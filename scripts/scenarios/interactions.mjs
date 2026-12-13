// Skenario Interaction & Chaos Check (website-interactivity-catalog.md bagian 6).
// Setiap blok opsional; isi lewat verify.config.mjs > scenario.interactions.
//
// focusPaths:   ['/', ...]                      1. setiap tab stop punya indikator fokus yang terlihat
// keyboard:     [{ id, path, keys: [...], expect: async (page) => boolean }]   1. alur utama hanya dengan keyboard
// doubleClick:  [{ id, path, selector, read: async (page) => number, delta: 1 }]  2. klik ganda tidak menggandakan data
// inputs:       [{ path, selector, submit?, values? }]   3. input ekstrem menghasilkan pesan, bukan error
// corrupt:      [{ path, storageKey?, query? }]          4. state rusak dipulihkan tanpa console error
// reducedMotionPaths: ['/', ...]                5. dengan reduced motion tidak ada yang bergerak atau tersembunyi
// perf:         [{ id, path, action: async (page) => {} }]  6. CLS < 0,1 dan tanpa long task > 200 ms saat aksi
// jsBudgetKB:   65, jsPaths: ['/', ...]          7. JS gzip per rute dari dist/ dalam anggaran
// lazyAssets:   [{ path, pattern }]              7. aset berat tidak di-request sebelum diklik

import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';

const EXTREME = ['', '0', '-1', '99999999999', 'x'.repeat(500), '<script>alert(1)</script>', '😀 ünïcödé'];

export default async function interactions({ browser, base, vp, options, record }) {
  const o = options.interactions ?? {};
  const newPage = async (extra = {}) => {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, ...extra });
    const page = await ctx.newPage();
    const errors = [];
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
    page.on('pageerror', (e) => errors.push(String(e)));
    return { ctx, page, errors };
  };

  // 1a. Indikator fokus terlihat di setiap tab stop. Gaya elemen dan 3 induknya saat fokus
  // dibandingkan dengan saat fokus sudah pindah, sehingga indikator di induk (:has/:focus-within) ikut terhitung.
  for (const path of o.focusPaths ?? []) {
    const { ctx, page } = await newPage();
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      const chain = (el) => { const out = []; for (let n = el, i = 0; n && i < 4; n = n.parentElement, i++) out.push(n); return out; };
      const snap = (el) => chain(el).map((n) => { const s = getComputedStyle(n); return [s.outlineStyle, s.outlineWidth, s.outlineColor, s.boxShadow, s.borderColor, s.backgroundColor, s.textDecorationLine].join('|'); }).join('#');
      window.__focus = { prev: null, missing: [], snap };
    });
    for (let i = 0; i <= (o.maxTabs ?? 30); i++) {
      await page.keyboard.press('Tab');
      const done = await page.evaluate(() => {
        const f = window.__focus;
        const el = document.activeElement;
        if (f.prev) {
          const unfocused = f.snap(f.prev.el);
          if (unfocused === f.prev.focused) f.missing.push(f.prev.label);
        }
        if (!el || el === document.body) return true;
        f.prev = { el, focused: f.snap(el), label: (el.getAttribute('aria-label') || el.textContent || el.tagName).trim().replace(/\s+/g, ' ').slice(0, 30) };
        return false;
      });
      if (done) break;
    }
    const missing = await page.evaluate(() => window.__focus.missing);
    record(`1. Fokus terlihat di setiap tab stop ${path}`, missing.length === 0, missing.join(', '));
    await ctx.close();
  }

  // 1b. Alur utama hanya dengan keyboard.
  for (const f of o.keyboard ?? []) {
    const { ctx, page, errors } = await newPage();
    await page.goto(base + f.path, { waitUntil: 'networkidle' });
    for (const k of f.keys) await page.keyboard.press(k);
    const ok = await f.expect(page);
    record(`1. Alur keyboard: ${f.id}`, ok && errors.length === 0, errors.join(' | '));
    await ctx.close();
  }

  // 2. Klik ganda cepat tidak menggandakan data.
  for (const d of o.doubleClick ?? []) {
    const { ctx, page } = await newPage();
    await page.goto(base + d.path, { waitUntil: 'networkidle' });
    const before = await d.read(page);
    await page.locator(d.selector).first().dblclick({ delay: 20 });
    await page.waitForTimeout(300);
    const after = await d.read(page);
    const expected = d.delta ?? 1;
    record(`2. Klik ganda: ${d.id}`, after - before <= expected, `${before} -> ${after}, maksimal +${expected}`);
    await ctx.close();
  }

  // 3. Input ekstrem.
  for (const inp of o.inputs ?? []) {
    const { ctx, page, errors } = await newPage();
    await page.goto(base + inp.path, { waitUntil: 'networkidle' });
    const bad = [];
    for (const v of inp.values ?? EXTREME) {
      const field = page.locator(inp.selector).first();
      await field.fill('');
      await field.fill(v).catch(() => {});
      if (inp.submit) await page.locator(inp.submit).first().click().catch(() => {});
      await page.waitForTimeout(100);
      const text = await page.evaluate(() => document.body.innerText);
      if (/\bNaN\b|\bundefined\b|\[object Object\]/.test(text)) bad.push(`"${v.slice(0, 12)}" menampilkan NaN/undefined`);
    }
    record(`3. Input ekstrem ${inp.path} ${inp.selector}`, bad.length === 0 && errors.length === 0, [...bad, ...errors].join(' | '));
    await ctx.close();
  }

  // 4. State rusak.
  for (const c of o.corrupt ?? []) {
    const { ctx, page, errors } = await newPage();
    if (c.storageKey) await ctx.addInitScript((k) => localStorage.setItem(k, '{rusak'), c.storageKey);
    const url = base + c.path + (c.query ? `?${c.query}=rusak` : '');
    await page.goto(url, { waitUntil: 'networkidle' });
    const h1 = (await page.locator('h1').first().textContent().catch(() => '')) || '';
    record(`4. State rusak dipulihkan ${c.path}${c.query ? ` ?${c.query}` : ''}${c.storageKey ? ` (storage ${c.storageKey})` : ''}`, errors.length === 0 && h1.trim().length > 0, errors.join(' | '));
    await ctx.close();
  }

  // 5. Reduced motion.
  for (const path of o.reducedMotionPaths ?? []) {
    const { ctx, page } = await newPage({ reducedMotion: 'reduce' });
    await page.goto(base + path, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    const r = await page.evaluate(() => {
      const running = document.getAnimations().filter((a) => a.playState === 'running').map((a) => a.animationName || a.constructor.name);
      const hidden = [...document.querySelectorAll('main *')].filter((el) => {
        if (el.closest('[hidden], [aria-hidden="true"], dialog:not([open]), template')) return false;
        const s = getComputedStyle(el);
        return el.textContent.trim().length > 0 && el.children.length === 0 && parseFloat(s.opacity) < 0.1 && s.display !== 'none';
      }).map((el) => el.textContent.trim().slice(0, 30));
      return { running, hidden };
    });
    record(`5. Reduced motion ${path}: tanpa animasi berjalan dan tanpa konten tersembunyi`, r.running.length === 0 && r.hidden.length === 0, [`animasi: ${r.running.join(', ')}`, `tersembunyi: ${r.hidden.slice(0, 5).join(', ')}`].join(' | '));
    await ctx.close();
  }

  // 6. CLS dan long task saat aksi.
  for (const p of o.perf ?? []) {
    const { ctx, page } = await newPage();
    await page.goto(base + p.path, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      window.__cls = 0;
      window.__long = [];
      new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (!e.hadRecentInput) window.__cls += e.value; })).observe({ type: 'layout-shift', buffered: false });
      try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask', buffered: false }); } catch {}
    });
    await p.action(page);
    await page.waitForTimeout(500);
    const r = await page.evaluate(() => ({ cls: window.__cls, long: window.__long.filter((d) => d > 200) }));
    record(`6. CLS < 0,1 dan tanpa long task > 200 ms: ${p.id}`, r.cls < 0.1 && r.long.length === 0, `CLS ${r.cls.toFixed(3)}, long task ${r.long.join(', ') || '-'}`);
    await ctx.close();
  }

  // 7a. Anggaran JS per rute (gzip) dari dist/.
  const dist = resolve(process.cwd(), o.distDir ?? 'dist');
  for (const path of o.jsPaths ?? []) {
    const htmlFile = join(dist, path.replace(/^\//, ''), path.endsWith('/') ? 'index.html' : '');
    if (!existsSync(htmlFile)) { record(`7. Anggaran JS ${path}`, false, `tidak ada ${htmlFile}`); continue; }
    const html = readFileSync(htmlFile, 'utf8');
    const srcs = [...html.matchAll(/<script[^>]+src="([^"]+\.js)"|<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g)].map((m) => m[1] || m[2]);
    const files = [...new Set(srcs)].filter((s) => s.startsWith('/'));
    const kb = files.reduce((n, s) => (existsSync(join(dist, s)) ? n + gzipSync(readFileSync(join(dist, s))).length : n), 0) / 1024;
    const budget = o.jsBudgetKB ?? 65;
    record(`7. JS gzip ${path} <= ${budget} KB`, kb <= budget, `${kb.toFixed(1)} KB dari ${files.length} file`);
  }

  // 7b. Aset berat tidak di-request sebelum diklik.
  for (const a of o.lazyAssets ?? []) {
    const { ctx, page } = await newPage();
    const hits = [];
    const re = new RegExp(a.pattern);
    page.on('request', (r) => re.test(r.url()) && hits.push(r.url()));
    await page.goto(base + a.path, { waitUntil: 'networkidle' });
    record(`7. Aset /${a.pattern}/ tidak dimuat sebelum diklik di ${a.path}`, hits.length === 0, hits.slice(0, 3).join(' | '));
    await ctx.close();
  }
}
