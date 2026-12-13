import rss from '@astrojs/rss';
import { getCollection } from 'astro:content';
import { site } from '../../site.config';
export async function GET(context: any) {
  const items = (await getCollection('wall')).sort((a, b) => +b.data.date - +a.data.date).slice(0, 50);
  return rss({
    title: site.name,
    description: site.tagline,
    site: context.site ?? 'https://example.com',
    items: items.map((e) => ({
      title: e.data.title,
      description: e.data.alt,
      pubDate: e.data.date,
      link: `/wall/${e.id}/`,
    })),
  });
}
