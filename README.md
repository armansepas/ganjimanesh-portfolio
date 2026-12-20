# مهدیه گنجی‌منش — Atlas

A Persian-first (RTL) portfolio built around an interactive 3D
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

## Search and sharing

The default public origin is `https://mahdiehganji.ir`. Set `SITE_URL` before
`npm run build` or `docker compose up -d --build` to change it. Rebuild when
the origin changes. The generated canonical links, sharing metadata, JSON-LD,
`/robots.txt` and `/sitemap.xml` all use that origin.

The static `/encyclopedia/` pages and `/about/` profile load without WebGL.
Legacy `/guide/` links redirect permanently to their new paths. Keep those
redirects out of the sitemap and use the canonical paths for new links.

## Explore

- In tissue mode, zoom in to refine nearby brain structures. Hold Shift and
  drag to pan, or move two fingers together while magnified. Reset with R.
  The extra relief, fine vessels and fiber-like texture on surfaces and cuts
  are illustrations. They do not increase the resolution of the MRI or show
  measured fiber paths.

- In «لایه‌های آناتومی», enable «وریدهای ظریف و مویرگ‌ها» for a branching
  vessel pattern and wet highlights in tissue mode. The slider controls both.
  These paths are illustrative. The separate large vein layer can be combined
  with them. Switching away from tissue mode turns the fine pattern off.

- Drag or use the arrow keys to rotate. Zoom with the wheel, pinch, or + and −.
  Double-click or press R to reset.
- Open «نمایش و برش» for region colors, the default tissue rendering, the original
  pencil shading, separation, opacity, and sagittal, horizontal or coronal cuts.
- Expand «لایه‌های آناتومی» to combine surface veins, arteries, ventricular
  fluid spaces, cranial nerves and cranial bones. All start off. Adjust skull
  opacity separately. The intact cortex fades to expose deeper layers.
  The skull and schematic veins stay in the intact brain frame and disappear
  during separation or focused reading. The tissue light slider also adjusts cuts.
- Select a structure to read an overview, expand «بیشتر بخوانید» or isolate it.
  The URL fragment identifies the structure for sharing.
- «موضوع‌ها» opens a bottom sheet with everyday examples. Drag the heading down to close it.
- Under «نمایش و برش», «مشاهدهٔ اسکن واقعی مغز» opens a local preview of
  RISD Nature Lab’s scan. Only the optional interactive scan loads Sketchfab.
  The scan is a separate reference and has no atlas region mapping.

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

The atlas is static and has no runtime environment variables.

## Structure

- `src/pages/index.astro` — the only route
- `src/components/atlas/BrainAtlas.astro` — stage, paper UI, drawer styles
- `src/components/atlas/brain-atlas.ts` — three.js viewer, picking, camera,
  topics, search, clipping
- `src/components/atlas/tissue.ts` — outer fold refinement, surface texture and lighting
- `src/components/atlas/sections.ts` — stencil caps and picking
- `src/layouts/Base.astro` — document shell
- `src/data/facts.ts` — verified personal facts
- `src/styles/global.css`, `src/styles/fonts.css` — tokens, reset, fonts
- `public/brain-atlas/surface.glb` — outer surfaces, loaded first
- `public/brain-atlas/cortex.glb` — progressive MRI-derived cortex for the assembled tissue view
- `public/brain-atlas/internal.glb` — inner structures, loaded on demand
- `public/brain-atlas/atlas.json` — hierarchy, Persian names, notes, layers
- `public/brain-atlas/ATTRIBUTION.md` — source and licensing notes
- `public/paper/fiber.png` — paper grain
- `public/favicon.svg`

## Assets

The web-ready GLBs and `atlas.json` are committed. The page loads the surface
pack (~668 KB) first and fetches the internal pack (~2.2 MB) only when the
visitor selects an internal structure, enables a deep layer, opens a topic,
slices, separates or fades the surface. The skull and veins load independently
on first use. To rebuild these optional assets, install numpy, scipy, trimesh,
embreex and the gltfpack executable, then run

```sh
node scripts/surface.mjs | python scripts/veins.py
python scripts/cranium.py
```

The second command downloads the STL sources pinned in the script. The
adapted skull is released under CC BY-SA 2.1 Japan. See the
[asset credits](public/brain-atlas/ATTRIBUTION.md).

The 3D region meshes and base hierarchy come from the **Neurotorium 3D Brain
Atlas** (Lundbeck Foundation), extracted for a research prototype. Read
`public/brain-atlas/ATTRIBUTION.md` before publishing commercially.

The Persian labels, short notes, reading layers, interface and code are original
to this project.

## Updating the atlas

Each modeled entry in `atlas.json` has an overview (`description`), two
expanded paragraphs (`detail` and `explore`), and a related structure code
(`next`). Each topic in `layers` has an `id`, Persian `group`, `label`, everyday
`example`, overview (`note`), expandable `detail` and modeled region `codes`.
Add the English title (`english`) and translated opening question (`exampleEn`)
for the EN tooltip. Include an HTTPS `source` for clinical readings. Optional `aliases` support
alternate names. The sheet searches these alongside group and structure names.
The same codes drive the 3D view and links back from each structure.
The dotted terms in Persian readings use the atlas structure names and the
additional vocabulary in `src/components/atlas/glossary.ts`. Hover, focus or
tap to read an English equivalent. Escape dismisses a translation first.

After the first render, the assembled tissue view loads a compressed Colin 27
cortical sheet (~1.9 MB) with approximate region labels. Closed base meshes
remain available for cut picking, separation, isolation, guided topics and
fallback if the detailed asset fails. To regenerate the sheet, install the same
tools as for the veins and skull, then run
`node scripts/surface.mjs | python scripts/cortex.py`. The script downloads
and verifies a pinned FieldTrip surface or accepts a local MAT file argument.

The tissue finish uses a precomputed byte of
ambient visibility per original surface vertex. After changing `surface.glb`,
regenerate the committed `folds.bin` from the project root with Node dependencies
installed and Python with numpy and embreex. This step is offline and optional
for normal builds.

```sh
node scripts/surface.mjs | python scripts/bake.py
npm test
```

## Tissue sections

The first cut in any appearance loads the 805 KiB compressed ICBM 152 template once.
The intact brain uses a continuous MRI section across lobe boundaries. Separated
pieces sample the same volume in their original coordinates, with a stencil
for each cut outline. A temporary tissue texture covers loading or failure. The
«نمایش کامل ساختارهای درونی» toggle cuts only the outer shell to expose
the intact internal meshes. Region picks follow the 3D meshes, not MRI
segmentation. Template alignment and tissue coloring are illustrative.

The volume and its license are committed. To reproduce the asset, run
`python scripts/volume.py` with Python 3, or supply the downloaded Nilearn
NIfTI file as its first argument. The script verifies the source checksum.

## Optional EEG showcase

Open «نمایش EEG» beside «درباره». The lab code and styles load on demand.
The cap and gel exercise uses the same rotatable atlas. The monitor loads
only the chosen research excerpt. Playback supports pause, seeking and
reduced motion. Analysis compares all four channels and lets visitors omit
one paired second to see how the result changes. Use «چاپ یا ذخیرهٔ PDF» on the final screen for the report.

See [recording credits and interval mapping](public/eeg/CREDITS.md) for
sources, license, timing, channels and band power calculations. The 16
small binary files are committed. To regenerate them from the published
EDFs, run `python scripts/eeg.py` with Python 3. An optional argument selects
an existing local EDF cache directory. The recording files stay separate
from the illustrative 3D cues. No device access or patient data is required.

## Optional head and neck

Open «نمایش و برش» → «لایه‌های آناتومی» and scroll to «چهره و سر» or
«گردن و نخاع». Each new switch loads its layer on demand and reveals an
opacity slider. The EEG demonstration has its own «چهره» switch. The
portrait texture is a generated likeness. Like any client asset, it is
publicly retrievable when deployed, even when its switch is off.

The generated files are committed with the app. To regenerate geometry,
use Python with NumPy, trimesh, embreex, shapely and gltfpack on PATH
for `python scripts/head.py <stl-cache-dir>`. For portrait relief use
NumPy, SciPy, Pillow, MediaPipe and `python scripts/portrait.py <path-to-face_landmarker.task>`
with the [float16 face landmarker model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task).
See [asset credits and limitations](public/brain-atlas/ATTRIBUTION.md).
