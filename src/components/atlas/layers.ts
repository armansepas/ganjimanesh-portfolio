import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Region } from './brain-atlas';

export const headLayers = {
  face: 'پوست و چهره',
  hair: 'مو',
  brows: 'تارهای ابرو',
  faceMuscles: 'عضلات صورت',
  eyes: 'چشم‌ها',
  optic: 'عصب‌های بینایی',
  facialBones: 'استخوان‌های صورت و فک بالا',
  jaw: 'فک پایین',
  teeth: 'دندان‌ها',
  neck: 'پوست گردن',
  neckMuscles: 'عضلات گردن',
  cervical: 'مهره‌های گردنی و دیسک‌ها',
  cord: 'نخاع گردنی و ریشه‌های عصبی',
  carotids: 'شریان‌های کاروتید',
  jugulars: 'وریدهای ژوگولار',
};
export const anatomy = {
  veins: 'وریدهای سطحی',
  microvessels: 'وریدهای ظریف و مویرگ‌ها',
  arteries: 'شریان‌ها',
  fluid: 'مایع مغزی‌نخاعی در بطن‌ها',
  nerves: 'اعصاب مغزی',
  cranium: 'جمجمه (بخش مغزی)',
  ...headLayers,
};
export type Layer = keyof typeof anatomy;
export type Overlay = 'veins' | 'cranium' | keyof typeof headLayers;

// Only include the fluid spaces. The septum and floor of the fourth
// ventricle are tissue, despite sharing the ventricular hierarchy.
export function regionLayer(region: Region): Layer | undefined {
  if (region.code?.startsWith('7.')) return 'arteries';
  if (region.code?.startsWith('6.') && region.external) return 'nerves';
  if ((region.id >= 122 && region.id <= 126) || (region.id >= 128 && region.id <= 131))
    return 'fluid';
}

export const cortexColor = '#e8ae98';

export function tissueColor(region: Region) {
  const layer = regionLayer(region);
  if (layer === 'arteries') return '#983d34';
  if (layer === 'fluid') return '#d5e4e1';
  if (layer === 'nerves') return '#efdbb8';
  if (region.code?.startsWith('1.1.5.')) return '#f1d3b3';
  if (region.code?.startsWith('2.')) return '#dba18c';
  return region.surface ? cortexColor : '#d99884';
}

// The separate GLBs are baked into the same local frame as surface.glb.
export class Overlays {
  private meshes = new Map<Overlay, THREE.Group>();
  private pending = new Map<Overlay, Promise<void>>();
  opacity = new Map<Layer, number>();
  private materials = new Map<Overlay, Set<THREE.Material>>();
  private centers = new Map<Overlay, THREE.Vector3>();
  private offsets = new Map<Overlay, THREE.Vector3>();
  constructor(
    private loader: GLTFLoader,
    private root: THREE.Group,
    private planes: THREE.Plane[],
  ) {}

  private async build(key: Overlay) {
    if (key === 'carotids' || key === 'jugulars' || key === 'cord')
      return (await import('./head')).cervicalPath(key);
    if (key === 'brows' || key === 'hair' || key === 'neck' || key === 'face')
      return (await import('./portrait')).portrait(key);
    const { scene } = await this.loader.loadAsync('/brain-atlas/' + key + '.glb');
    const { anatomyMaterial } = await import('./materials');
    scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.material =
        key === 'veins'
          ? new THREE.MeshStandardMaterial({ color: '#7d3a40', roughness: 0.58 })
          : anatomyMaterial(key, node);
    });
    return scene;
  }

  async load(key: Overlay) {
    if (this.meshes.has(key)) return;
    if (!this.pending.has(key)) {
      this.pending.set(
        key,
        this.build(key)
          .then((scene) => {
            const materials = new Set<THREE.Material>();
            scene.traverse((node) => {
              if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
                if (node instanceof THREE.Line) node.raycast = () => {};
                node.material.clippingPlanes = this.planes;
                materials.add(node.material);
              }
            });
            this.materials.set(key, materials);
            this.centers.set(
              key,
              new THREE.Box3().setFromObject(scene).getCenter(new THREE.Vector3()),
            );
            this.offsets.set(key, scene.position.clone());
            scene.visible = false;
            this.root.add(scene);
            this.meshes.set(key, scene);
          })
          .finally(() => this.pending.delete(key)),
      );
    }
    await this.pending.get(key);
  }
  blocksPick(ray: THREE.Raycaster, plane: THREE.Plane) {
    for (const key of ['face', 'hair', 'cranium', 'facialBones', 'faceMuscles'] as const) {
      const mesh = this.meshes.get(key);
      if (
        mesh?.visible &&
        this.materials.get(key)?.values().next().value?.opacity === 1 &&
        ray.intersectObject(mesh).some((hit) => plane.distanceToPoint(hit.point) >= 0)
      )
        return true;
    }
    return false;
  }
  update(enabled: Set<Layer>, boneOpacity: number, hidden: boolean, spread: number) {
    // Keep the middle column free for the separated brain regions.
    const slots = [...enabled].filter((key) => key in headLayers || key === 'cranium');
    const columns = slots.length <= 6 ? 2 : 4;
    const rows = Math.ceil(slots.length / columns);
    this.meshes.forEach((mesh, key) => {
      mesh.visible =
        enabled.has(key) &&
        !hidden &&
        !(spread && (key === 'veins' || (key === 'cranium' && slots.length === 1)));
      if (!mesh.visible) return;
      const opacity = key === 'cranium' ? boneOpacity : (this.opacity.get(key) ?? 1);
      const index = slots.indexOf(key);
      mesh.position.copy(this.offsets.get(key)!);
      if (spread) {
        const column = index % columns;
        const center = this.centers.get(key)!;
        mesh.position.x +=
          spread * ((column % 2 ? -1 : 1) * (23 + Math.floor(column / 2) * 21) - center.x);
        mesh.position.y +=
          spread * ((0.5 * (rows - 1) - Math.floor(index / columns)) * 26 - 7 - center.y);
        mesh.position.z -= spread * center.z;
      }
      this.materials.get(key)?.forEach((material) => {
        if (material.userData.hairShadow)
          material.userData.hairShadow.value =
            enabled.has('hair') && !spread ? (this.opacity.get('hair') ?? 1) : 0;
        if (material instanceof THREE.LineBasicMaterial) {
          material.opacity = opacity * 0.45;
          return;
        }
        material.opacity = opacity;
        if (material.transparent !== opacity < 1) {
          material.transparent = opacity < 1;
          material.depthWrite = opacity === 1;
          material.needsUpdate = true;
        }
      });
    });
  }
}
