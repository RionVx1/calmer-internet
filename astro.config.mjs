import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
export default defineConfig({ output:'static', site:'https://calmer-internet.example', integrations:[sitemap()], build:{format:'directory'} });
