import type { APIRoute } from 'astro';
import { TOOLS } from '../data/tools';

export const prerender = true;

interface SitemapEntry {
  path: string;
  changefreq: string;
  priority: string;
}

export const GET: APIRoute = ({ site }) => {
  const baseUrl = (site?.origin ?? 'https://calmer-internet.vercel.app').replace(/\/$/, '');
  const lastmod = new Date().toISOString();

  const entries: SitemapEntry[] = [
    { path: '/', changefreq: 'weekly', priority: '1.0' },
    { path: '/tools/', changefreq: 'weekly', priority: '0.9' },
    ...TOOLS.map((tool) => ({
      path: tool.url,
      changefreq: 'weekly',
      priority: '0.9',
    })),
    { path: '/about/', changefreq: 'monthly', priority: '0.5' },
    { path: '/privacy/', changefreq: 'monthly', priority: '0.5' },
    { path: '/advertise/', changefreq: 'yearly', priority: '0.3' },
  ];

  const urlsXml = entries
    .map(
      (entry) => `  <url>
    <loc>${baseUrl}${entry.path}</loc>
    <lastmod>${lastmod}</lastmod>
    <changefreq>${entry.changefreq}</changefreq>
    <priority>${entry.priority}</priority>
  </url>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urlsXml}
</urlset>
`;

  return new Response(xml, {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
    },
  });
};
