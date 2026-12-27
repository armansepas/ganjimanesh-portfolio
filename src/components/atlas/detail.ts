import * as THREE from 'three';

// Subdivide the prominent outer folds once. Project each shared midpoint
// towards both tangent planes to round the silhouette without moving any
// original landmark. Keep the same topology for display, picking and cuts.
export function roundFolds(geometry: THREE.BufferGeometry, folds: Uint8Array) {
  const pos = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const triangles = geometry.index!.array;
  const capacity = pos.count + triangles.length;
  const points = new Float32Array(capacity * 3);
  const normals = new Float32Array(capacity * 3);
  const visibility = new Uint8Array(capacity);
  const weight = geometry.getAttribute('liftWeight');
  const flex = weight ? new Uint8Array(capacity) : undefined;
  if (flex) flex.set(weight.array);
  const indices = new Uint32Array(triangles.length * 4);
  const edges = new Map<number, number>();
  const a = new THREE.Vector3(),
    b = new THREE.Vector3();
  const na = new THREE.Vector3(),
    nb = new THREE.Vector3();
  let count = pos.count;
  visibility.set(folds);
  for (let i = 0; i < count; i++) {
    a.fromBufferAttribute(pos, i).toArray(points, 3 * i);
    na.fromBufferAttribute(normal, i)
      .normalize()
      .toArray(normals, 3 * i);
  }
  function midpoint(i: number, j: number) {
    const key = Math.min(i, j) * pos.count + Math.max(i, j);
    const found = edges.get(key);
    if (found !== undefined) return found;
    const k = count++;
    edges.set(key, k);
    a.fromArray(points, 3 * i);
    b.fromArray(points, 3 * j).sub(a);
    na.fromArray(normals, 3 * i);
    nb.fromArray(normals, 3 * j);
    a.addScaledVector(b, 0.5);
    if (na.dot(nb) > 0.3) {
      a.addScaledVector(na, -0.115 * na.dot(b)).addScaledVector(nb, 0.115 * nb.dot(b));
    }
    a.toArray(points, 3 * k);
    na.add(nb)
      .normalize()
      .toArray(normals, 3 * k);
    if (flex) flex[k] = (flex[i] + flex[j]) / 2;
    visibility[k] = (folds[i] + folds[j]) / 2;
    return k;
  }
  for (let i = 0; i < triangles.length; i += 3) {
    const u = triangles[i],
      v = triangles[i + 1],
      w = triangles[i + 2];
    const x = midpoint(u, v),
      y = midpoint(v, w),
      z = midpoint(w, u);
    indices.set([u, x, z, x, v, y, z, y, w, x, y, z], i * 4);
  }
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.setAttribute('position', new THREE.BufferAttribute(points.slice(0, count * 3), 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals.slice(0, count * 3), 3));
  if (flex)
    geometry.setAttribute('liftWeight', new THREE.BufferAttribute(flex.slice(0, count), 1, true));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return visibility.slice(0, count);
}

export function refineTissue(source: THREE.BufferGeometry) {
  const geometry = new THREE.BufferGeometry();
  geometry.setIndex(source.index);
  if (source.attributes.liftWeight)
    geometry.setAttribute('liftWeight', source.attributes.liftWeight);
  geometry.setAttribute('position', source.attributes.position);
  geometry.setAttribute('normal', source.attributes.normal);
  // The pial mesh stores occlusion in red, other meshes use a scalar.
  const visibility = source.attributes.visibility;
  const folds = new Uint8Array(visibility.count);
  for (let i = 0; i < folds.length; i++) folds[i] = Math.round(visibility.getX(i) * 255);
  geometry.setAttribute(
    'visibility',
    new THREE.BufferAttribute(roundFolds(geometry, folds), 1, true),
  );
  return geometry;
}

// Refine the nearest visible brain parts after motion settles. The original
// geometry stays available for immediate zoom-out and for the other themes.
export class BrainDetail {
  private active = new Map<THREE.Mesh, THREE.BufferGeometry>();
  private frustum = new THREE.Frustum();
  private view = new THREE.Matrix4();
  private bounds = new THREE.Box3();
  private point = new THREE.Vector3();

  update(camera: THREE.PerspectiveCamera, meshes: THREE.Mesh[], close: boolean) {
    if (!close && !this.active.size) return false;
    const wanted = new Set<THREE.Mesh>();
    if (close) {
      this.frustum.setFromProjectionMatrix(
        this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
      );
      const candidates = [];
      for (const mesh of meshes) {
        const material = mesh.material as THREE.MeshMatcapMaterial;
        if (!material.visible || !material.userData.tissue || material.opacity < 0.2) continue;
        const source = this.active.get(mesh) ?? mesh.geometry;
        if (!source.index || !source.attributes.normal) continue;
        if (!source.boundingBox) source.computeBoundingBox();
        const box = this.bounds.copy(source.boundingBox!).applyMatrix4(mesh.matrixWorld);
        if (!this.frustum.intersectsBox(box)) continue;
        if (
          material.clippingPlanes?.some(
            (plane) => !box.intersectsPlane(plane) && plane.distanceToPoint(box.min) < 0,
          )
        )
          continue;
        const distance = box.distanceToPoint(camera.position);
        const center = box.getCenter(this.point).project(camera);
        const score = distance + Math.min(1, Math.hypot(center.x, center.y)) * 0.2;
        candidates.push({ mesh, score, cost: source.index.count / 3 });
      }
      let budget = 155000;
      for (const { mesh, cost } of candidates.sort((a, b) => a.score - b.score)) {
        if (cost > budget || wanted.size >= 8) continue;
        wanted.add(mesh);
        budget -= cost;
      }
    }

    for (const [mesh, original] of this.active) {
      if (wanted.has(mesh)) continue;
      mesh.geometry.dispose();
      mesh.geometry = original;
      this.active.delete(mesh);
    }
    // Spread the CPU work over frames instead of blocking a gesture.
    for (const mesh of wanted) {
      if (this.active.has(mesh)) continue;
      this.active.set(mesh, mesh.geometry);
      mesh.geometry = refineTissue(mesh.geometry);
      return this.active.size < wanted.size;
    }
    return false;
  }
}
