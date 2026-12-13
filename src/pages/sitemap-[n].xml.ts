import { site as siteConfig } from '../../site.config';
import { allWalls, inCategory } from '../lib/walls';

const SHARD = 5000;

export async function getStaticPaths() {
  const items = await allWalls();
  const shards = Math.max(1, Math.ceil(items.length / SHARD));
  return Array.from({ length: shards }, (_, i) => ({ params: { n: String(i + 1) } }));
}

const newest = (dates: Date[]) => new Date(Math.max(...dates.map((d) => +d)));

export async function GET({ params, site }: any) {
  const n = Number(params.n);
  const base = new URL('/', site ?? 'https://example.com').href;
  const items = await allWalls();
  // `image` = file asli wallpaper (ekstensi sitemap gambar Google), hanya untuk halaman detail.
  const url = (path: string, lastmod: Date, image?: string) =>
    `<url><loc>${new URL(path, base).href}</loc><lastmod>${lastmod.toISOString()}</lastmod>${image ? `<image:image><image:loc>${new URL(image, base).href}</image:loc></image:image>` : ''}</url>`;

  // Halaman hub (beranda + indeks kategori beserta paginasinya) hanya di shard pertama.
  const hubs: string[] = [];
  if (n === 1 && items.length > 0) {
    hubs.push(url('', newest(items.map((e) => e.data.date))));
    for (const c of siteConfig.categories) {
      const list = await inCategory(c.slug);
      if (list.length === 0) continue;
      const pages = Math.ceil(list.length / siteConfig.perPage);
      for (let p = 1; p <= pages; p++) {
        const slice = list.slice((p - 1) * siteConfig.perPage, p * siteConfig.perPage);
        hubs.push(url(p === 1 ? `${c.slug}/` : `${c.slug}/page/${p}/`, newest(slice.map((e) => e.data.date))));
      }
    }
  }

  const walls = items.slice((n - 1) * SHARD, n * SHARD).map((e) => url(`wall/${e.id}/`, e.data.date, e.data.cover.src));
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${hubs.join('')}${walls.join('')}</urlset>`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
}
