import * as THREE from 'three';
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Region } from './brain-atlas';

export const anatomy = {
  veins: 'وریدهای سطحی',
  arteries: 'شریان‌ها',
  fluid: 'مایع مغزی‌نخاعی در بطن‌ها',
  nerves: 'اعصاب مغزی',
  cranium: 'جمجمه (بخش مغزی)',
};
export type Layer = keyof typeof anatomy;
export type Overlay = 'veins' | 'cranium';

// Only include the fluid spaces. The septum and floor of the fourth
// ventricle are tissue, despite sharing the ventricular hierarchy.
export function regionLayer(region: Region): Layer | undefined {
  if (region.code?.startsWith('7.')) return 'arteries';
  if (region.code?.startsWith('6.') && region.external) return 'nerves';
  if ((region.id >= 122 && region.id <= 126) || (region.id >= 128 && region.id <= 131))
    return 'fluid';
}

export function tissueColor(region: Region) {
  const layer = regionLayer(region);
  if (layer === 'arteries') return '#983d34';
  if (layer === 'fluid') return '#d5e4e1';
  if (layer === 'nerves') return '#efdbb8';
  if (region.code?.startsWith('1.1.5.')) return '#f1d3b3';
  if (region.code?.startsWith('2.')) return '#dba18c';
  return region.surface ? '#e8ae98' : '#d99884';
}

// The separate GLBs are baked into the same local frame as surface.glb.
export class Overlays {
  private meshes = new Map<Overlay, THREE.Group>();
  private pending = new Map<Overlay, Promise<void>>();
  private bone = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0,
    side: THREE.FrontSide,
  });
  private vessel = new THREE.MeshStandardMaterial({ color: '#7d3a40', roughness: 0.58 });

  constructor(
    private loader: GLTFLoader,
    private root: THREE.Group,
    planes: THREE.Plane[],
  ) {
    this.bone.clippingPlanes = this.vessel.clippingPlanes = planes;
  }

  async load(key: Overlay) {
    if (this.meshes.has(key)) return;
    if (!this.pending.has(key)) {
      const request = this.loader
        .loadAsync('/brain-atlas/' + key + '.glb')
        .then(({ scene }) => {
          scene.traverse((node) => {
            if (node instanceof THREE.Mesh)
              node.material = key === 'cranium' ? this.bone : this.vessel;
          });
          scene.visible = false;
          this.root.add(scene);
          this.meshes.set(key, scene);
        })
        .finally(() => this.pending.delete(key));
      this.pending.set(key, request);
    }
    await this.pending.get(key);
  }

  blocksPick(ray: THREE.Raycaster, plane: THREE.Plane) {
    const skull = this.meshes.get('cranium');
    return (
      skull?.visible &&
      this.bone.opacity === 1 &&
      ray.intersectObject(skull).some((hit) => plane.distanceToPoint(hit.point) >= 0)
    );
  }

  update(enabled: Set<Layer>, opacity: number, hidden: boolean) {
    this.meshes.forEach((mesh, key) => {
      mesh.visible = enabled.has(key) && !hidden;
    });
    this.bone.opacity = opacity;
    if (this.bone.transparent !== opacity < 1) {
      this.bone.transparent = opacity < 1;
      this.bone.depthWrite = opacity === 1;
      this.bone.needsUpdate = true;
    }
  }
}
