// Run with the dev server running and Playwright installed (offline asset preparation only).
const { chromium } = require('playwright');
const fs = require('node:fs');
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM,
    args: ['--enable-unsafe-swiftshader'],
  });
  try {
    const page = await browser.newPage();
    await page.goto('http://localhost:4321/board/');
    const { image, codes } = await page.evaluate(async () => {
      const { createPieces } = await import('/src/components/lab/pieces.ts');
      const codes = [...document.querySelectorAll('#parts [data-code]')].map((b) => b.dataset.code);
      const canvas = document.createElement('canvas'),
        sheet = document.createElement('canvas');
      const w = 144,
        h = 108,
        cols = 11;
      sheet.width = cols * w;
      sheet.height = Math.ceil(codes.length / cols) * h;
      const ctx = sheet.getContext('2d');
      canvas.style.cssText = 'position:fixed;width:144px;height:108px';
      document.body.append(canvas);
      const m = await createPieces(canvas);
      codes.forEach((code, i) => {
        const p = { id: code, code, x: 0, y: 0, rx: 0.22, ry: -1.12, scale: 1 };
        m.render([p], { x: 0, y: 0, zoom: 0.1 }, '');
        const b = m.bounds(code);
        if (!b) throw Error(code);
        const zoom = 0.96 * Math.min(w / (b.right - b.left), h / (b.bottom - b.top));
        m.render([p], { x: (b.left + b.right) / 2, y: (b.bottom + b.top) / 2, zoom }, '');
        ctx.drawImage(canvas, (i % cols) * w, Math.floor(i / cols) * h, w, h);
      });
      return { image: sheet.toDataURL('image/webp', 0.91), codes };
    });
    fs.writeFileSync('public/brain-atlas/parts.webp', Buffer.from(image.split(',')[1], 'base64'));
    fs.writeFileSync('src/data/part-order.json', JSON.stringify(codes) + '\n');
  } finally {
    await browser.close();
  }
})();
