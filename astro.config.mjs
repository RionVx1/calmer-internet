import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';

const buildDate = new Date().toISOString();

export default defineConfig({
  output: 'static',
  site: 'https://calmer-internet.vercel.app',
  build: { format: 'directory' },
  integrations: [
    sitemap({
      lastmod: new Date(),
      serialize(item) {
        const path = new URL(item.url).pathname;
        let priority = 0.6;
        let changefreq = 'monthly';

        if (path === '/') {
          priority = 1.0;
          changefreq = 'weekly';
        } else if (path === '/tools/' || path.startsWith('/tools/')) {
          priority = 0.9;
          changefreq = 'weekly';
        } else if (path === '/about/' || path === '/privacy/') {
          priority = 0.5;
          changefreq = 'monthly';
        } else if (path === '/advertise/') {
          priority = 0.3;
          changefreq = 'yearly';
        }

        return {
          ...item,
          lastmod: buildDate,
          changefreq,
          priority,
        };
      },
    }),
  ],
});
