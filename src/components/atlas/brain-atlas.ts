import { icon, iconButton } from './icons';
import {
  RegionLift,
  bindLift,
  brainstemCode,
  focusScale,
  selectionIncludes,
  needsReveal,
  selectionColor,
} from './focus';
import { Callout } from './callout';
import { annotateReadings, englishName, EnglishTooltip } from './glossary';
import { anatomy, headLayers, Overlays, regionLayer, tissueColor, type Layer } from './layers';
import { waitForFrame } from './first-frame';
import { Tissue } from './tissue';
// Interactive brain atlas for the portfolio.
// Geometry: merged + meshopt-compressed region meshes in public/brain-atlas.
// Rendering: three.js with a generated pencil-hatch matcap, paper palette, local clipping.

import { saveDisplay, restoreDisplay } from './display-state';
import { Sections } from './sections';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

export type Region = {
  id: number;
  code: string | null;
  name: string;
  fa: string;
  latin: string;
  kind: string;
  model: boolean;
  surface: boolean;
  external: boolean;
  invisible: boolean;
  description: string;
  detail: string;
  explore: string;
  lesson: string;
  reference: string;
  next: string;
  path: string[];
  children: Region[];
};

type ReadingLayer = {
  id: string;
  label: string;
  english: string;
  exampleEn: string;
  example: string;
  note: string;
  detail: string;
  group: string;
  aliases?: string;
  source: string;
  question: string;
  answer: string;
  codes: string[];
};

export type AtlasData = {
  meta: { title: string; source: string; sourceUrl: string; note: string };
  layers: ReadingLayer[];
  regions: Region[];
};

const PALETTE = {
  surface: '#dfcfb0',
};

const lobes: Record<string, string> = {
  '1.1.2': '#ecb96e',
  '1.1.3': '#b39dcc',
  '1.1.4': '#78bdb9',
  '1.1.1': '#eb917c',
  '1.1.5': '#fff1cc',
};

const GROUP_COLORS: Record<string, string> = {
  artery: '#c07a63',
  nerve: '#7d92ae',
  ventricle: '#9db0bf',
  cerebellum: '#c8a56a',
  brainstem: '#a3b096',
  diencephalon: '#cfa874',
  telencephalon: '#c98d7d',
  cortex: '#cdb58c',
  white: '#cbbda0',
};

// A small, complementary set of outer meshes used as a single faint shell when
// the viewer looks inside. The source set has 28 overlapping cortical patches;
// rendering all of them transparently stacks into mud.
const SHELL_CODES = new Set([
  '1.1.4.0.0', // temporal lobe
  '1.1.2.0.0', // parietal lobe
  '1.1.3.0.0', // occipital lobe
  '1.1.1.3.0', // prefrontal cortex
  '1.1.1.4.0', // premotor cortex
  '1.1.1.1.3', // anterior cingulate
  '1.1.5.0.0', // subcortical white matter
  '4.0.0.0.0', // brain stem
  '2.1.0.0.0', // cerebellar hemisphere
  '2.3.0.0.0', // vermis
]);

const SUGGESTED = [
  '1.1.1.3.0',
  '1.1.1.1.3',
  '1.1.6.5.0',
  '1.1.4.3.3',
  '3.4.0.0.0',
  '3.2.0.0.0',
  '2.1.0.0.0',
  '4.0.0.0.0',
];

const faNum = (value: number | string) =>
  String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

const reduceMotion =
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function groupColor(code: string) {
  if (code.startsWith('7.')) return GROUP_COLORS.artery;
  if (code.startsWith('6.')) return GROUP_COLORS.nerve;
  if (code.startsWith('5.')) return GROUP_COLORS.ventricle;
  if (code.startsWith('2.') || code.startsWith('9.')) return GROUP_COLORS.cerebellum;
  if (code.startsWith('4.')) return GROUP_COLORS.brainstem;
  if (code.startsWith('3.')) return GROUP_COLORS.diencephalon;
  if (code.startsWith('1.1.5') || code.startsWith('1.1.9')) return GROUP_COLORS.white;
  if (code.startsWith('1.')) return GROUP_COLORS.telencephalon;
  return GROUP_COLORS.cortex;
}

/**
 * A matcap drawn as an etched sphere: quantised light bands, diagonal hatching
 * in the shadows and a little paper grain. Tinted per region by material.color.
 */
function createMatcap(size = 320) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  const image = ctx.createImageData(size, size);
  const data = image.data;

  const light = new THREE.Vector3(-0.42, 0.58, 0.7).normalize();
  const hash = (x: number, y: number) => {
    const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
    return n - Math.floor(n);
  };

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const nx = (x / (size - 1)) * 2 - 1;
      const ny = 1 - (y / (size - 1)) * 2;
      const r2 = nx * nx + ny * ny;
      const index = (y * size + x) * 4;

      if (r2 > 1) {
        data[index + 3] = 0;
        continue;
      }

      const nz = Math.sqrt(1 - r2);
      const diffuse = clamp(nx * light.x + ny * light.y + nz * light.z, 0, 1);
      let value = 0.3 + 0.7 * Math.pow(diffuse, 0.85);

      // contact shadow at the silhouette
      const rim = Math.pow(1 - nz, 2.4);
      value *= 1 - 0.34 * rim;

      // pencil-like tonal steps
      const bands = 7;
      const banded = Math.round(value * bands) / bands;
      value = value * 0.42 + banded * 0.58;

      // hatching in the darker bands
      const diagonal = (x + y) % 6 < 1.1;
      const cross = (x - y + 4096) % 5 < 1.1;
      if (value < 0.62 && diagonal) value *= 0.87;
      if (value < 0.45 && cross) value *= 0.85;

      // paper grain
      value = clamp(value + (hash(x, y) - 0.5) * 0.035, 0, 1);

      data[index] = Math.round(255 * value);
      data[index + 1] = Math.round(250 * value);
      data[index + 2] = Math.round(236 * value);
      data[index + 3] = 255;
    }
  }

  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  return texture;
}

type CamState = {
  target: THREE.Vector3;
  radius: number;
  theta: number;
  phi: number;
};

function copyCam(from: CamState, to?: CamState): CamState {
  const next = to ?? { target: new THREE.Vector3(), radius: 0, theta: 0, phi: 0 };
  next.target.copy(from.target);
  next.radius = from.radius;
  next.theta = from.theta;
  next.phi = from.phi;
  return next;
}

const outerPaths: Record<number, [number, number, number]> = {
  25: [0, 0.65, 2.02],
  26: [0, 1.87, 1.02],
  4: [0, 1.83, -1.25],
  5: [0, 0.12, -2.17],
  6: [0, -1.68, 1.4],
  110: [0, -1.67, -1.39],
  50: [-1.65, 0.22, 0.1],
  13: [0.8, 1.43, 0.48],
  14: [0.7, 1.52, -0.34],
  109: [0.58, -1.38, -0.68],
  94: [0.4, -1.44, 0.27],
  99: [0, -2.12, 0],
};
function separation(region: Region, center: THREE.Vector3) {
  const path = outerPaths[region.id];
  if (path) return new THREE.Vector3(...path);
  const angle = region.id * 2.39996;
  const offset = new THREE.Vector3(Math.sin(angle), Math.cos(angle), Math.sin(angle * 2));
  return center
    .normalize()
    .multiplyScalar(region.surface ? 1.25 : 0.65)
    .addScaledVector(offset, region.surface ? 0.48 : 0.27);
}

export class BrainAtlas {
  lab?: { close(): void; recenter(): void };
  root: HTMLElement;
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  loader: GLTFLoader;
  matcap: THREE.Texture;

  modelRoot = new THREE.Group();
  internalLoaded = false;
  internalPromise: Promise<boolean> | null = null;

  regionObjects = new Map<string, THREE.Object3D>();
  regionMaterials = new Map<string, THREE.MeshMatcapMaterial[]>();
  pickables: THREE.Mesh[] = [];
  private detailedCodes = new Set<string>();

  data: AtlasData | null = null;
  byCode = new Map<string, Region>();
  codeByName = new Map<string, string>();
  meshRegions: Region[] = [];
  layers: ReadingLayer[] = [];

  selected: Region | null = null;
  hoveredCode: string | null = null;
  activeLayer: ReadingLayer | null = null;

  plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.4);
  clippingPlanes = [this.plane];
  sections = new Sections(this.plane);
  appearance = 'tissue';
  tissue = new Tissue();
  overlays: Overlays;
  enabled = new Set<Layer>();
  boneOpacity = 0.58;
  private ambient = new THREE.HemisphereLight(0xfff8ee, 0xffe1d7, 1.55);
  private keyLight = new THREE.DirectionalLight(0xfff6ec, 2.05);
  spread = 0;
  isolated = false;
  private revealSelection = false;
  frame = 0;
  sliceAxis = 0;
  sliceValue = 1;
  surfaceOpacity = 1;

  cam: CamState = { target: new THREE.Vector3(), radius: 6, theta: 1.2, phi: 1.2 };
  goal: CamState = { target: new THREE.Vector3(), radius: 6, theta: 1.2, phi: 1.2 };
  fitRadius = 4.8;
  home: CamState = { target: new THREE.Vector3(), radius: 4.8, theta: 1.22, phi: 1.2 };
  hasInteracted = false;

  raycaster = new THREE.Raycaster();
  pointer = new THREE.Vector2();
  pointers = new Map<number, { x: number; y: number }>();
  drag: { x: number; y: number; moved: boolean; id: number } | null = null;
  pinchDistance = 0;
  private callout: Callout;
  private lift = new RegionLift();
  private liftVector = new THREE.Vector3();
  private hoverTimer = 0;
  hitPoint = new THREE.Vector3();
  hoverRaf = 0;
  hoverPoint: { x: number; y: number } | null = null;

  clock = new THREE.Clock();
  private english: EnglishTooltip;
  private annotate?: ReturnType<typeof annotateReadings>;

  constructor(root: HTMLElement) {
    this.root = root;
    this.callout = new Callout(this);
    this.english = new EnglishTooltip(root);
    this.canvas = root.querySelector<HTMLCanvasElement>('[data-ba-canvas]')!;
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      stencil: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
    this.renderer.autoClear = false;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.localClippingEnabled = true;
    this.renderer.setClearColor(0x000000, 0);

    this.camera = new THREE.PerspectiveCamera(34, 1, 0.05, 100);
    this.camera.position.set(4.8, 1.2, 0.4);

    this.loader = new GLTFLoader();
    this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.overlays = new Overlays(this.loader, this.modelRoot, this.clippingPlanes);
    this.camera.add(this.ambient, this.keyLight, this.keyLight.target);
    this.keyLight.position.set(-3, 4, 5);
    this.scene.add(this.camera);

    this.matcap = createMatcap();
    this.matcap.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    this.scene.add(this.modelRoot);
  }

  async start() {
    this.bindEvents();
    this.resize();
    this.invalidate();

    try {
      const response = await fetch('/brain-atlas/atlas.json');
      if (!response.ok) throw new Error('atlas data missing');
      this.data = (await response.json()) as AtlasData;
      this.layers = this.data.layers;
      const walk = (regions: Region[]) => {
        regions.forEach((region) => {
          if (region.code) {
            this.byCode.set(region.code, region);
            this.codeByName.set(region.code.replace(/\./g, ''), region.code);
          }
          if (region.model) this.meshRegions.push(region);
          walk(region.children);
        });
      };
      walk(this.data.regions);
      this.annotate = annotateReadings(this.meshRegions);

      const paper = new Image();
      paper.src = '/paper/fiber.png';
      const mark = this.root.querySelector('.ba-loading-mark');
      const strokes =
        mark
          ?.getAnimations({ subtree: true })
          .filter((animation) => animation.effect?.getTiming().iterations !== Infinity) ?? [];
      // A missing paper texture, fallback font or cancelled animation must
      // never prevent access to the atlas.
      const heroReady = Promise.allSettled([
        document.fonts.ready,
        paper.decode(),
        ...strokes.map((animation) => animation.finished),
      ]);

      await this.loadSurface();
      const layers = restoreDisplay(this, Object.keys(anatomy) as Layer[]);
      await Promise.all(layers.map((key) => this.enableLayer(key, true)));
      if (this.sliceValue < 1 || this.spread || this.surfaceOpacity < 1) {
        await this.ensureInternal();
        this.hasInteracted = true;
        this.goal.radius = this.spreadRadius;
        if (this.sliceValue < 1) this.alignSlice();
      }
      this.rescaleSlice();
      const initial = this.byCode.get(location.hash.slice(1));
      if (initial?.model && !initial.surface) await this.ensureInternal();
      this.applyMaterials();
      this.readHash();

      // Direct links can change the canvas bounds by opening a drawer.
      // Render with the final camera before removing the loading overlay.
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      let renderedFrame: number;
      do {
        this.resize();
        copyCam(this.goal, this.cam);
        cancelAnimationFrame(this.frame);
        this.animate();
        renderedFrame = this.renderer.info.render.frame;
        await Promise.all([heroReady, waitForFrame(gl)]);
        // A resize during startup can clear the drawing buffer and queue a
        // replacement frame. Only reveal the frame we actually waited for.
      } while (this.frame || this.renderer.info.render.frame !== renderedFrame);
      this.root.classList.add('is-ready');
      this.root.classList.remove('is-loading');
    } catch (error) {
      console.error(error);
      this.fail();
    }
  }

  fail() {
    this.root.classList.remove('is-loading');
    this.root.classList.add('is-failed');
    const text = this.root.querySelector('[data-ba-loading-text]');
    if (text) text.textContent = 'نمایش سه‌بعدی بارگذاری نشد.';
  }

  async loadSurface() {
    const [gltf, folds, cortex] = await Promise.all([
      this.loader.loadAsync('/brain-atlas/surface.glb'),
      fetch('/brain-atlas/folds.bin')
        .then((r) => (r.ok ? r.arrayBuffer() : null))
        .catch(() => null),
      this.loader.loadAsync('/brain-atlas/cortex.glb?v=2').catch((error) => {
        console.warn('Using base cortical surface', error);
        return null;
      }),
    ]);
    const object = gltf.scene;
    object.updateMatrixWorld(true);

    const box = new THREE.Box3().setFromObject(object);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const scale = 2.35 / Math.max(size.x, size.y, size.z);
    this.modelRoot.scale.setScalar(scale);
    this.modelRoot.position.set(-center.x * scale, -center.y * scale, -center.z * scale);
    this.modelRoot.add(object);
    this.modelRoot.updateMatrixWorld(true);

    this.registerObject(object, true);
    let cursor = 0;
    for (const mesh of this.pickables) {
      const count = mesh.geometry.attributes.position.count;
      const values =
        folds && folds.byteLength >= cursor + count
          ? new Uint8Array(folds, cursor, count)
          : new Uint8Array(count).fill(255);
      this.tissue.prepare(mesh, values);
      cursor += count;
    }
    if (cortex) {
      this.modelRoot.add(cortex.scene);
      this.modelRoot.updateMatrixWorld(true);
      this.registerObject(cortex.scene, true, true);
    }
    this.updateHome();
    this.resetCamera(false);
  }

  async ensureInternal(): Promise<boolean> {
    if (this.internalLoaded) return true;
    if (this.internalPromise) return this.internalPromise;

    this.root.querySelector('[data-ba-busy]')!.textContent = 'در حال دریافت ساختارهای درونی…';
    this.root.classList.add('is-busy');
    this.internalPromise = (async () => {
      try {
        const gltf = await this.loader.loadAsync('/brain-atlas/internal.glb');
        const object = gltf.scene;
        object.updateMatrixWorld(true);
        // internal.glb uses the same coordinate system as surface.glb
        this.modelRoot.add(object);
        this.modelRoot.updateMatrixWorld(true);
        this.registerObject(object, false);
        this.internalLoaded = true;
        this.applyMaterials();
        return true;
      } catch (error) {
        console.error(error);
        this.internalPromise = null;
        this.root.querySelector('[data-ba-busy]')!.textContent =
          'دریافت مدل داخلی ناموفق بود. دوباره تلاش کنید.';
        this.root.classList.add('load-error');
        setTimeout(() => this.root.classList.remove('load-error'), 4500);
        return false;
      } finally {
        this.root.classList.remove('is-busy');
      }
    })();

    return this.internalPromise;
  }

  registerObject(object: THREE.Object3D, surface: boolean, detailed = false) {
    object.traverse((child: THREE.Object3D) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;

      let ancestor: THREE.Object3D | null = mesh;
      let code: string | null = null;
      while (ancestor && ancestor !== object) {
        if (ancestor.name) {
          const mapped = this.codeByName.get(ancestor.name.replace(/\./g, ''));
          if (mapped) {
            code = mapped;
            break;
          }
        }
        ancestor = ancestor.parent;
      }
      const region = code ? this.byCode.get(code) : null;
      if (!code || !region) return;

      mesh.userData.code = code;
      mesh.userData.restWorld = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
      mesh.frustumCulled = true;
      const material = new THREE.MeshMatcapMaterial({
        matcap: this.matcap,
        color: new THREE.Color(groupColor(code)),
        transparent: true,
        opacity: 1,
        depthWrite: true,
        side: THREE.FrontSide,
        clippingPlanes: this.clippingPlanes,
        clipIntersection: false,
      });
      mesh.material = material;
      if (detailed) {
        this.detailedCodes.add(code);
        material.userData.pial = true;
        mesh.geometry.setAttribute('visibility', mesh.geometry.getAttribute('color'));
      }
      if (!surface || detailed) this.tissue.prepare(mesh);

      if (detailed) {
        const colors = mesh.geometry.getAttribute('color');
        const weights = new Uint8Array(colors.count);
        for (let i = 0; i < weights.length; i++) weights[i] = Math.round(255 * colors.getY(i));
        mesh.geometry.setAttribute('liftWeight', new THREE.BufferAttribute(weights, 1, true));
        mesh.userData.rise = new THREE.Vector3();
        bindLift(material, mesh.userData.rise);
      }
      const root = this.findRegionRoot(mesh, object, code);
      if (root && !detailed) {
        this.regionObjects.set(code, root);
        const center = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
        // Bilateral meshes are centered on the midline. Spread them in
        // the sagittal plane, keeping each mesh's original local transform.
        const origin = new THREE.Vector3().setFromMatrixPosition(root.matrixWorld);
        const parent = root.parent!;
        // The atlas combines both hemispheres in a single mesh. Give
        // adjacent lobes their own radial paths in the lateral view.
        const direction = separation(region, center);
        root.userData.offset = parent
          .worldToLocal(origin.clone().add(direction))
          .sub(parent.worldToLocal(origin));
        root.userData.rest = root.position.clone();
      }
      const materials = this.regionMaterials.get(code) ?? [];
      materials.push(material);
      this.regionMaterials.set(code, materials);
      this.pickables.push(mesh);
    });
  }

  findRegionRoot(mesh: THREE.Mesh, scene: THREE.Object3D, code: string) {
    let current: THREE.Object3D | null = mesh;
    while (current && current !== scene) {
      if (current.name && this.codeByName.get(current.name.replace(/\./g, '')) === code) {
        return current;
      }
      current = current.parent;
    }
    return mesh;
  }

  get showingHead() {
    return [...this.enabled].some((key) => key in headLayers);
  }

  private get brainZoom() {
    return !this.showingHead && !this.enabled.has('cranium') && !this.lab;
  }

  private get minZoomDistance() {
    return this.brainZoom ? 0.055 : 0.4;
  }

  private pan(dx: number, dy: number) {
    const scale =
      (2 * this.goal.radius * Math.tan((this.camera.fov * Math.PI) / 360)) / this.height;
    const shift = new THREE.Vector3(-dx, dy, 0).applyQuaternion(this.camera.quaternion);
    this.goal.target.addScaledVector(shift, scale);
    this.hasInteracted = true;
  }

  private get grinderDistance() {
    // Match the projected width of the brain to the 1.44-unit hopper.
    return (
      Math.max(3.04, 2.73 / this.camera.aspect) /
      (0.64 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)))
    );
  }

  private get canRevealGrinder() {
    return (
      !this.lab &&
      !this.finale &&
      !this.selected &&
      !this.activeLayer &&
      !this.enabled.size &&
      !this.spread &&
      this.surfaceOpacity === 1 &&
      this.sliceValue === 1 &&
      this.root.classList.contains('is-ready') &&
      !this.root.classList.contains('has-panel')
    );
  }

  private loadingGrinder = false;
  private grinderModule?: Promise<typeof import('./grinder')>;

  private preloadGrinder() {
    if (!this.grinderModule) {
      this.grinderModule = import('./grinder');
      this.grinderModule.catch(() => {
        this.grinderModule = undefined;
      });
    }
    return this.grinderModule;
  }

  private async revealGrinder() {
    if (this.loadingGrinder) return;
    this.loadingGrinder = true;
    try {
      const { grinder, ready } = await this.preloadGrinder();
      await ready;
      if (
        !this.canRevealGrinder ||
        this.goal.radius < this.grinderDistance - 0.01 ||
        this.pointers.size
      )
        return;
      this.hideHover();
      grinder(this, this.callout, true);
    } catch (error) {
      console.error(error);
      this.resetCamera();
      this.announce('بارگیری چرخ گوشت ناموفق بود.');
    } finally {
      this.loadingGrinder = false;
    }
  }

  private get maxZoomDistance() {
    if (this.canRevealGrinder) return this.grinderDistance;
    return this.showingHead ? Math.max(24, this.home.radius * 4.5) : 14;
  }

  updateHome() {
    const aspect = this.width / this.height || 1;
    const fov = this.camera.fov * (Math.PI / 180);
    const tan = Math.tan(fov / 2);
    const heightRadius = 1.28 / tan;
    const widthRadius = 1.35 / (tan * Math.max(aspect, 0.35));
    const radius = Math.max((aspect < 0.85 ? 1.06 : 1) * heightRadius, widthRadius, 3.3);
    this.home.target.set(0, 0, 0);
    this.fitRadius = clamp(
      radius *
        (this.enabled.has('nerves')
          ? 1.45
          : this.enabled.has('arteries')
            ? 1.35
            : this.enabled.has('cranium')
              ? 1.23
              : 1),
      3.3,
      13,
    );
    // Leave room around the hero (about 40% of the viewport height).
    // On tall screens, constrain its width instead. Detail views keep their
    // own tighter fit so a change to the hero never shrinks isolated regions.
    this.home.radius = Math.max(this.fitRadius, 2.47 / tan, 1.64 / (tan * Math.max(aspect, 0.35)));
    this.home.theta = 1.29;
    this.home.phi = 1.16;
    if (this.showingHead) {
      this.home.target.set(-0.02, -0.85, 0.05);
      this.home.radius = Math.max(2.76 / tan, 2.04 / (tan * aspect));
      this.fitRadius = this.home.radius;
      this.home.theta = 0.18;
      this.home.phi = 1.53;
    }
    if (!this.hasInteracted) {
      copyCam(this.home, this.goal);
    }
  }

  private get spreadRadius() {
    const expanded = this.fitRadius * (this.showingHead ? 3.9 : 2.57);
    return THREE.MathUtils.lerp(this.home.radius, expanded, this.spread);
  }

  resetCamera(animate = true) {
    this.hasInteracted = false;
    this.invalidate();
    copyCam(this.home, this.goal);
    if (!animate || reduceMotion) copyCam(this.home, this.cam);
  }

  get width() {
    return this.canvas.clientWidth;
  }

  get height() {
    return this.canvas.clientHeight;
  }

  resize() {
    this.hideHover();
    const width = this.width;
    const height = this.height;
    if (!width || !height) return;
    const aspect = width / height;
    const ratio = Math.min(window.devicePixelRatio, 1.75, Math.sqrt(2600000 / (width * height)));
    if (this.renderer.getPixelRatio() !== ratio) this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = aspect;
    this.camera.fov = aspect < 0.8 ? 48 : 34;
    this.camera.updateProjectionMatrix();
    const previous = this.selected ? this.fitRadius : this.home.radius;
    this.updateHome();
    if (this.hasInteracted)
      this.goal.radius *= (this.selected ? this.fitRadius : this.home.radius) / previous;
    this.invalidate();
  }

  invalidate() {
    if (!this.frame) this.frame = requestAnimationFrame(this.animate);
  }

  finale: { frame(): void; close(): void } | null = null;

  animate = () => {
    this.frame = 0;
    if (this.finale) return this.finale.frame();

    const dt = Math.min(this.clock.getDelta(), 0.05);
    const ease = reduceMotion ? 1 : 1 - Math.exp(-dt * 9);

    let deltaTheta = this.goal.theta - this.cam.theta;
    if (Math.abs(deltaTheta) > Math.PI) {
      this.cam.theta += Math.sign(deltaTheta) * Math.PI * 2;
      deltaTheta = this.goal.theta - this.cam.theta;
    }
    this.cam.theta += deltaTheta * ease;
    this.cam.phi += (this.goal.phi - this.cam.phi) * ease;
    this.cam.radius += (this.goal.radius - this.cam.radius) * ease;
    this.cam.target.lerp(this.goal.target, ease);

    // Below the safe orbit, narrow the lens instead of moving through tissue.
    const orbit = this.brainZoom
      ? Math.max(this.cam.radius, 1.72 + this.spread * 2)
      : this.cam.radius;
    const zoom = orbit / this.cam.radius;
    if (this.camera.zoom !== zoom) {
      this.camera.zoom = zoom;
      this.camera.updateProjectionMatrix();
    }
    const sinPhi = Math.sin(this.cam.phi);
    this.camera.position.set(
      this.cam.target.x + orbit * sinPhi * Math.sin(this.cam.theta),
      this.cam.target.y + orbit * Math.cos(this.cam.phi),
      this.cam.target.z + orbit * sinPhi * Math.cos(this.cam.theta),
    );
    this.camera.lookAt(this.cam.target);
    // The camera belongs to the main scene, but the section pass renders first.
    this.camera.updateMatrixWorld();
    const remaining =
      Math.abs(this.goal.theta - this.cam.theta) +
      Math.abs(this.goal.phi - this.cam.phi) +
      Math.abs(this.goal.radius - this.cam.radius) +
      this.cam.target.distanceTo(this.goal.target);
    const close = this.brainZoom && this.appearance === 'tissue' && this.cam.radius < 2.15;
    this.root.classList.toggle('is-magnified', close);
    if (!close || (remaining <= 0.0001 && !this.pointers.size)) {
      if (close) this.modelRoot.updateMatrixWorld();
      if (this.tissue.detail.update(this.camera, this.pickables, close)) this.invalidate();
    }
    this.renderer.clear();
    if (!this.isolated && this.sliceValue < 1) {
      this.modelRoot.updateMatrixWorld();
      this.sections.render(
        this.renderer,
        this.camera,
        this.pickables,
        this.spread,
        this.appearance === 'tissue' ? this.tissue : null,
        !this.isolated && !this.activeLayer && this.surfaceOpacity === 1,
      );
    }
    // Keep the MRI plane registered with its stencil and leave isolated
    // specimens centered. Both still get a visible selection contour.
    const canLift = !this.isolated && this.sliceValue === 1 && !this.lab;
    const selected = this.selected?.code ?? null;
    const moving = this.lift.update(
      canLift ? this.hoveredCode : null,
      canLift ? selected : null,
      dt,
      reduceMotion || !canLift,
    );
    if (moving) this.invalidate();
    const pixel =
      (2 * this.cam.radius * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.height;
    this.liftVector
      .setFromMatrixColumn(this.camera.matrixWorld, 1)
      .multiplyScalar(Math.min(0.057, pixel * (this.callout.pinned || selected ? 6 : 3.5)));
    this.modelRoot.updateMatrixWorld();
    this.lift.render(this.pickables, this.liftVector, this.renderer, this.camera, () => {
      this.renderer.render(this.scene, this.camera);
      this.callout.render(
        remaining > 0.0001,
        this.liftVector,
        this.lift.amount(this.hoveredCode || ''),
      );
    });
    if (remaining > 0.0001) this.invalidate();
    if (
      this.canRevealGrinder &&
      !this.loadingGrinder &&
      this.goal.radius >= this.grinderDistance - 0.01 &&
      this.cam.radius < this.grinderDistance - 0.04
    ) {
      this.preloadGrinder();
    }
    if (
      this.canRevealGrinder &&
      this.hasInteracted &&
      !this.pointers.size &&
      this.goal.radius >= this.grinderDistance - 0.01 &&
      this.cam.radius >= this.grinderDistance - 0.04
    ) {
      void this.revealGrinder();
    }
  };

  applyMaterials() {
    if (this.sliceValue === 1) this.sections.reset();
    if (this.sliceValue < 1) {
      void this.sections.prepare(() => {
        this.updateSectionNote();
        this.invalidate();
      });
    }
    this.updateSectionNote();
    this.overlays.update(
      this.enabled,
      this.boneOpacity,
      this.isolated || !!this.activeLayer || !!this.selected,
      this.spread,
    );
    const revealLayer = this.revealLayer && !this.selected && !this.activeLayer;
    this.tissue.setVessels(
      this.enabled.has('microvessels') ? (this.overlays.opacity.get('microvessels') ?? 1) : 0,
    );
    const revealSelection =
      !!this.selected && this.revealSelection && !this.isolated && this.sliceValue === 1;
    this.tissue.setExposure(
      this.isolated || revealSelection ? 1 : this.spread,
      this.surfaceOpacity,
    );
    const inside = this.surfaceOpacity < 1 || this.sliceValue < 1 || this.spread > 0;
    // The reconstructed sheet covers the assembled cortex. Use the closed
    // atlas meshes for independent pieces, isolation and guided networks.
    const detailed =
      this.appearance === 'tissue' &&
      !this.spread &&
      !this.isolated &&
      !this.activeLayer &&
      !revealLayer &&
      this.surfaceOpacity === 1 &&
      !revealSelection &&
      (!this.selected || this.selected.surface) &&
      this.detailedCodes.size > 0;
    const layerSet = this.activeLayer ? new Set(this.activeLayer.codes) : null;
    this.invalidate();
    this.regionObjects.forEach((object) => {
      object.position
        .copy(object.userData.rest)
        .addScaledVector(object.userData.offset, this.spread);
    });
    this.byCode.forEach((region, code) => {
      const materials = this.regionMaterials.get(code);
      if (!materials) return;
      const selected = selectionIncludes(this.selected?.code, code, region.surface);
      const inLayer = layerSet?.has(code);
      const cortical = lobes[code.split('.').slice(0, 3).join('.')];
      const tissue = this.appearance === 'tissue';
      const overlay = regionLayer(region);
      let color = tissue ? tissueColor(region) : groupColor(code);
      if (!tissue && region.surface) {
        color = this.appearance === 'paper' ? PALETTE.surface : cortical || color;
      }
      let opacity = region.surface
        ? this.surfaceOpacity
        : inside && !region.external && !region.invisible
          ? 1
          : 0;
      if (revealLayer) opacity = SHELL_CODES.has(code) ? this.surfaceOpacity * 0.061 : 0;
      if (overlay) opacity = this.enabled.has(overlay) ? 1 : 0;
      if (this.sections.open && this.sliceValue < 1 && region.id === 50) opacity = 0;
      if (this.isolated) opacity = selected ? 1 : 0;
      else if (layerSet || revealSelection) {
        opacity = SHELL_CODES.has(code) ? 0.065 : 0;
      }
      if (selected || inLayer) {
        if (selected && !this.isolated) color = selectionColor;
        else if (!tissue) color = '#c44232';
        opacity = 1;
      } else if (this.hoveredCode === code && opacity > 0.1) color = tissue ? color : '#4389ad';

      materials.forEach((material) => {
        if (material.userData.tissue !== tissue) {
          material.userData.tissue = tissue;
          material.needsUpdate = true;
        }
        const reveal =
          this.isolated || (this.sections.open && this.sliceValue < 1 && !region.surface);
        const clipping = reveal ? null : this.clippingPlanes;
        if (material.clippingPlanes !== clipping) {
          material.clippingPlanes = clipping;
          material.needsUpdate = true;
        }
        material.userData.highlight = selected || this.hoveredCode === code;
        material.color.set(color);
        // Keep hover subtle so it cannot be confused with the current selection.
        if (tissue && !this.isolated) {
          if (selected || this.hoveredCode === code) material.color.multiplyScalar(1.22);
          else if (this.selected?.surface) material.color.multiplyScalar(0.68);
        }
        if (material.userData.pial) {
          // Match the resting luminance at shared edges even during focus.
          material.userData.edgeLight.value = material.userData.highlight
            ? (this.selected?.surface ? 0.68 : 1) / 1.22
            : 1;
        }
        material.opacity = opacity;
        material.transparent = opacity < 1;
        material.depthWrite = opacity === 1;
        // The original white matter can otherwise break through the scan.
        // Keep closed pieces available to the stencil and cut picking passes.
        const covered =
          detailed && (this.detailedCodes.has(code) || (code === '1.1.5.0.0' && !selected));
        material.userData.section = !material.userData.pial && opacity > 0.01;
        material.visible = opacity > 0.01 && (material.userData.pial ? detailed : !covered);
        // MeshMatcapMaterial keeps a cached opacity uniform; force a refresh
        // when the state changes so the cortex can actually fade.
        if (material.userData.baOpacity !== opacity) {
          material.userData.baOpacity = opacity;
          material.needsUpdate = true;
        }
      });
    });
  }

  selectRegion(region: Region | null) {
    if (!region) {
      this.clearSelection();
      return;
    }
    if (this.activeLayer) this.originTopic = this.activeLayer;
    this.activeLayer = null;
    this.isolated = false;
    this.selected = region;
    this.revealSelection = needsReveal(region.code, region.surface);
    this.hideHover();
    this.applyMaterials();
    this.updateUrl(region.code);
    this.openDetail(region, this.originTopic);
    this.announce(region.fa);
    if ((!region.surface || region.code === brainstemCode) && !this.internalLoaded) {
      this.ensureInternal().then(() => {
        if (this.selected === region) this.focusRegion(region);
      });
    } else this.focusRegion(region);
  }

  focusRegion(region: Region) {
    if (!region.code) return;
    if (this.width / this.height !== this.camera.aspect) this.resize();
    if (region.surface && !this.isolated && region.code !== '1.1.4.5.1') {
      // Face the medial wall side-on, preserving the current hemisphere.
      if (this.sliceValue === 1 && !this.spread) {
        const side = Math.sin(this.goal.theta) < 0 ? -1 : 1;
        this.goal.theta = side * (this.revealSelection ? Math.PI / 2 : this.home.theta);
        this.goal.phi = this.revealSelection ? Math.PI / 2 : this.home.phi;
      }
      this.goal.target.set(0, 0, 0);
      this.goal.radius = this.fitRadius * (0.97 + this.spread * 1.57);
      this.hasInteracted = true;
      this.invalidate();
      return;
    }
    this.modelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3();
    for (const [code, object] of this.regionObjects) {
      if (selectionIncludes(region.code, code, !!this.byCode.get(code)?.surface)) {
        box.expandByObject(object, true);
      }
    }
    if (box.isEmpty()) return;
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    const scale = this.isolated ? sphere.radius : focusScale(sphere.radius);
    this.goal.target.copy(sphere.center);
    if (!this.isolated && scale === 1) this.goal.target.lerp(this.home.target, 0.3);
    this.goal.radius = clamp(scale * this.fitRadius, this.minZoomDistance, 13);
    this.invalidate();
    this.hasInteracted = true;
  }

  clearSelection({ close = true } = {}) {
    this.isolated = false;
    this.selected = null;
    this.hideHover();
    this.activeLayer = null;
    this.originTopic = null;
    this.rescaleSlice();
    this.resetCamera(true);
    if (this.sliceValue < 1) this.alignSlice();
    if (this.spread) {
      this.hasInteracted = true;
      this.goal.radius = this.spreadRadius;
    }

    this.updateUrl(null);
    if (close) this.closeDrawer();
    this.announce('همه ساختارها');
  }

  clearLayer() {
    this.clearSelection();
  }

  selectLayer(layer: ReadingLayer) {
    this.isolated = false;
    this.selected = null;
    this.originTopic = layer;
    this.rescaleSlice();
    this.activeLayer = layer;

    this.resetCamera(true);
    if (this.sliceValue < 1) this.alignSlice();
    if (this.spread) {
      this.hasInteracted = true;
      this.goal.radius = this.spreadRadius;
    }
    this.updateUrl('topic-' + layer.id);

    this.applyMaterials();
    this.openLayer(layer);
    this.announce(layer.label);
    void this.ensureInternal();
  }

  updateSectionNote() {
    const note = this.root.querySelector<HTMLElement>('[data-section-note]');
    if (!note) return;
    note.hidden = this.sliceValue === 1;
    note.textContent =
      this.sections.status === 'failed'
        ? 'بافت برش بارگیری نشد. برای تلاش دوباره برش را ببندید و باز کنید.'
        : this.sections.status === 'loading'
          ? 'در حال بارگیری بافت برش…'
          : 'بافت برش از الگوی MRI مغز (ICBM 152) گرفته شده و تطبیق آن با مدل تقریبی است.';
  }

  rescaleSlice() {
    this.plane.normal.set(0, 0, 0).setComponent(this.sliceAxis, -1);
    this.plane.constant =
      this.sliceValue === 1
        ? 20
        : this.showingHead
          ? (this.sliceAxis === 1 ? -0.86 : 0) +
            this.sliceValue * ([1.6, 2.45, 1.9][this.sliceAxis] + this.spread * 7)
          : this.sliceValue * ([0.8, 0.95, 1.18][this.sliceAxis] + this.spread * 2.24);
    this.applyMaterials();
  }

  setOpacityInput(value: number) {
    const input = this.root.querySelector<HTMLInputElement>('[data-ba-opacity]');
    if (input) input.value = String(value);
    const readout = this.root.querySelector<HTMLElement>('[data-ba-opacity-value]');
    if (readout) readout.textContent = `${faNum(Math.round(value * 100))}٪`;
  }

  displayPath(region: Region) {
    const generic = new Set(['ساختارها', 'نواحی کارکردی', 'ساختار بدون نام']);
    return region.path.filter((part) => part && !generic.has(part));
  }

  // ——— UI ———————————————————————————————————————————————
  private topicQuery = '';
  private searchQuery = '';
  private innerOnly = false;
  private originTopic: ReadingLayer | null = null;
  private restoring = false;
  private readingPositions = new Map<string, { scroll: number; reading: boolean }>();
  private expanded = new Set<number>();

  openTopics(query = '') {
    this.selected = this.activeLayer = this.originTopic = null;
    this.isolated = false;
    this.applyMaterials();
    this.updateUrl('topics');
    const groups = new Set(this.layers.map((layer) => layer.group));
    this.openDrawer(
      `
      <div class="ba-drawer-head"><h2 class="ba-drawer-title">مغز در زندگی روزمره</h2>
      ${iconButton('close', 'بستن', 'class="ba-close" data-ba-close')}</div>
      <label class="ba-search">
        <span class="sr-only">جست‌وجوی موضوع یا ساختار</span>
        <input type="search" data-topic-search placeholder="موضوع یا ساختار، مثلاً ADHD یا هیپوکامپ" autocomplete="off">
      </label>
      ${[...groups]
        .map(
          (group) => `<section data-topic-group>
        <h3 class="ba-list-label">${this.esc(group)}</h3>
        <div class="ba-topic-grid">${this.layers
          .filter((layer) => layer.group === group)
          .map(
            (layer) => `<button class="ba-topic" data-topic="${layer.id}">
          <strong>${this.esc(layer.label)}</strong>${this.esc(layer.example)}</button>`,
          )
          .join('')}</div>
        </section>`,
        )
        .join('')}
      <p class="ba-desc" role="status" data-topic-empty hidden>موضوعی پیدا نشد. نام دیگری را امتحان کنید.</p>
    `,
      'close',
      true,
    );
    const input = this.root.querySelector<HTMLInputElement>('[data-topic-search]')!;
    const normalize = (value: string) =>
      value
        .toLowerCase()
        .replace(/ي/g, 'ی')
        .replace(/ك/g, 'ک')
        .replace(/[\s\u200c\u064b-\u065f\/-]/g, '');
    const entries = this.layers.map((layer) => {
      const names = layer.codes.flatMap((code) => {
        const region = this.byCode.get(code);
        return region ? [region.fa, englishName(region)] : [];
      });
      return {
        button: this.root.querySelector<HTMLButtonElement>(`[data-topic="${layer.id}"]`)!,
        terms: [layer.label, layer.english, layer.aliases || '', layer.group, ...names].map(
          (term) => normalize(term || ''),
        ),
      };
    });
    const filter = () => {
      this.topicQuery = input.value;
      const q = normalize(input.value);
      for (const { button, terms } of entries)
        button.hidden = !terms.some((term) => term.includes(q));
      this.root.querySelectorAll<HTMLElement>('[data-topic-group]').forEach((group) => {
        group.hidden = !group.querySelector('[data-topic]:not([hidden])');
      });
      this.root.querySelector<HTMLElement>('[data-topic-empty]')!.hidden = entries.some(
        (entry) => !entry.button.hidden,
      );
    };
    input.value = query;
    input.oninput = filter;
    filter();
  }

  openDrawer(html: string, focus?: 'search' | 'close' | null, sheet = false) {
    const drawer = this.root.querySelector<HTMLElement>('[data-ba-drawer]');
    const body = this.root.querySelector<HTMLElement>('[data-ba-drawer-body]');
    if (!drawer || !body) return;
    drawer.classList.toggle('ba-sheet', sheet);
    this.root.classList.toggle('has-topics', sheet);
    this.root.querySelector('[data-topics]')?.setAttribute('aria-expanded', String(sheet));
    drawer.hidden = false;
    body.innerHTML = html;
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      body.animate(
        [
          { opacity: 0, transform: 'translateY(16px)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 280, easing: 'cubic-bezier(.2,.75,.25,1)' },
      );
    }
    if (body.querySelector('[data-english]')) this.annotate?.(body);
    this.english.bind(body);
    if (sheet) {
      const header = body.querySelector<HTMLElement>('.ba-drawer-head')!;
      header.onpointerdown = (event) => {
        if ((event.target as Element).closest('button')) return;
        header.setPointerCapture(event.pointerId);
        const start = event.clientY;
        let distance = 0;
        drawer.style.transition = 'none';
        header.onpointermove = (move) => {
          distance = Math.max(0, move.clientY - start);
          drawer.style.transform = `translateY(${distance}px)`;
        };
        header.onlostpointercapture = () => {
          header.onpointermove = null;
          drawer.style.transition = drawer.style.transform = '';
          if (distance > 60) this.closeDrawer();
        };
      };
    }
    const position = body.querySelector('.ba-reading, [data-topic-search], [data-ba-search]')
      ? this.readingPositions.get(location.hash)
      : undefined;
    if (position?.reading) body.querySelector('details.ba-reading')?.setAttribute('open', '');
    body.scrollTop = position?.scroll ?? 0;
    body.querySelector('[data-ba-close]')?.addEventListener('click', () => this.closeDrawer());
    body.querySelectorAll<HTMLElement>('[data-topic]').forEach((button) => {
      button.onclick = () => {
        const layer = this.layers.find((item) => item.id === button.dataset.topic);
        if (layer) {
          if (
            button.hasAttribute('data-return-topic') &&
            history.state?.from === '#topic-' + layer.id
          )
            history.back();
          else if (this.activeLayer === layer && location.hash === '#topic-' + layer.id)
            this.openLayer(layer);
          else this.selectLayer(layer);
        }
      };
    });
    requestAnimationFrame(() => {
      if (this.root.classList.contains('has-panel')) drawer.classList.add('is-open');
    });
    this.root.classList.add('has-panel');
    this.hideHover();
    const search = body.querySelector<HTMLInputElement>('[data-ba-search]');
    if (search) {
      search.focus({ preventScroll: true });
      search.addEventListener('input', () => this.renderResults(search.value));
    }
    if (focus === 'close') {
      body.querySelector<HTMLElement>('[data-ba-close]')?.focus({ preventScroll: true });
    }
    body.querySelectorAll<HTMLElement>('[data-ba-pick]').forEach((button) => {
      button.addEventListener('click', () => {
        const region = this.byCode.get(button.dataset.baPick || '');
        if (region) this.selectRegion(region);
      });
    });
    body.querySelector('[data-ba-back]')?.addEventListener('click', () => this.openSearch());
    body.querySelector('[data-ba-clear]')?.addEventListener('click', () => this.clearSelection());
    body.querySelector('[data-ba-copy]')?.addEventListener('click', () => {
      if (!this.selected?.code) return;
      const url = `${location.origin}${location.pathname}#${encodeURIComponent(this.selected.code)}`;
      navigator.clipboard?.writeText(url).then(
        () => this.announce('پیوند کپی شد'),
        () => this.announce('کپی نشد'),
      );
    });
    body.querySelectorAll<HTMLElement>('[data-ba-display]').forEach((button) => {
      button.addEventListener('click', () => this.openDisplay());
    });
    body.querySelector('[data-ba-clear-layer]')?.addEventListener('click', () => this.clearLayer());
  }

  closeDrawer() {
    if (!this.restoring) this.saveReading();
    this.english.hide();
    const resume = this.root.querySelector<HTMLButtonElement>('[data-resume]')!;
    const label = this.selected?.fa ?? this.activeLayer?.label;
    resume.hidden = !label;
    resume.textContent = label ? 'ادامهٔ ' + label : '';
    if (['#topics', '#search'].includes(location.hash))
      this.updateUrl(
        this.selected?.code ?? (this.activeLayer ? 'topic-' + this.activeLayer.id : null),
      );
    const drawer = this.root.querySelector<HTMLElement>('[data-ba-drawer]');
    if (!drawer || drawer.hidden) return;
    const body = drawer.querySelector<HTMLElement>('[data-ba-drawer-body]')!;
    if (location.hash && body.querySelector('.ba-reading')) {
      this.readingPositions.set(location.hash, {
        scroll: body.scrollTop,
        reading: !!body.querySelector('.ba-reading[open]'),
      });
    }
    drawer.classList.remove('is-open');
    this.hideHover();
    this.root.classList.remove('has-panel', 'has-topics');
    this.root.querySelector('[data-topics]')?.setAttribute('aria-expanded', 'false');
    this.canvas.focus({ preventScroll: true });
    window.setTimeout(() => {
      if (!drawer.classList.contains('is-open')) drawer.hidden = true;
    }, 280);
  }

  openSearch() {
    this.updateUrl('search');
    const html = `
      <div class="ba-drawer-head">
        <div>
          <p class="ba-eyebrow">فهرست ساختارها</p>
          <h2 class="ba-drawer-title">کجای مغز؟</h2>
        </div>
        ${iconButton('close', 'بستن', 'class="ba-close" data-ba-close')}
      </div>
      <label class="ba-search">
        <span class="sr-only">جست‌وجوی ساختار</span>
        <input type="search" data-ba-search placeholder="مثلاً هیپوکامپ، آمیگدال، تالاموس" autocomplete="off" />
      </label>
      <p class="ba-list-label">شروع از اینجا</p>
      <div class="ba-chips ba-suggest">
        ${SUGGESTED.map((code) => this.byCode.get(code))
          .filter((region): region is Region => !!region)
          .map(
            (region) =>
              `<button class="ba-chip" type="button" data-ba-pick="${this.esc(
                region.code || '',
              )}">${this.esc(region.fa)}</button>`,
          )
          .join('')}
      </div>
      <div class="ba-segment" role="group" aria-label="عمق ساختار">
        <button data-depth="all">همهٔ ساختارها</button>
        <button data-depth="inner">فقط ساختارهای درونی</button>
      </div>
      <div class="ba-results" data-ba-results></div>
      <p class="ba-drawer-foot">${faNum(this.meshRegions.length)} ساختار سه‌بعدی · مدل پایه: Neurotorium</p>
    `;
    this.openDrawer(html);
    const input = this.root.querySelector<HTMLInputElement>('[data-ba-search]')!;
    input.value = this.searchQuery;
    this.root.querySelectorAll<HTMLButtonElement>('[data-depth]').forEach((button) => {
      button.onclick = () => {
        this.innerOnly = button.dataset.depth === 'inner';
        this.renderResults(input.value);
      };
    });
    this.renderResults(this.searchQuery);
    this.root.querySelector<HTMLElement>('[data-ba-drawer-body]')!.scrollTop =
      this.readingPositions.get('#search')?.scroll ?? 0;
  }

  renderResults(query: string) {
    const results = this.root.querySelector<HTMLElement>('[data-ba-results]');
    if (!results) return;
    this.searchQuery = query;
    this.root
      .querySelectorAll('[data-depth]')
      .forEach((button) =>
        button.setAttribute(
          'aria-pressed',
          String((button.getAttribute('data-depth') === 'inner') === this.innerOnly),
        ),
      );
    const q = query.trim().toLowerCase();
    results.replaceChildren();

    if (!q && !this.innerOnly) {
      const tree = document.createElement('div');
      tree.className = 'ba-tree';
      const renderNodes = (regions: Region[], depth: number, parent: HTMLElement) => {
        regions.forEach((region) => {
          const row = document.createElement('div');
          row.className = 'ba-tree-row';
          row.style.setProperty('--depth', String(depth));

          const hasChildren = region.children.some((child) => child.model || child.children.length);
          let groupLabel: HTMLButtonElement | null = null;
          if (region.model) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'ba-entry';
            button.dataset.baPick = region.code || '';
            button.innerHTML = `<span class="ba-entry-fa">${this.esc(region.fa)}</span>${
              region.latin
                ? `<span class="ba-entry-la" dir="ltr">${this.esc(region.latin)}</span>`
                : ''
            }`;
            button.addEventListener('click', () => {
              if (region.code) {
                const found = this.byCode.get(region.code);
                if (found) this.selectRegion(found);
              }
            });
            row.appendChild(button);
          } else {
            const label = document.createElement('button');
            label.type = 'button';
            label.className = 'ba-group-label ba-group-label--button';
            label.textContent = region.fa;
            label.setAttribute('aria-expanded', 'false');
            groupLabel = label;
            row.appendChild(label);
          }

          if (hasChildren) {
            const toggle = document.createElement('button');
            toggle.type = 'button';
            toggle.className = 'ba-tree-toggle';
            toggle.setAttribute('aria-expanded', 'false');
            toggle.innerHTML = icon('chevron', 14);
            row.appendChild(toggle);

            const children = document.createElement('div');
            children.className = 'ba-tree-children';
            children.hidden = true;
            renderNodes(region.children, depth + 1, children);

            const setOpen = (open: boolean) => {
              if (open) this.expanded.add(region.id);
              else this.expanded.delete(region.id);
              toggle.setAttribute('aria-expanded', String(open));
              toggle.classList.toggle('is-open', open);
              const label = (open ? 'بستن ' : 'باز کردن ') + region.fa;
              toggle.setAttribute('aria-label', label);
              toggle.dataset.tip = label;
              children.hidden = !open;
              groupLabel?.setAttribute('aria-expanded', String(open));
            };
            setOpen(this.expanded.has(region.id));
            toggle.addEventListener('click', () =>
              setOpen(toggle.getAttribute('aria-expanded') !== 'true'),
            );
            groupLabel?.addEventListener('click', () =>
              setOpen(toggle.getAttribute('aria-expanded') !== 'true'),
            );

            parent.appendChild(row);
            parent.appendChild(children);
            return;
          }
          parent.appendChild(row);
        });
      };
      renderNodes(this.data?.regions ?? [], 0, tree);
      results.appendChild(tree);
      return;
    }

    const rank = (region: Region) => {
      const fa = region.fa.toLowerCase();
      if (fa === q) return 0;
      if (fa.startsWith(q)) return 1;
      if (fa.includes(q)) return 2;
      if (`${region.name} ${region.latin}`.toLowerCase().includes(q)) return 3;
      return 4;
    };

    const matches = this.meshRegions
      .filter((region) => {
        if (this.innerOnly && (region.surface || region.external || region.invisible)) return false;
        const haystack =
          `${region.fa} ${region.name} ${region.latin} ${region.path.join(' ')}`.toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => rank(a) - rank(b) || a.fa.length - b.fa.length);

    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'ba-empty';
      empty.textContent = 'چیزی پیدا نشد. نام دیگری را امتحان کنید.';
      results.appendChild(empty);
      return;
    }
    matches.slice(0, this.innerOnly ? matches.length : 40).forEach((region) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ba-entry';
      button.dataset.baPick = region.code || '';
      button.innerHTML = `<span class="ba-entry-fa">${this.esc(region.fa)}</span>
        <span class="ba-entry-path">${this.esc(this.displayPath(region).slice(-2).join(' · '))}</span>
        ${region.latin ? `<span class="ba-entry-la" dir="ltr">${this.esc(region.latin)}</span>` : ''}`;
      button.addEventListener('click', () => {
        if (region.code) {
          const found = this.byCode.get(region.code);
          if (found) this.selectRegion(found);
        }
      });
      results.appendChild(button);
    });
  }

  private englishMarker(english: string, example = '') {
    return `<button type="button" class="ba-en" data-english="${this.esc(english)}"
      data-example="${this.esc(example)}" aria-label="معادل انگلیسی" dir="ltr">EN</button>`;
  }

  openDetail(region: Region, topic: ReadingLayer | null) {
    const layers = this.layers.filter((item) => item.codes.includes(region.code || ''));
    const path = this.displayPath(region);
    const related = this.byCode.get(region.next);
    const medial = region.code === '1.1.1.1.3' || region.code === '1.1.1.1.1';
    const html = `
      <div class="ba-drawer-head">
      ${topic ? `<button class="ba-text-button" data-return-topic data-topic="${topic.id}">بازگشت به ${this.esc(topic.label)}</button>` : '<p class="ba-eyebrow">' + this.esc(path.slice(-2).join(' · ') || 'ساختار') + '</p>'}
        ${iconButton('close', 'بستن', 'class="ba-close" data-ba-close')}
      </div>
      <h2 class="ba-detail-title">${this.esc(region.fa)} ${this.englishMarker(englishName(region))}</h2>
      <div class="ba-location" data-location>
        <span style="--selection:${selectionColor}">${medial ? 'سطح داخلی نیمکره‌ها' : 'ناحیهٔ انتخاب‌شده'}</span>
        ${region.surface && this.sliceValue === 1 ? '<button class="ba-text-button" data-reveal></button>' : ''}
      </div>
      ${region.latin ? `<p class="ba-latin" dir="ltr">${this.esc(region.latin)}</p>` : ''}
      <p class="ba-desc">${this.esc(region.description)}</p>
      <details class="ba-reading"><summary>بیشتر بخوانید</summary>
        <p class="ba-desc">${this.esc(region.detail)}</p>
        <p class="ba-desc">${this.esc(region.explore)}</p>
        <p class="ba-example">${this.esc(region.lesson)}</p>
        <a class="ba-text-button" href="${region.reference}" target="_blank" rel="noopener">مرجع آناتومی · NCBI ↗</a>
        ${
          related
            ? `<button class="ba-text-button" data-ba-pick="${related.code}">
          ادامهٔ مسیر در ${this.esc(related.fa)} ←</button>`
            : ''
        }
        ${layers.length ? '<p class="ba-list-label">موضوع‌های مرتبط</p>' : ''}
        <div class="ba-chips">${layers.map((layer) => `<button class="ba-chip" data-topic="${layer.id}">${this.esc(layer.label)}</button>`).join('')}</div>
      </details>
      <a class="ba-text-button" href="/board/?part=${region.code}">${icon('board', 16)}افزودن به تختهٔ آموزش</a>
      <button class="ba-primary" data-isolate>${this.isolated ? 'نمایش در مغز' : 'فقط این ساختار'}</button>
      <div class="ba-return">
        <button class="ba-text-button" data-ba-back>فهرست</button>
        <button class="ba-text-button" data-ba-clear type="button">بازگشت به مغز</button>
        ${iconButton('link', 'کپی پیوند', 'class="ba-text-button" data-ba-copy')}
      </div>
      <p class="ba-drawer-foot">مدل: Neurotorium</p>
    `;
    this.openDrawer(html, 'close');
    const isolate = this.root.querySelector<HTMLButtonElement>('[data-isolate]')!;
    const key = this.root.querySelector<HTMLElement>('[data-location]')!;
    const reveal = key.querySelector<HTMLButtonElement>('[data-reveal]');
    const updateKey = () => {
      key.hidden = this.isolated;
      if (reveal) {
        reveal.textContent = this.revealSelection ? 'نمای بیرونی مغز' : 'نمای شفاف مغز';
      }
    };
    updateKey();
    if (reveal)
      reveal.onclick = () => {
        this.revealSelection = !this.revealSelection;
        this.applyMaterials();
        updateKey();
      };
    isolate.onclick = () => {
      this.isolated = !this.isolated;
      updateKey();
      this.applyMaterials();
      this.focusRegion(region);
      isolate.textContent = this.isolated ? 'نمایش در مغز' : 'فقط این ساختار';
    };
  }

  openLayer(layer: ReadingLayer) {
    const regions = layer.codes
      .map((code) => this.byCode.get(code))
      .filter((region): region is Region => !!region);
    const html = `
      <div class="ba-drawer-head">
        <div>
          <button class="ba-text-button" data-all>همهٔ موضوع‌ها</button>
          <h2 class="ba-drawer-title">${this.esc(layer.label)} ${this.englishMarker(layer.english, layer.exampleEn)}</h2>
        </div>
        ${iconButton('close', 'بستن', 'class="ba-close" data-ba-close')}
      </div>
      <div class="ba-sheet-content">
      <strong class="ba-example">${this.esc(layer.example)}</strong>
      <div class="ba-topic-reading">
      <p class="ba-desc">${this.esc(layer.note)}</p>
      <details class="ba-reading"><summary>بیشتر بخوانید</summary>
        <p class="ba-desc">${this.esc(layer.detail)}</p>
        <strong class="ba-example">${this.esc(layer.question)}</strong>
        <p class="ba-desc">${this.esc(layer.answer)}</p>
        <a class="ba-text-button" href="/encyclopedia/${encodeURIComponent(layer.id)}/">ادامه در دانشنامه ←</a>
        ${layer.source ? `<a href="${this.esc(layer.source)}" class="ba-text-button" target="_blank" rel="noopener">مطالعهٔ منبع علمی ↗</a>` : ''}
      </details>
      </div><div class="ba-topic-regions"><p class="ba-list-label">ساختارهای مرتبط در مدل</p>
      <div class="ba-chips">
        ${regions
          .map(
            (region) =>
              `<button class="ba-chip" type="button" data-ba-pick="${this.esc(
                region.code || '',
              )}">${this.esc(region.fa)}</button>`,
          )
          .join('')}
      </div>
      <p class="ba-drawer-foot">این ساختارها بخشی از شبکه‌های مرتبط‌اند. از این نقشه نمی‌توان برای تشخیص استفاده کرد.</p>
      </div></div><div class="ba-return"><button class="ba-text-button" data-ba-clear-layer type="button">بازگشت به مغز</button></div>
    `;
    this.openDrawer(html, 'close', true);
    this.root
      .querySelector('[data-all]')
      ?.addEventListener('click', () => this.openTopics(this.topicQuery));
  }

  openAbout() {
    const name = this.root.dataset.baName || 'مهدیه گنجی‌منش';
    const email = this.root.dataset.baEmail || 'ganimanesh_mahdieh@yahoo.com';
    const lead = this.root.dataset.baLead || 'روان‌شناس شناختی';
    const location = this.root.dataset.baLocation || 'تهران';
    const html = `
      <div class="ba-drawer-head">
        <div>
          <p class="ba-eyebrow">درباره من</p>
          <h2 class="ba-drawer-title">${this.esc(name)}</h2>
        </div>
        ${iconButton('close', 'بستن', 'class="ba-close" data-ba-close')}
      </div>
      <p class="ba-about-lead">${this.esc(lead)} · ${this.esc(location)}</p>
      <p class="ba-desc">من مهدیه گنجی‌منش هستم. در انستیتو مغز ایماژ با تیم ارزیابی سازمانی روی داده‌های نوار مغز کار می‌کنم و در کلینیک ایماژ مدیریت پروژه‌های آموزشی و درمانی را بر عهده دارم.</p>
      <div class="ba-detail-actions">
        <a class="ba-text-button" href="/about/">سوابق و پژوهش‌های من</a>
        <a class="ba-text-button" href="mailto:${this.esc(email)}">ایمیل به من</a>
      </div>
      <p class="ba-desc">کارشناسی روان‌شناسی را در دانشکده رفاه و کارشناسی ارشد علوم شناختی را با گرایش روان‌شناسی شناختی در مؤسسه علوم شناختی گذراندم. در پایان‌نامه‌ام به این پرداختم که هدف ما از انجام یک کار چه ارتباطی با پیدا کردن چند پاسخ متفاوت یا رسیدن به یک پاسخ مشخص دارد.</p>
      <p class="ba-desc">در این اطلس می‌توانید از تجربه‌ای آشنا مثل تمرکز در یک جمع شلوغ شروع کنید، بخش‌های مرتبط مغز را ببینید و بعد با نمونه‌های واقعی ثبت امواج مغز آشنا شوید.</p>
      <a class="ba-text-button" href="/encyclopedia/eeg/">نمونه‌های تحلیل نوار مغز</a>
      <p class="ba-drawer-foot">مدل‌های سه‌بعدی و داده‌ی پایه: Neurotorium · برای نمونهٔ پژوهشی</p>
    `;
    this.openDrawer(html, 'close');
  }

  get revealLayer() {
    return (
      this.sliceValue === 1 &&
      !this.spread &&
      (this.enabled.has('fluid') || this.enabled.has('arteries') || this.enabled.has('nerves'))
    );
  }

  private async enableLayer(key: Layer, enabled: boolean): Promise<void> {
    const wasHead = this.showingHead;
    if (enabled) this.enabled.add(key);
    else this.enabled.delete(key);
    if (key === 'microvessels') {
      if (enabled) this.appearance = 'tissue';
      this.applyMaterials();
      return;
    }
    if (key !== 'veins' && key !== 'fluid') {
      const previous = this.selected ? this.fitRadius : this.home.radius;
      this.updateHome();
      if (this.hasInteracted)
        this.goal.radius *= (this.selected ? this.fitRadius : this.home.radius) / previous;
    }
    if (wasHead !== this.showingHead) {
      copyCam(this.home, this.goal);
      this.goal.radius = this.spreadRadius;
    }
    this.rescaleSlice();
    if (!enabled) return;
    if (key !== 'fluid' && key !== 'arteries' && key !== 'nerves') {
      try {
        await this.overlays.load(key);
      } catch (error) {
        console.warn(error);
        if (this.enabled.has(key)) {
          void this.enableLayer(key, false);
          this.root.querySelector('[data-ba-busy]')!.textContent =
            'بارگیری لایه ناموفق بود. دوباره تلاش کنید.';
          this.root.classList.add('load-error');
          setTimeout(() => this.root.classList.remove('load-error'), 4000);
        }
      }
    } else if (!(await this.ensureInternal())) {
      return this.enableLayer(key, false);
    }
    this.applyMaterials();
  }

  openDisplay() {
    this.openDrawer(
      `
      <div class="ba-drawer-head">
        <h2 class="ba-drawer-title">تنظیم نمایش</h2>
        ${iconButton('close', 'بستن', 'class="ba-close" data-ba-close')}
      </div>
      <div class="ba-control">
        <span>بافت و رنگ</span>
        <div class="ba-segment">
          <button data-style="tissue">بافت مغز</button>
          <button data-style="regions">ناحیه‌ها</button>
          <button data-style="paper">مدادی</button>
        </div>
        <button class="ba-text-button" data-scan>مشاهدهٔ اسکن واقعی مغز ↗</button>
      </div>
      <details class="ba-control ba-anatomy" ${this.enabled.size ? 'open' : ''}>
        <summary>
          <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
            <path d="m2 6 8-4 8 4-8 4zM2 10l8 4 8-4M2 14l8 4 8-4"/>
          </svg>
          لایه‌های آناتومی <b data-count></b>
        </summary>
        ${Object.entries(anatomy)
          .map(
            ([key, label]) =>
              `${key === 'face' ? '<h4>چهره و سر</h4><small>چهره بازسازی تقریبی از روی دو عکس است. ساختارهای درونی آموزشی‌اند و به این فرد تعلق ندارند. <a href="/brain-atlas/ATTRIBUTION.md" target="_blank" rel="noopener">منابع مدل</a></small>' : key === 'neck' ? '<h4>گردن و نخاع</h4><small>نخاع، ریشه‌های عصبی و مسیر رگ‌های گردن شماتیک هستند.</small>' : ''}
              <label class="ba-layer-choice">${label}<input type="checkbox" role="switch" data-anatomy="${key}"></label>
              ${
                key === 'cranium'
                  ? `<label class="ba-control" data-bone-control hidden>
          <span>کدری جمجمه <b data-bone-value></b></span>
          <input type="range" min="0.08" max="1" step="0.01" value="${this.boneOpacity}" data-bone>
          <small>تطبیق جمجمه با مغز تقریبی است. <a href="/brain-atlas/ATTRIBUTION.md" target="_blank" rel="noopener">BodyParts3D</a></small>
        </label>`
                  : ''
              }
              ${key === 'microvessels' ? '<small data-micro-note hidden>مسیر رگ‌ها در نمای بافت طبیعی شبیه‌سازی شده است.</small>' : ''}
              ${key in headLayers || key === 'microvessels' ? `<input type="range" min="0.04" max="1" step="0.01" data-alpha="${key}" aria-label="کدری ${label}" value="${this.overlays.opacity.get(key as Layer) ?? 1}" hidden>` : ''}`,
          )
          .join('')}
        <small data-fixed-note hidden>برای نمایش پوشش‌های مغز فاصله را به صفر برگردانید.</small>
        <small data-vein-note hidden>مسیر وریدهای سطحی شماتیک است.</small>
        <small data-fade-note hidden>پوسته برای دیدن لایه‌های درونی کم‌رنگ شده است.</small>
      </details>
      <label class="ba-control" data-light-control>
        <span>نور بافت <b data-light-value></b></span>
        <input type="range" min="0.55" max="1.45" step="0.01" value="${this.tissue.light.value}" data-light>
      </label>
      <label class="ba-control">
        <span>فاصلهٔ ساختارها <b data-distance></b></span>
        <input type="range" min="0" max="1" step="0.01" value="${this.spread}" data-spread>
      </label>
      <label class="ba-control">
        <span>کدری پوسته <b data-ba-opacity-value></b></span>
        <input type="range" min="0" max="1" step="0.01" value="${this.surfaceOpacity}" data-ba-opacity>
      </label>
      <div class="ba-control">
        <span>برش مغز <button class="ba-text-button" data-whole>بدون برش</button></span>
        <div class="ba-segment" role="group" aria-label="صفحه برش">
          <button data-ba-plane="0">سهمی</button>
          <button data-ba-plane="1">افقی</button>
          <button data-ba-plane="2">تاجی</button>
        </div>
        <input type="range" min="-0.95" max="1" step="0.01" value="${this.sliceValue}" aria-label="محل برش" data-ba-slice>
        <label class="ba-layer-choice" hidden>
          نمایش کامل ساختارهای درونی<input type="checkbox" role="switch" data-open-cut>
        </label>
        <label class="ba-layer-choice">شدت اصلی MRI · سیاه و سفید<input type="checkbox" role="switch" data-t1></label>
        <a class="ba-text-button" data-mri href="/mri/">مقایسهٔ سه برش MRI ←</a>
        <small data-section-note role="status" hidden></small>
      </div>
      <div class="ba-return"><button class="ba-text-button" data-ba-reset>${icon('reset', 16)}بازنشانی نمایش</button></div>
      <details class="ba-control ba-anatomy">
        <summary>پایان سوررئال · چرخ گوشت دستی</summary>
        <small>این نمایش تخیلی شامل تصاویر دلخراش از خرد شدن بافت مغز است و جنبهٔ آموزشی ندارد.</small>
        <button class="ba-text-button" data-grind>شروع چرخ کردن</button>
      </details>
    `,
      'close',
    );
    const input = (selector: string) => this.root.querySelector<HTMLInputElement>(selector)!;
    const play = input('[data-grind]');
    play.onclick = async () => {
      play.disabled = true;
      try {
        const { grinder, ready } = await this.preloadGrinder();
        await ready;
        if (!play.isConnected || !this.root.classList.contains('has-panel')) return;
        this.closeDrawer();
        grinder(this, this.callout);
      } catch (error) {
        console.error(error);
        play.textContent = 'تلاش دوباره';
      } finally {
        play.disabled = false;
      }
    };
    input('[data-scan]').onclick = () => {
      this.root.querySelector<HTMLDialogElement>('[data-specimen]')!.showModal();
    };
    this.root.querySelector<HTMLButtonElement>('[data-play-scan]')!.onclick = () => {
      const dialog = this.root.querySelector<HTMLDialogElement>('[data-specimen]')!;
      const frame = document.createElement('iframe');
      frame.title = 'Human Brain · RISD Nature Lab';
      frame.src =
        'https://sketchfab.com/models/06dd00c44ebd4b4c86475c6c5c33d500/embed?autostart=1&ui_infos=0';
      frame.allowFullscreen = true;
      dialog.querySelector('[data-scan-frame]')!.replaceChildren(frame);
      dialog.classList.add('playing');
    };
    const choices = this.root.querySelectorAll<HTMLInputElement>('[data-anatomy]');
    const bone = input('[data-bone]');
    const light = input('[data-light]');
    const opacity = input('[data-ba-opacity]');
    const grayscale = input('[data-t1]');
    grayscale.checked = this.sections.grayscale;
    grayscale.onchange = () => {
      this.sections.grayscale = grayscale.checked;
      if (this.sliceValue === 1) cut(this.sliceAxis, 0);
      saveDisplay(this);
      this.invalidate();
    };
    const slice = input('[data-ba-slice]');
    const spread = input('[data-spread]');
    const openCut = input('[data-open-cut]');
    openCut.onchange = () => {
      this.sections.open = openCut.checked;
      saveDisplay(this);
      this.applyMaterials();
    };
    const styles = this.root.querySelectorAll<HTMLButtonElement>('[data-style]');
    const alphas = this.root.querySelectorAll<HTMLInputElement>('[data-alpha]');
    alphas.forEach(
      (slider) =>
        (slider.oninput = () => {
          this.overlays.opacity.set(slider.dataset.alpha as Layer, Number(slider.value));
          saveDisplay(this);
          this.applyMaterials();
        }),
    );
    const sync = () => {
      saveDisplay(this);
      alphas.forEach(
        (slider) => (slider.hidden = !this.enabled.has(slider.dataset.alpha as Layer)),
      );
      choices.forEach(
        (choice) => (choice.checked = this.enabled.has(choice.dataset.anatomy as Layer)),
      );
      input('[data-count]').textContent = this.enabled.size ? faNum(this.enabled.size) : '';
      input('[data-bone-control]').hidden = !this.enabled.has('cranium');
      input('[data-bone-value]').textContent = faNum(Math.round(this.boneOpacity * 100)) + '٪';
      input('[data-light-control]').hidden = this.appearance !== 'tissue';
      input('[data-light-value]').textContent =
        faNum(Math.round(this.tissue.light.value * 100)) + '٪';
      input('[data-fixed-note]').hidden =
        !this.spread ||
        !(this.enabled.has('veins') || (!this.showingHead && this.enabled.has('cranium')));
      input('[data-micro-note]').hidden = !this.enabled.has('microvessels');
      input('[data-vein-note]').hidden = !this.enabled.has('veins');
      input('[data-fade-note]').hidden = !this.revealLayer;
      styles.forEach((button) =>
        button.setAttribute('aria-pressed', String(button.dataset.style === this.appearance)),
      );
      this.root.querySelector('[data-distance]')!.textContent =
        faNum(Math.round(this.spread * 100)) + '٪';
      this.setOpacityInput(this.surfaceOpacity);
      slice.value = String(this.sliceValue);
      const mri = this.root.querySelector<HTMLAnchorElement>('[data-mri]')!;
      // The plane is in atlas XYZ, whereas the volume is RAS (XZY).
      const axis = [0, 2, 1][this.sliceAxis];
      const mm = Math.round(this.plane.constant * [77, 70, 68][axis] + [0, -13.5, 3.5][axis]);
      const linked =
        this.sliceValue < 1 &&
        !this.spread &&
        mm >= [-75, -110, -72][axis] &&
        mm <= [75, 77, 83][axis];
      mri.href = linked ? '/mri/?' + 'xyz'[axis] + '=' + mm : '/mri/';
      mri.textContent = linked
        ? 'همین برش در MRI · ' + 'XYZ'[axis] + ' = ' + mm + ' mm'
        : 'مقایسهٔ سه برش MRI ←';
      this.updateSectionNote();
      grayscale.checked = this.sections.grayscale;
      openCut.checked = this.sections.open;
      openCut.parentElement!.hidden = this.sliceValue === 1;
      this.root
        .querySelectorAll<HTMLElement>('[data-ba-plane]')
        .forEach((button) =>
          button.setAttribute(
            'aria-pressed',
            String(this.sliceValue < 1 && Number(button.dataset.baPlane) === this.sliceAxis),
          ),
        );
    };
    const update = () => {
      if (this.selected || this.activeLayer) {
        this.selected = this.activeLayer = this.originTopic = null;
        this.isolated = false;
        this.updateUrl(null);

        this.resetCamera();
      }
      if (this.sliceValue < 1 || this.surfaceOpacity < 1 || this.spread > 0)
        void this.ensureInternal();
      this.rescaleSlice();
      sync();
    };
    styles.forEach(
      (button) =>
        (button.onclick = () => {
          this.appearance = button.dataset.style!;
          if (this.appearance !== 'tissue') this.enabled.delete('microvessels');
          this.applyMaterials();
          sync();
        }),
    );
    choices.forEach((choice) => {
      choice.onchange = () => {
        if (this.selected || this.activeLayer) this.clearSelection({ close: false });
        const loading = this.enableLayer(choice.dataset.anatomy as Layer, choice.checked);
        sync();
        loading.then(() => {
          if (choice.isConnected) sync();
        });
      };
    });
    bone.oninput = () => {
      this.boneOpacity = Number(bone.value);
      this.applyMaterials();
      sync();
    };
    light.oninput = () => {
      this.tissue.light.value = Number(light.value);
      this.invalidate();
      sync();
    };
    opacity.oninput = () => {
      this.surfaceOpacity = Number(opacity.value);
      update();
    };
    spread.oninput = () => {
      this.spread = Number(spread.value);
      update();
      this.hasInteracted = true;
      this.goal.radius = this.spreadRadius;
    };
    const cut = (axis: number, value: number) => {
      const align = this.sliceValue === 1 || axis !== this.sliceAxis;
      this.sliceAxis = axis;
      this.sliceValue = value;
      update();
      if (align) this.alignSlice();
    };
    slice.oninput = () => cut(this.sliceAxis, Number(slice.value));
    this.root.querySelectorAll<HTMLElement>('[data-ba-plane]').forEach((button) => {
      button.onclick = () => cut(Number(button.dataset.baPlane), 0);
    });
    input('[data-whole]').onclick = () => {
      this.sliceValue = 1;
      update();
    };
    input('[data-ba-reset]').onclick = () => this.resetAll();
    sync();
  }

  private alignSlice() {
    this.hasInteracted = true;
    this.goal.theta = this.sliceAxis === 0 ? 1.03 : 0.43;
    this.goal.phi = this.sliceAxis === 1 ? 0.47 : 1.23;
  }

  resetAll() {
    this.enabled.clear();
    this.overlays.opacity.clear();
    this.sections.open = this.sections.grayscale = false;
    this.boneOpacity = 0.58;
    this.tissue.light.value = 1;
    this.updateHome();
    this.sliceAxis = 0;
    this.sliceValue = 1;
    this.spread = 0;
    this.appearance = 'tissue';
    this.surfaceOpacity = 1;
    this.clearSelection();
    saveDisplay(this);
  }

  announce(text: string) {
    const live = this.root.querySelector<HTMLElement>('[data-ba-live]');
    if (live) {
      live.textContent = '';
      window.setTimeout(() => {
        live.textContent = text;
      }, 40);
    }
  }

  updateUrl(code: string | null) {
    const base = location.pathname + location.search;
    if (this.restoring) return;
    const hash = code ? '#' + encodeURIComponent(code) : '';
    if (location.hash === hash) return;
    this.saveReading();
    history.pushState({ from: location.hash, topic: this.originTopic?.id }, '', base + hash);
  }

  private saveReading() {
    const body = this.root.querySelector('[data-ba-drawer-body]');
    if (
      !location.hash ||
      !this.root.classList.contains('has-panel') ||
      !body?.querySelector('.ba-reading, [data-topic-search], [data-ba-search]')
    )
      return;
    const view = { scroll: body.scrollTop, reading: !!body.querySelector('.ba-reading[open]') };
    this.readingPositions.set(location.hash, view);
    history.replaceState(
      {
        ...history.state,
        ...view,
        search: this.searchQuery,
        query: this.topicQuery,
        inner: this.innerOnly,
        expanded: [...this.expanded],
      },
      '',
    );
  }

  readHash() {
    const code = location.hash.slice(1);
    const state = history.state ?? {};
    this.restoring = true;
    try {
      this.originTopic = this.layers.find((layer) => layer.id === state.topic) ?? null;
      this.activeLayer = this.selected = null;
      this.isolated = false;
      this.applyMaterials();
      this.topicQuery = state.query ?? this.topicQuery;
      if (state.scroll !== undefined) this.readingPositions.set(location.hash, state);
      const region = this.byCode.get(code);
      const topic = this.layers.find((layer) => 'topic-' + layer.id === code);
      if (region?.model) this.selectRegion(region);
      else if (topic) this.selectLayer(topic);
      else if (code === 'topics') this.openTopics(state.query ?? this.topicQuery);
      else if (code === 'search') {
        this.searchQuery = state.search ?? this.searchQuery;
        this.innerOnly = state.inner ?? this.innerOnly;
        this.expanded = new Set(state.expanded ?? this.expanded);
        this.openSearch();
      } else if (this.root.classList.contains('is-ready')) this.clearSelection();
      const body = this.root.querySelector<HTMLElement>('[data-ba-drawer-body]')!;
      if (state.reading) body.querySelector('details.ba-reading')?.setAttribute('open', '');
      body.scrollTop = state.scroll ?? this.readingPositions.get(location.hash)?.scroll ?? 0;
    } finally {
      this.restoring = false;
    }
  }

  // ——— pointer + keyboard ———————————————————————————————
  bindEvents() {
    const panel = this.root.querySelector('[data-ba-drawer-body]')!;
    let pendingSave = 0;
    const remember = () => {
      clearTimeout(pendingSave);
      pendingSave = window.setTimeout(() => this.saveReading(), 120);
    };
    for (const event of ['scroll', 'input', 'toggle', 'click'])
      panel.addEventListener(event, remember, true);
    window.addEventListener('pagehide', () => this.saveReading());
    const canvas = this.canvas;
    // Once ground, the hero navigation works as usual. Restore the anatomical
    // specimen before opening any section that depends on it.
    this.root.addEventListener(
      'click',
      (event) => {
        if (
          this.root.classList.contains('is-ground') &&
          (event.target as Element).closest('.ba-actions,[data-ba-reset-button],.ba-topics,.ba-sub')
        )
          this.finale?.close();
      },
      true,
    );
    const launch = this.root.querySelector<HTMLButtonElement>('[data-eeg]')!;
    launch.onclick = async () => {
      if (this.lab || !this.root.classList.contains('is-ready')) return;
      launch.disabled = true;
      try {
        const { showcase } = await import('./eeg/showcase');
        if (!this.root.classList.contains('has-panel')) this.lab = showcase(this, launch);
      } catch (error) {
        console.error(error);
        launch.textContent = 'تلاش دوباره برای EEG';
      } finally {
        launch.disabled = false;
      }
    };
    this.root.querySelector('[data-resume]')?.addEventListener('click', () => {
      if (this.selected) this.openDetail(this.selected, this.originTopic);
      else if (this.activeLayer) this.openLayer(this.activeLayer);
    });
    this.root
      .querySelector('[data-topics]')
      ?.addEventListener('click', () => this.openTopics(this.topicQuery));
    const specimen = this.root.querySelector<HTMLDialogElement>('[data-specimen]')!;
    specimen.onclose = () => {
      specimen.querySelector('[data-scan-frame]')!.replaceChildren();
      specimen.classList.remove('playing');
    };

    this.root.addEventListener('pointerdown', (event) => {
      if (
        this.callout.pinned &&
        event.target !== canvas &&
        !(event.target as Element).closest('[data-ba-hover]')
      )
        this.hideHover();
    });
    canvas.addEventListener('pointerdown', (event) => {
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (this.pointers.size === 1) {
        this.drag = { x: event.clientX, y: event.clientY, moved: false, id: event.pointerId };
        canvas.setPointerCapture(event.pointerId);
      }
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.pinchDistance = Math.hypot(a.x - b.x, a.y - b.y);
        this.drag = null;
      }
    });

    canvas.addEventListener('pointermove', (event) => {
      const previous = this.pointers.get(event.pointerId);
      if (previous) {
        if (this.pointers.size === 2 && this.brainZoom && this.camera.zoom > 1) {
          this.pan((event.clientX - previous.x) / 2, (event.clientY - previous.y) / 2);
        }
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      }

      if (this.pointers.size) this.invalidate();
      if (event.pointerType === 'touch' && !this.pointers.size) return;
      if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (this.pinchDistance > 0) {
          this.goal.radius = clamp(
            this.goal.radius * (this.pinchDistance / distance),
            this.minZoomDistance,
            this.maxZoomDistance,
          );
          this.hasInteracted = true;
        }
        this.pinchDistance = distance;
        if (!this.callout.pinned) this.hideHover();
        return;
      }

      if (this.drag) {
        const dx = event.clientX - this.drag.x;
        const dy = event.clientY - this.drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 3) this.drag.moved = true;
        if (!this.drag.moved) return;
        if (event.shiftKey && this.brainZoom) this.pan(dx, dy);
        else {
          const speed = 0.0062 / this.camera.zoom;
          this.goal.theta -= dx * speed;
          this.goal.phi = clamp(this.goal.phi - dy * speed, 0.28, Math.PI - 0.28);
        }
        this.drag.x = event.clientX;
        this.drag.y = event.clientY;
        this.hasInteracted = true;
        if (!this.callout.pinned) this.hideHover();
        return;
      }

      if (this.lab || this.callout.pinned) return;
      this.hoverPoint = { x: event.clientX, y: event.clientY };
      if (!this.hoverRaf) {
        this.hoverRaf = requestAnimationFrame(() => {
          this.hoverRaf = 0;
          if (this.hoverPoint) this.updateHover(this.hoverPoint.x, this.hoverPoint.y);
        });
      }
    });

    const end = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      this.invalidate();
      if (this.pointers.size < 2) this.pinchDistance = 0;
      if (!this.lab && this.drag && !this.drag.moved && event.pointerId === this.drag.id) {
        this.pickAt(event.clientX, event.clientY);
      }
      if (event.pointerId === this.drag?.id) this.drag = null;
    };
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', (event) => {
      this.pointers.delete(event.pointerId);
      this.invalidate();
      this.drag = null;
    });
    canvas.addEventListener('pointerleave', () => {
      this.drag = null;
      if (!this.callout.pinned) this.hideHover();
    });

    canvas.addEventListener(
      'wheel',
      (event) => {
        event.preventDefault();
        if (!this.callout.pinned) this.hideHover();
        this.invalidate();
        this.goal.radius = clamp(
          this.goal.radius * Math.exp(event.deltaY * 0.0011),
          this.minZoomDistance,
          this.maxZoomDistance,
        );
        this.hasInteracted = true;
      },
      { passive: false },
    );

    canvas.addEventListener('dblclick', () => this.lab?.recenter());

    this.root.querySelector('[data-ba-search-toggle]')?.addEventListener('click', () => {
      this.openSearch();
    });
    this.root.querySelectorAll('[data-ba-about]').forEach((button) => {
      button.addEventListener('click', () => this.openAbout());
    });
    this.root
      .querySelector('[data-ba-display-button]')
      ?.addEventListener('click', () => this.openDisplay());
    this.root.querySelectorAll<HTMLElement>('[data-zoom]').forEach((button) => {
      button.onclick = () => {
        if (this.finale) return;
        this.hasInteracted = true;
        this.goal.radius = clamp(
          this.goal.radius * Number(button.dataset.zoom),
          this.minZoomDistance,
          this.canRevealGrinder ? this.maxZoomDistance : Math.max(24, this.maxZoomDistance),
        );
        this.invalidate();
      };
    });
    this.root
      .querySelector('[data-ba-reset-button]')
      ?.addEventListener('click', () => this.resetAll());

    window.addEventListener('keydown', (event) => {
      if (this.finale) {
        if (event.key === 'Escape') {
          if (this.callout.pinned) this.callout.hide();
          else this.finale.close();
        }
        return;
      }
      if (event.key === 'Escape' && this.callout.pinned) {
        this.hideHover();
        canvas.focus();
        return;
      }
      if (event.key === 'Escape' && this.english.hide()) return;
      if (specimen.open) return;
      if (this.lab && event.key === 'Escape') return this.lab.close();
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
        if (event.key === 'Escape') this.closeDrawer();
        return;
      }
      if (event.key === 'Escape') {
        const drawer = this.root.querySelector<HTMLElement>('[data-ba-drawer]');
        if (drawer && !drawer.hidden) this.closeDrawer();
        else if (this.selected || this.activeLayer) this.clearSelection();
        return;
      }
      this.invalidate();
      if (event.key.startsWith('Arrow')) event.preventDefault();
      if (event.key === 'ArrowLeft') {
        this.goal.theta += 0.12;
        this.hasInteracted = true;
      } else if (event.key === 'ArrowRight') {
        this.goal.theta -= 0.12;
        this.hasInteracted = true;
      } else if (event.key === 'ArrowUp') {
        this.goal.phi = clamp(this.goal.phi - 0.08, 0.28, Math.PI - 0.28);
      } else if (event.key === 'ArrowDown') {
        this.goal.phi = clamp(this.goal.phi + 0.08, 0.28, Math.PI - 0.28);
      } else if (event.key === '+' || event.key === '=') {
        this.goal.radius = clamp(
          this.goal.radius * 0.9,
          this.minZoomDistance,
          this.maxZoomDistance,
        );
      } else if (event.key === '-' || event.key === '_') {
        this.goal.radius = clamp(
          this.goal.radius * 1.1,
          this.minZoomDistance,
          this.maxZoomDistance,
        );
      } else if (event.key.toLowerCase() === 'r') {
        if (this.lab) this.lab.recenter();
        else this.resetAll();
      }
    });

    window.addEventListener('hashchange', () => {
      this.finale?.close();
      this.lab?.close();
      this.readHash();
    });

    // Mobile browsers can pan the visual viewport without resizing the layout.
    // Move only the search drawer, leaving the WebGL canvas at its current size.
    const viewport = window.visualViewport;
    if (viewport) {
      const drawer = this.root.querySelector<HTMLElement>('[data-ba-drawer]')!;
      const fitSearch = () => {
        const raised = viewport.scale <= 1.01 && this.root.clientHeight - viewport.height > 80;
        drawer.classList.toggle('is-raised', raised);
        if (!raised) return;
        const bottom =
          this.root.getBoundingClientRect().bottom - viewport.offsetTop - viewport.height;
        drawer.style.setProperty('--keyboard-bottom', Math.max(0, bottom) + 'px');
        drawer.style.setProperty('--visible-height', viewport.height + 'px');
      };
      viewport.addEventListener('resize', fitSearch);
      viewport.addEventListener('scroll', fitSearch);
      fitSearch();
    }

    const observer = new ResizeObserver(() => this.resize());
    observer.observe(this.canvas);
  }

  pickAt(clientX: number, clientY: number) {
    const hit = this.raycast(clientX, clientY);
    const region = hit && this.byCode.get(hit);
    if (!region) {
      if (this.callout.pinned) this.hideHover();
      else if (this.selected || this.activeLayer) this.clearSelection();
      return;
    }
    clearTimeout(this.hoverTimer);
    this.hoverPoint = null;
    this.hoveredCode = hit;
    this.applyMaterials();
    this.callout.show(region, true);
    this.announce(region.fa);
  }

  raycast(clientX: number, clientY: number): string | null {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.overlays.blocksPick(this.raycaster, this.plane)) return null;
    const cap = !this.isolated && this.sliceValue < 1 ? this.sections.pick(this.raycaster) : null;
    if (cap) {
      this.raycaster.ray.intersectPlane(this.plane, this.hitPoint);
      if (!this.sections.open) return cap;
    }
    const targets = this.pickables.filter((mesh) => {
      const mat = mesh.material as THREE.Material;
      return (
        mat.visible && mat.opacity >= (this.byCode.get(mesh.userData.code)?.surface ? 0.5 : 0.12)
      );
    });
    const intersections = this.raycaster.intersectObjects(targets, false);
    for (const intersection of intersections) {
      const mesh = intersection.object as THREE.Mesh;
      const code = mesh.userData.code as string | undefined;
      if (!code) continue;
      const region = this.byCode.get(code);
      if (!region) continue;
      const material = mesh.material as THREE.MeshMatcapMaterial;
      if (material.clippingPlanes && this.plane.distanceToPoint(intersection.point) < 0) continue;
      if (material.opacity < 0.12) continue;
      // A revealed nucleus can sit in front of the cut face.
      if (cap && intersection.distance > this.raycaster.ray.origin.distanceTo(this.hitPoint))
        return cap;
      this.hitPoint.copy(intersection.point);
      return code;
    }
    return cap;
  }

  updateHover(clientX: number, clientY: number) {
    const code = this.raycast(clientX, clientY);
    if (code === this.hoveredCode) {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = 0;
      this.pendingHover = null;
      return;
    }
    if (this.hoverTimer && this.pendingHover === code) return;
    clearTimeout(this.hoverTimer);
    this.pendingHover = code;
    // Ignore tiny seams crossed while moving between folds. Clicking always
    // bypasses this delay, including when the pointer has just entered.
    this.hoverTimer = window.setTimeout(
      () => {
        this.hoverTimer = 0;
        this.pendingHover = null;
        if (this.callout.pinned) return;
        const region = code && this.byCode.get(code);
        if (!region) return this.hideHover();
        this.hoveredCode = code;
        this.applyMaterials();
        this.callout.show(region, false);
        this.canvas.style.cursor = 'pointer';
      },
      code ? 45 : 75,
    );
  }

  private pendingHover: string | null = null;

  hideHover() {
    clearTimeout(this.hoverTimer);
    this.hoverTimer = 0;
    this.pendingHover = null;
    this.hoverPoint = null;
    if (!this.hoveredCode) return;
    this.hoveredCode = null;
    this.callout.hide();
    this.applyMaterials();
    this.canvas.style.cursor = 'grab';
  }

  esc(value: string) {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

export function initBrainAtlas(root: HTMLElement) {
  if (root.dataset.baReady === '1') return;
  root.dataset.baReady = '1';
  const atlas = new BrainAtlas(root);
  atlas.start();
  (window as unknown as { __brainAtlas?: BrainAtlas }).__brainAtlas = atlas;
  return atlas;
}
