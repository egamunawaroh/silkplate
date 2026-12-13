import type { APIRoute } from 'astro';

// Sitemap wajib URL absolut; ikut `site` di astro.config.mjs sampai domain final diisi.
export const GET: APIRoute = ({ site }) => {
  const sitemap = new URL('/sitemap.xml', site).href;
  return new Response(`User-agent: *\nAllow: /\nSitemap: ${sitemap}\n`, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
