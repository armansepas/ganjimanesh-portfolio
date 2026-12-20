// @ts-check
import { defineConfig } from 'astro/config';

export default defineConfig({
  site: new URL(process.env.SITE_URL || 'https://mahdiehgangi.ir').origin,
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    inlineStylesheets: 'auto',
  },
});
