// Rute, viewport, dan skenario verify. Selector kontrak dijelaskan di README.md > Verifikasi.
const detail = '/wall/sp-soft-002/';
const pressed = (page, sel) => page.locator(sel).first().getAttribute('aria-pressed');
// Bingkai iklan hanya dirender bila unit terisi; cek ruang slot mengikuti itu.
import { readFileSync } from 'node:fs';
const adsOn = !/bannerSideSrc:\s*'\[ISI/.test(readFileSync(new URL('./site.config.ts', import.meta.url), 'utf8'));

export default {
  scenarios: ['konten', 'interactions'],
  port: 4322,
  // Astro hanya mengizinkan satu `astro preview` per proyek. Bila sesi lain sedang memakainya, jalankan
  // `VERIFY_STATIC=1 npm.cmd run verify` supaya dist/ dilayani server statis sendiri.
  ...(process.env.VERIFY_STATIC ? { server: { command: process.execPath, args: ['scripts/qa/static-server.mjs', 'dist', '4322'] } } : {}),
  viewports: [
    { name: '1440x900', width: 1440, height: 900 },
    { name: '375x812', width: 375, height: 812 },
  ],
  routes: [
    { id: 'home', path: '/', cta: true },
    { id: 'kategori', path: '/soft/', ad: adsOn },
    { id: 'detail', path: detail, cta: true, ad: adsOn },
    { id: 'tag', path: '/tag/linen/' },
    { id: 'cari', path: '/cari/' },
    { id: 'tentang', path: '/tentang/' },
    { id: 'privasi', path: '/privasi/' },
    { id: 'syarat', path: '/syarat/' },
    { id: '404', path: '/tidak-ada-halaman-ini/', notFound: true },
  ],
  // Semua target interaktif wajib >= 44px; tautan di dalam <p> dikecualikan oleh verify.mjs.
  exemptTargets: [],
  distAudit: { dir: 'dist' },
  scenario: {
    konten: {
      articlePaths: [detail, '/wall/sp-lingerie-026/', '/wall/sp-artistic-051/'],
      dateSelector: 'time',
      // Blok prompt (mono, putus baris di koma sesuai isi) bukan prosa; panjang baris hanya diukur pada paragraf bacaan.
      bodySelector: 'article p:not(.prompt-text), main p:not(.prompt-text)',
      internalLinksFrom: ['/', '/soft/'],
      search: { path: '/cari/', inputSelector: '.pagefind-ui__search-input', query: 'linen', resultSelector: '.pagefind-ui__result', expectedText: 'linen' },
      rssPath: '/rss.xml',
      codeCopy: { path: detail, buttonSelector: '[data-copy]', expectTextRegex: '^Copied$' },
    },
    interactions: {
      focusPaths: ['/', detail],
      // Alur utama hanya dengan keyboard.
      keyboard: [
        {
          id: 'Discreet Mode mengikuti site.discreetByDefault, Enter membaliknya, pilihan bertahan setelah reload',
          path: '/',
          keys: [],
          expect: async (page) => {
            const isOn = async () => (await pressed(page, '[data-discreet-toggle]')) === 'true' && (await page.evaluate(() => document.documentElement.classList.contains('discreet')));
            const first = await isOn();
            await page.locator('[data-discreet-toggle]').first().focus();
            await page.keyboard.press('Enter');
            const flipped = (await isOn()) !== first;
            await page.reload({ waitUntil: 'networkidle' });
            const kept = (await isOn()) !== first && (await page.evaluate(() => localStorage.getItem('sp_discreet'))) === (first ? 'off' : 'on');
            return flipped && kept;
          },
        },
        {
          id: 'Lock-Screen Preview menyala dan kembali ke Clean frame',
          path: detail,
          keys: [],
          expect: async (page) => {
            await page.locator('[data-view="lock"]').first().focus();
            await page.keyboard.press('Enter');
            const on = (await pressed(page, '[data-view="lock"]')) === 'true' && (await page.locator('[data-plate]').first().getAttribute('data-lock')) === 'on';
            await page.locator('[data-view="clean"]').first().focus();
            await page.keyboard.press('Enter');
            const off = (await pressed(page, '[data-view="clean"]')) === 'true' && (await page.locator('[data-plate]').first().getAttribute('data-lock')) !== 'on';
            return on && off;
          },
        },
      ],
      // Nilai sp_discreet rusak tidak boleh memunculkan error; halaman tetap tampil.
      corrupt: [{ path: '/', storageKey: 'sp_discreet' }, { path: detail, storageKey: 'sp_discreet' }],
      reducedMotionPaths: ['/', detail],
      perf: [
        { id: 'toggle Discreet di Home', path: '/', action: async (page) => { await page.locator('[data-discreet-toggle]').first().click(); } },
        { id: 'toggle Lock-Screen di Detail', path: detail, action: async (page) => { await page.locator('[data-view="lock"]').first().click(); } },
      ],
      jsPaths: [detail],
      jsBudgetKB: 15,
    },
  },
};
