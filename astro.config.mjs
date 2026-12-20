// @ts-check
import { defineConfig } from 'astro/config';

// Mirror the production nginx redirects when running Astro locally.
/** @param {import('vite').ViteDevServer | import('vite').PreviewServer} server */
function legacyLinks(server) {
  server.middlewares.use((req, res, next) => {
    const { pathname, search } = new URL(req.url || '/', 'http://localhost');
    const match = pathname.match(/^\/guide(?:\/([a-z0-9-]+))?\/?$/);
    if (!match) return next();
    const slug = match[1];
    const path = slug === 'about' ? '/about/' : '/encyclopedia/' + (slug ? slug + '/' : '');
    res.writeHead(301, { Location: path + search }).end();
  });
}

export default defineConfig({
  vite: {
    plugins: [{ name: 'legacy-links', configureServer: legacyLinks, configurePreviewServer: legacyLinks }],
  },
  site: new URL(process.env.SITE_URL || 'https://mahdiehganji.ir').origin,
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    inlineStylesheets: 'auto',
  },
});
