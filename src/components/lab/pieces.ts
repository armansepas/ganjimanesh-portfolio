import { rotate } from './rotation';
import * as THREE from 'three';
import { Tissue } from '../atlas/tissue';
import { tissueColor } from '../atlas/layers';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Region, AtlasData } from '../atlas/brain-atlas';

export type Piece = {
  group?: string;
  id: string;
  code: string;
  x: number;
  y: number;
  rx: number;
  ry: number;
  rz?: number;
  initialYaw?: number;
  scale: number;
};
export type View = { x: number; y: number; zoom: number };
// Include identifiable deep structures that can be lifted out after the cortex.
const innerParts = new Set([
  '1.1.5.0.0',
  '1.1.5.1.0',
  '1.1.4.3.3',
  '1.1.6.5.0',
  '1.1.6.4.2.1',
  '3.4.0.0.0',
  '3.2.0.0.0',
  '2.1.0.0.0',
  '2.3.0.0.0',
  '4.0.0.0.0',
  '4.1.0.0.0',
  '4.2.0.0.0',
  '4.3.0.0.0',
]);
const palette: Record<string, string> = {
  '111': '#e6967f',
  '112': '#edc175',
  '113': '#b598cb',
  '114': '#75bcb1',
  '115': '#f8e4ba',
  '2': '#d69a70',
  '4': '#c29d87',
  '7': '#cd6151',
  '6': '#e3b14d',
  '5': '#6fa5bf',
};
export async function createPieces(canvas: HTMLCanvasElement) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [atlas, ...packs] = await Promise.all([
    fetch('/brain-atlas/atlas.json').then((r) => r.json() as Promise<AtlasData>),
    ...['surface', 'internal', 'cortex', 'solid'].map((name) =>
      loader.loadAsync('/brain-atlas/' + name + (name === 'cortex' ? '.glb?v=2' : '.glb')),
    ),
  ]);
  const regions = new Map<string, Region>();
  function visit(r: Region) {
    if (r.model && r.code) regions.set(r.code.replaceAll('.', ''), r);
    r.children.forEach(visit);
  }
  atlas.regions.forEach(visit);
  const scene = new THREE.Scene(),
    camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 72000);
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const tissue = new Tissue();
  const specimenMatrices = new Map<THREE.BufferGeometry, THREE.Matrix4>();
  const groups = new Map<string, THREE.Group>();
  const assembled: Piece[] = [];
  const envelope = new THREE.Box3().setFromObject(packs[0].scene);
  const center = envelope.getCenter(new THREE.Vector3());
  const scale = 2.35 / Math.max(...envelope.getSize(new THREE.Vector3()).toArray());
  const specimen = new THREE.Matrix4()
    .makeScale(scale, scale, scale)
    .setPosition(center.clone().multiplyScalar(-scale));
  const angle = -1.24;

  const solids = new Map<string, THREE.Group>();
  const solidPack = packs.pop()!;
  const detailed = new Set<string>();
  [...packs.reverse(), solidPack].forEach(({ scene: pack }, index) => {
    const solid = pack === solidPack.scene;
    const collection = solid ? solids : groups;
    pack.updateMatrixWorld(true);
    pack.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const id = child.parent!.name,
        region = regions.get(id);
      if (!region || (!solid && index !== 0 && detailed.has(id))) return;
      if (index === 0) detailed.add(id);
      const code = region.code!;
      let group = collection.get(code);
      if (!group) {
        group = new THREE.Group();
        collection.set(code, group);
      }
      const geom = child.geometry;
      if ((solid || index === 0) && geom.hasAttribute('color'))
        geom.setAttribute('visibility', geom.getAttribute('color'));
      if (solid) {
        const colors = geom.getAttribute('color');
        const depth = new Uint8Array(colors.count);
        for (let i = 0; i < colors.count; i++) depth[i] = Math.round(colors.getY(i) * 255);
        geom.setAttribute('core', new THREE.BufferAttribute(depth, 1, true));
      }
      specimenMatrices.set(geom, specimen.clone().multiply(child.matrixWorld));
      const material = new THREE.MeshMatcapMaterial({
        color: tissueColor(region),
        side: THREE.DoubleSide,
      });
      material.userData.tissue = true;
      material.userData.solid = solid;
      material.userData.accent = palette[id.slice(0, 3)] || palette[id[0]] || '#cc9188';
      const mesh = new THREE.Mesh(geom, material);
      mesh.applyMatrix4(child.matrixWorld);
      mesh.userData.code = code;
      group.add(mesh);
    });
  });
  const home = new Map<string, THREE.Vector3>();
  groups.forEach((group, code) => {
    const pivot = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    group.children.forEach((child) => child.position.sub(pivot));
    // Both versions rotate around the original pivot, including on saved slides.
    solids.get(code)?.children.forEach((child) => child.position.sub(pivot));
    const pos = pivot
      .sub(center)
      .multiplyScalar(25)
      .applyAxisAngle(new THREE.Vector3(0, 1, 0), angle);
    home.set(code, pos);
    if (detailed.has(code.replaceAll('.', '')) || innerParts.has(code))
      assembled.push({
        id: code,
        code,
        x: pos.x,
        y: -pos.y,
        rx: 0,
        ry: angle,
        initialYaw: angle,
        scale: code === '1.1.5.0.0' ? 0.8 : 1,
      });
  });
  const ray = new THREE.Raycaster();
  // Only geometry is shared. A second copy can move and light independently.
  const instances = new Map<string, THREE.Group>();
  const size = new THREE.Vector2();
  function render(
    parts: Piece[],
    view: View,
    selected: string,
    colored = false,
    hollow = false,
    picked?: Pick<ReadonlySet<Piece>, 'has'>,
  ) {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    renderer.getSize(size);
    if (size.x !== w || size.y !== h) renderer.setSize(w, h, false);
    camera.left = -(camera.right = w / (2 * view.zoom));
    camera.bottom = -(camera.top = h / (2 * view.zoom));
    camera.position.set(view.x, -view.y, 36000);
    camera.updateProjectionMatrix();
    const active = new Set(parts.map((p) => p.id));
    const templateFor = (code: string) => (!hollow && solids.get(code)) || groups.get(code);
    for (const [id, g] of instances) {
      if (active.has(id) && g.userData.solid === (!hollow && solids.has(g.userData.code))) continue;
      scene.remove(g);
      for (const child of g.children) ((child as THREE.Mesh).material as THREE.Material).dispose();
      instances.delete(id);
    }
    for (const p of parts) {
      const template = templateFor(p.code);
      if (!template) continue;
      let g = instances.get(p.id);
      if (!g) {
        g = template.clone();
        g.userData.code = p.code;
        g.userData.solid = !hollow && solids.has(p.code);
        for (const child of g.children) {
          const mesh = child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>;
          mesh.material = mesh.material.clone();
          mesh.userData.instance = p.id;
          tissue.prepare(mesh, undefined, specimenMatrices.get(mesh.geometry));
        }
        instances.set(p.id, g);
        scene.add(g);
      }
      g.rotation.set(p.rx, p.ry, p.rz ?? 0);
      g.scale.setScalar(25 * p.scale);
      // Keep depth in scale with X/Y. White matter comes from a different
      // specimen and must sit behind the pial sheet in this orthographic view.
      const depth = (p.code === '1.1.5.0.0' ? -320 : home.get(p.code)!.z) * p.scale;
      g.position.set(p.x, -p.y, depth);
      g.children.forEach((child, i) => {
        const material = (child as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>)
          .material;
        const original = (
          template.children[i] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshMatcapMaterial>
        ).material;
        if (colored || selected === p.id || picked?.has(p))
          material.color.set(material.userData.accent);
        else material.color.copy(original.color);
        if (selected === p.id || picked?.has(p)) material.color.multiplyScalar(1.2);
      });
    }
    renderer.render(scene, camera);
  }
  const box = new THREE.Box3();
  function bounds(id: string) {
    const g = instances.get(id);
    if (!g) return;
    box.setFromObject(g);
    return { left: box.min.x, right: box.max.x, top: -box.max.y, bottom: -box.min.y };
  }
  function pick(x: number, y: number) {
    ray.setFromCamera(
      new THREE.Vector2((2 * x) / canvas.clientWidth - 1, 1 - (2 * y) / canvas.clientHeight),
      camera,
    );
    return ray.intersectObjects([...instances.values()], true)[0]?.object.userData.instance;
  }
  // Capture the visible silhouette of each instance once per eraser drag.
  // The original depth test protects hidden parts behind a removed surface.
  function eraserMap() {
    const scale = Math.min(1, 1600 / Math.max(canvas.clientWidth, canvas.clientHeight));
    const w = Math.ceil(canvas.clientWidth * scale),
      h = Math.ceil(canvas.clientHeight * scale);
    const target = new THREE.WebGLRenderTarget(w, h);
    const pixels = new Uint8Array(w * h * 4);
    const ids = [''];
    const previous = renderer.getRenderTarget();
    const originals = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
    const masks: THREE.Material[] = [];
    try {
      for (const [id, group] of instances) {
        const mask = new THREE.MeshBasicMaterial({
          color: ids.length,
          side: THREE.DoubleSide,
          toneMapped: false,
        });
        mask.color.setHex(ids.length, THREE.LinearSRGBColorSpace);
        masks.push(mask);
        ids.push(id);
        for (const child of group.children) {
          const mesh = child as THREE.Mesh;
          originals.set(mesh, mesh.material);
          mesh.material = mask;
        }
      }
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    } finally {
      renderer.setRenderTarget(previous);
      originals.forEach((material, mesh) => (mesh.material = material));
      masks.forEach((m) => m.dispose());
      target.dispose();
    }
    return (x: number, y: number, radius: number, removed: Set<string>) => {
      const cx = x * scale,
        cy = h - y * scale,
        r = radius * scale;
      for (let row = Math.max(0, Math.floor(cy - r)); row < Math.min(h, cy + r); row++) {
        const half = Math.sqrt(Math.max(0, r * r - (row + 0.5 - cy) ** 2));
        for (
          let col = Math.max(0, Math.ceil(cx - half - 0.5));
          col < Math.min(w, cx + half - 0.5);
          col++
        ) {
          const i = (row * w + col) * 4;
          const id = ids[(pixels[i] << 16) | (pixels[i + 1] << 8) | pixels[i + 2]];
          if (id) removed.add(id);
        }
      }
    };
  }
  return {
    rotate,
    eraserMap,
    assembled,
    bounds,
    render,
    pick,
    region: (code: string) => regions.get(code.replaceAll('.', '')),
  };
}
