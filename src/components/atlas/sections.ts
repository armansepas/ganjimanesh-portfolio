import * as THREE from 'three';

// Count entrances and exits along each viewing ray. A nonzero count at
// the clipping plane means the ray ends inside this region. Clear the
// count after each cap so overlapping anatomical meshes stay independent.
export class Sections {
  private scene = new THREE.Scene();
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
    group.renderOrder = order;
    const cap = new THREE.Mesh(
      this.planeGeometry,
      new THREE.MeshBasicMaterial({
        side: THREE.DoubleSide,
        stencilWrite: true,
        stencilFunc: THREE.NotEqualStencilFunc,
        stencilFail: THREE.ZeroStencilOp,
        stencilZFail: THREE.ZeroStencilOp,
        stencilZPass: THREE.ZeroStencilOp,
      }),
    );
    cap.renderOrder = 1;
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
    const hits: THREE.Intersection[] = [];
    let order = -1;
    let code: string | null = null;
    for (const [mesh, group] of this.groups) {
      if (!group.visible || group.renderOrder <= order) continue;
      const [back, front] = group.children;
      hits.length = 0;
      back.raycast(raycaster, hits);
      const exits = hits.length;
      front.raycast(raycaster, hits);
      let count = 0;
      for (const [i, hit] of hits.entries()) {
        if (this.plane.distanceToPoint(hit.point) >= 0) count += i < exits ? 1 : -1;
      }
      if (count) {
        code = mesh.userData.code;
        order = group.renderOrder;
      }
    }
    return code;
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera, meshes: THREE.Mesh[]) {
    const box = new THREE.Box3();
    for (const [order, mesh] of meshes.entries()) {
      const material = mesh.material as THREE.MeshMatcapMaterial;
      const visible =
        material.visible &&
        material.opacity === 1 &&
        box.setFromObject(mesh).intersectsPlane(this.plane);
      let group = this.groups.get(mesh);
      if (!visible) {
        if (group) group.visible = false;
        continue;
      }
      group ??= this.create(mesh, order);
      group.visible = true;
      const [back, front, face] = group.children;
      for (const surface of [back, front]) {
        surface.matrixAutoUpdate = false;
        surface.matrix.copy(mesh.matrixWorld);
        surface.matrixWorldNeedsUpdate = true;
      }
      const cap = face as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
      this.plane.coplanarPoint(cap.position);
      cap.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), this.plane.normal);
      cap.material.color.copy(material.color).multiplyScalar(0.84);
    }
    renderer.render(this.scene, camera);
  }
}
