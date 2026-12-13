// Skenario Type Pack C: blog / dokumentasi / media.
// options (dari verify.config.mjs > scenario.konten):
//   articlePaths: ['/artikel/contoh/', ...]    halaman artikel/dokumen yang diuji
//   dateSelector?: 'time'                      selektor elemen tanggal terbit
//   authorSelector?: '[data-author]'           selektor penulis nyata (non-[ISI])
//   bodySelector?: 'article p, main p'         selektor paragraf utama untuk cek panjang baris 60-75 ch
//   minCharsPerLine?: 55, maxCharsPerLine?: 78 batas toleransi panjang baris desktop
//   internalLinksFrom?: ['/']                  halaman sumber untuk audit tautan internal 0 putus
//   search?: { path, inputSelector, query, resultSelector, expectedText }
//   rssPath?: '/rss.xml'                       feed RSS/Atom yang harus valid
//   codeCopy?: { path, buttonSelector, expectTextRegex?: 'salin|copied|tersalin' }

export default async function konten({ browser, base, vp, options, record }) {
  const o = options.konten ?? {};
  const ctx = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    permissions: ['clipboard-read', 'clipboard-write'],
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(String(e)));

  let checksRun = 0;

  // 1. Kelengkapan skema artikel tampil (H1, tanggal, penulis non-placeholder) & panjang baris desktop.
  for (const path of o.articlePaths ?? []) {
    checksRun++;
    await page.goto(base + path, { waitUntil: 'networkidle' });
    const meta = await page.evaluate(({ dateSel, authorSel, bodySel }) => {
      const h1 = (document.querySelector('h1')?.textContent || '').trim();
      const dateEl = document.querySelector(dateSel);
      const dateText = (dateEl?.getAttribute('datetime') || dateEl?.textContent || '').trim();
      const authorEl = authorSel ? document.querySelector(authorSel) : null;
      const authorText = (authorEl?.textContent || '').trim();
      const hasIsi = /\[ISI(?::[^\]]*)?\]/i.test(document.body.innerText);

      // Ukur panjang karakter baris pertama pada paragraf substantial via Range.
      let measuredChars = null;
      const ps = [...document.querySelectorAll(bodySel)].filter((p) => (p.textContent || '').trim().length >= 120);
      if (ps[0] && ps[0].firstChild && ps[0].firstChild.nodeType === Node.TEXT_NODE) {
        const node = ps[0].firstChild;
        const txt = node.textContent || '';
        const range = document.createRange();
        let lineTop = null;
        let lineEnd = 0;
        for (let i = 1; i <= Math.min(txt.length, 140); i++) {
          range.setStart(node, i - 1);
          range.setEnd(node, i);
          const rect = range.getBoundingClientRect();
          if (rect.width === 0) continue;
          if (lineTop === null) lineTop = rect.top;
          if (Math.abs(rect.top - lineTop) > 4) break;
          lineEnd = i;
        }
        if (lineEnd > 0) measuredChars = txt.slice(0, lineEnd).trim().length;
      }

      return { h1, dateText, authorText, hasIsi, measuredChars };
    }, {
      dateSel: o.dateSelector ?? 'time',
      authorSel: o.authorSelector ?? '[data-author]',
      bodySel: o.bodySelector ?? 'article p, main p',
    });

    const schemaOk = meta.h1.length > 0 && meta.dateText.length > 0 && (!o.authorSelector || meta.authorText.length > 0) && !meta.hasIsi;
    record(`Artikel ${path} memiliki judul, tanggal, penulis non-[ISI]`, schemaOk, `h1="${meta.h1.slice(0, 30)}", date="${meta.dateText}", author="${meta.authorText}"`);

    if (vp.width >= 1024 && meta.measuredChars !== null) {
      const minCh = o.minCharsPerLine ?? 55;
      const maxCh = o.maxCharsPerLine ?? 78;
      record(`Panjang baris body ${path} sekitar 60-75 karakter`, meta.measuredChars >= minCh && meta.measuredChars <= maxCh, `${meta.measuredChars} karakter/baris`);
    }
  }

  // 2. Audit tautan internal tidak putus.
  const linkSources = o.internalLinksFrom ?? o.articlePaths ?? [];
  if (linkSources.length > 0) {
    checksRun++;
    const seen = new Set();
    const broken = [];
    for (const src of linkSources) {
      await page.goto(base + src, { waitUntil: 'networkidle' });
      const hrefs = await page.$$eval('a[href]', (els) => els.map((e) => e.getAttribute('href') || ''));
      for (const h of hrefs) {
        if (!h || h.startsWith('#') || h.startsWith('mailto:') || h.startsWith('tel:')) continue;
        let target;
        try {
          const u = new URL(h, base + src);
          if (u.origin !== new URL(base).origin) continue;
          target = u.pathname + u.search;
        } catch { continue; }
        if (seen.has(target)) continue;
        seen.add(target);
        const res = await page.request.get(base + target);
        if (res.status() >= 400) broken.push(`${res.status()} ${target}`);
      }
    }
    record('Semua tautan internal tidak putus', broken.length === 0, broken.slice(0, 5).join(' | ') || `${seen.size} tautan dicek`);
  }

  // 3. Pencarian statis menemukan artikel uji.
  if (o.search) {
    checksRun++;
    await page.goto(base + o.search.path, { waitUntil: 'networkidle' });
    const inp = page.locator(o.search.inputSelector).first();
    await inp.fill(o.search.query);
    // Pagefind memuat hasil secara asinkron dan sementara menampilkan placeholder (". . ."):
    // tunggu sampai hasil pertama memuat teks yang dicari (maks 8 dtk), bukan jeda tetap.
    await page
      .waitForFunction(
        ({ sel, re }) => new RegExp(re, 'i').test(document.querySelector(sel)?.textContent || ''),
        { sel: o.search.resultSelector, re: o.search.expectedText },
        { timeout: 8000 },
      )
      .catch(() => {});
    const out = ((await page.locator(o.search.resultSelector).first().textContent().catch(() => '')) || '').trim();
    record('Pencarian menemukan artikel uji', new RegExp(o.search.expectedText, 'i').test(out), out.slice(0, 60));
  }

  // 4. RSS / Atom feed valid.
  if (o.rssPath) {
    checksRun++;
    const res = await page.request.get(base + o.rssPath);
    const xml = await res.text();
    const ok = res.status() === 200 && /<(rss|feed)\b/i.test(xml) && /<(item|entry)\b/i.test(xml);
    record(`RSS feed ${o.rssPath} valid`, ok, `status ${res.status()}, panjang ${xml.length} B`);
  }

  // 5. Tombol salin blok kode berfungsi.
  if (o.codeCopy) {
    checksRun++;
    await page.goto(base + o.codeCopy.path, { waitUntil: 'networkidle' });
    const btn = page.locator(o.codeCopy.buttonSelector).first();
    const beforeTxt = ((await btn.textContent().catch(() => '')) || '').trim();
    await btn.click();
    await page.waitForTimeout(200);
    const afterTxt = ((await btn.textContent().catch(() => '')) || '').trim();
    const clip = await page.evaluate(() => navigator.clipboard.readText()).catch(() => '');
    const textChanged = afterTxt !== beforeTxt || new RegExp(o.codeCopy.expectTextRegex ?? 'copied|tersalin|salin', 'i').test(afterTxt);
    record('Tombol salin blok kode berfungsi', clip.length > 0 || textChanged, clip ? `clipboard ${clip.length} chars` : `${beforeTxt} -> ${afterTxt}`);
  }

  if (checksRun === 0) {
    record('konfigurasi scenario.konten terisi', false, 'verify.config.mjs > scenario.konten kosong');
  }
  record('console/pageerror selama skenario konten', errors.length === 0, errors.join(' | '));
  await ctx.close();
}
