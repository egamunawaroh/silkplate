import { getCollection } from 'astro:content';
const SHARD = 5000;
export async function GET({ site }: any) {
  const items = await getCollection('wall');
  const shards = Math.max(1, Math.ceil(items.length / SHARD));
  const base = new URL('/', site ?? 'https://example.com').href;
  const entries = Array.from({ length: shards }, (_, i) => `<sitemap><loc>${new URL(`sitemap-${i + 1}.xml`, base).href}</loc></sitemap>`).join('');
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?><sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</sitemapindex>`,
    { headers: { 'Content-Type': 'application/xml' } },
  );
}
