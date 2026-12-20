# مهدیه گنجی‌منش — Atlas

A single-page, Persian-first (RTL) portfolio built around an interactive 3D
brain atlas. Astro, Three.js and self-hosted Vazirmatn.

## Run

```bash
npm ci
npm run dev      # http://localhost:4321
npm run build    # static output in dist/
npm run preview
npm run check
```

## Deploy with Docker

```sh
docker compose up -d --build
curl -I http://localhost:8080/
docker compose down
```

Run the first command to start or update the site. The last command stops it.
Set `PORT=9000` before the start command to change the host port. The multi-stage
build uses Node 22 and serves only static files with unprivileged Nginx on port
8080. Put your HTTPS reverse proxy in front of that port for a public deployment.
Review [model permissions](public/brain-atlas/ATTRIBUTION.md) before redistribution.

## Explore

- Drag or use the arrow keys to rotate. Zoom with the wheel, pinch, or + and −.
  Double-click or press R to reset.
- Open «نمایش و برش» for region colors, a stylized tissue finish, the original
  pencil shading, separation, opacity, and sagittal, horizontal or coronal cuts.
- Select a structure to read an overview, expand «بیشتر بخوانید» or isolate it.
  The URL fragment identifies the structure for sharing.
- The topic bar opens short everyday examples. «همهٔ موضوع‌ها» shows the full list.

The WebGL 2 viewer renders on demand. Cut faces use the stencil buffer to fill
intersected region meshes. Overlapping and open surfaces can produce artifacts.
These illustrative sections are not medical scans or diagnostic tools.

Run `npm test` to decode both GLBs and check the content and topic references.

## Deploy on Cloudflare Pages

- Build command: `npm run build`
- Output directory: `dist`
- Node version: `.nvmrc` pins `22.23.4` (Astro 7 needs Node ≥ 22.23.4)
- `public/_headers` adds long-lived caching for hashed JS/CSS, the GLBs and
  paper textures. `atlas.json` is cached for one hour.

The site is fully static: no server runtime, no external CDN, no environment
variables.

## Structure

- `src/pages/index.astro` — the only route
- `src/components/atlas/BrainAtlas.astro` — stage, paper UI, drawer styles
- `src/components/atlas/brain-atlas.ts` — three.js viewer, picking, camera,
  topics, search, clipping
- `src/components/atlas/sections.ts` — stencil caps and picking
- `src/layouts/Base.astro` — document shell
- `src/data/facts.ts` — verified personal facts
- `src/styles/global.css`, `src/styles/fonts.css` — tokens, reset, fonts
- `public/brain-atlas/surface.glb` — outer surfaces, loaded first
- `public/brain-atlas/internal.glb` — inner structures, loaded on demand
- `public/brain-atlas/atlas.json` — hierarchy, Persian names, notes, layers
- `public/brain-atlas/ATTRIBUTION.md` — source and licensing notes
- `public/paper/fiber.png` — paper grain
- `public/favicon.svg`

## Assets

The web-ready GLBs and `atlas.json` are committed. The page loads the surface
pack (~668 KB) first and fetches the internal pack (~2.2 MB) only when the
visitor selects an internal structure, opens a topic, slices, separates or fades the surface. No external CDN is used.

The 3D region meshes and base hierarchy come from the **Neurotorium 3D Brain
Atlas** (Lundbeck Foundation), extracted for a research prototype. Read
`public/brain-atlas/ATTRIBUTION.md` before publishing commercially.

The Persian labels, short notes, reading layers, interface and code are original
to this project.
