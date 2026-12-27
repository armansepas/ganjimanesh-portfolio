import * as THREE from 'three';
import type { Tissue } from './tissue';
import { insideVolume, loadVolume, sectionMaterial } from './volume';

// Count entrances and exits along each viewing ray. A nonzero count at
// the clipping plane means the ray ends inside this region. Clear the
// count after each cap so overlapping anatomical meshes stay independent.
export class Sections {
  private volume?: THREE.Data3DTexture;
  status: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  grayscale = false;
  open = false;

  reset() {
    this.open = false;
    if (this.status === 'failed') this.status = 'idle';
  }

  async prepare(invalidate: () => void) {
    if (this.status !== 'idle') return;
    this.status = 'loading';
    try {
      this.volume = await loadVolume();
      this.status = 'ready';
    } catch (error) {
      this.status = 'failed';
      console.warn(error);
    } finally {
      invalidate();
    }
  }

  private scene = new THREE.Scene();
  private empty = new THREE.BufferGeometry();
  private planeGeometry = new THREE.PlaneGeometry(6, 6);
  private groups = new Map<THREE.Mesh, THREE.Group>();
  private front: THREE.MeshBasicMaterial;
  private back: THREE.MeshBasicMaterial;

  constructor(private plane: THREE.Plane) {
    this.front = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      depthTest: false,
      clippingPlanes: [plane],
      stencilWrite: true,
      stencilZPass: THREE.DecrementWrapStencilOp,
    });
    this.back = this.front.clone();
    this.back.side = THREE.BackSide;
    this.back.stencilZPass = THREE.IncrementWrapStencilOp;
  }

  private create(mesh: THREE.Mesh, order: number) {
    const group = new THREE.Group();
    group.userData.pickOrder = order;
    const cap = new THREE.Mesh(this.planeGeometry, sectionMaterial());
    cap.renderOrder = 1;
    // A discarded pixel outside the template mask never applies stencilZPass.
    cap.onAfterRender = (renderer) => {
      if (cap.material.stencilFunc !== THREE.AlwaysStencilFunc) renderer.clearStencil();
    };
    group.add(
      new THREE.Mesh(mesh.geometry, this.back),
      new THREE.Mesh(mesh.geometry, this.front),
      cap,
    );
    this.scene.add(group);
    this.groups.set(mesh, group);
    return group;
  }

  // Match the stencil test for a pointer ray on the exposed side.
  // Later regions paint over earlier caps at the same depth.
  pick(raycaster: THREE.Raycaster) {
    if (this.plane.distanceToPoint(raycaster.ray.origin) >= 0) return null;
    const point = raycaster.ray.intersectPlane(this.plane, new THREE.Vector3());
    if (!point) return null;
    const hits: THREE.Intersection[] = [];
    let order = -1;
    let code: string | null = null;
    for (const [mesh, group] of this.groups) {
      if (!group.visible || group.userData.pickOrder <= order) continue;
      const [back, front, face] = group.children;
      if (this.volume) {
        const offset = (face as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>).material
          .uniforms.offset.value;
        if (!insideVolume(this.volume, point.clone().sub(offset))) continue;
      }

      hits.length = 0;
      (back as THREE.Mesh).geometry = (front as THREE.Mesh).geometry = mesh.geometry;
      back.raycast(raycaster, hits);
      const exits = hits.length;
      front.raycast(raycaster, hits);
      (back as THREE.Mesh).geometry = (front as THREE.Mesh).geometry = this.empty;
      let count = 0;
      for (const [i, hit] of hits.entries()) {
        if (this.plane.distanceToPoint(hit.point) >= 0) count += i < exits ? 1 : -1;
      }
      if (count) {
        code = mesh.userData.code;
        order = group.userData.pickOrder;
      }
    }
    return code;
  }

  render(
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    meshes: THREE.Mesh[],
    spread: number,
    tissue: Tissue | null,
    fullSurface: boolean,
  ) {
    // With no separation every region samples the same volume coordinates.
    // Accumulate the stencil once and shade just one plane, then highlight
    // the active region independently. Separated pieces need local offsets.
    const batch = spread === 0;
    let lastFace: THREE.Object3D | undefined;
    const box = new THREE.Box3();
    for (const [order, mesh] of meshes.entries()) {
      const material = mesh.material as THREE.MeshMatcapMaterial;
      const visible =
        !!material.clippingPlanes &&
        material.userData.section &&
        material.opacity === 1 &&
        box.setFromObject(mesh).intersectsPlane(this.plane);
      let group = this.groups.get(mesh);
      if (!visible) {
        if (group) group.visible = false;
        continue;
      }
      group ??= this.create(mesh, order);
      group.visible = true;
      const highlight = material.userData.highlight;
      const continuous = batch && fullSurface && !!this.volume && !highlight;
      group.renderOrder = order + (batch && highlight ? meshes.length : 0);
      const [back, front, face] = group.children;
      for (const surface of [back, front]) {
        // Match the current level of detail for both stenciling and picking.
        (surface as THREE.Mesh).geometry = mesh.geometry;
        surface.visible = !continuous;
        surface.matrixAutoUpdate = false;
        surface.matrix.copy(mesh.matrixWorld);
        surface.matrixWorldNeedsUpdate = true;
      }
      face.visible = !batch || highlight;
      if (!face.visible) lastFace = face;
      const cap = face as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
      this.plane.coplanarPoint(cap.position);
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.plane.normal);
      // The full MRI provides continuous tissue across seams between lobes.
      // Restrict isolated parts and highlights to their own stencil.
      cap.material.stencilFunc = continuous ? THREE.AlwaysStencilFunc : THREE.NotEqualStencilFunc;
      const uniforms = cap.material.uniforms;
      uniforms.grayscale.value = this.grayscale;
      uniforms.base.value.copy(material.color).multiplyScalar(0.84);
      uniforms.lightLevel.value = tissue?.light.value ?? 1;
      uniforms.tissueMode.value = !!tissue;
      uniforms.field.value = tissue?.field ?? null;
      uniforms.vesselMap.value = tissue?.vesselMap.value ?? null;
      uniforms.vesselStrength.value = tissue?.vesselStrength.value ?? 0;
      uniforms.useVolume.value = !!this.volume;
      uniforms.volume.value = this.volume ?? null;
      uniforms.highlight.value = highlight;
      uniforms.offset.value.setFromMatrixPosition(mesh.matrixWorld).sub(mesh.userData.restWorld);
    }
    if (lastFace) lastFace.visible = true;
    renderer.render(this.scene, camera);
    // A cut may be hidden when zoom-out releases refined geometry.
    for (const group of this.groups.values()) {
      const [back, front] = group.children;
      (back as THREE.Mesh).geometry = (front as THREE.Mesh).geometry = this.empty;
    }
  }
}
