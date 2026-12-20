import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Point = [number, number, number];
function bundle(parts: THREE.BufferGeometry[], color: string) {
  const geometry = mergeGeometries(parts);
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.62 }));
}

// Illustrative cervical paths in the same local coordinates as the vertebrae.
export function cervicalPath(key: 'cord' | 'carotids' | 'jugulars') {
  const group = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const tube = (points: Point[], r: number) =>
    parts.push(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))),
        points.length * 6,
        r,
        12,
      ),
    );
  if (key === 'cord') {
    const path: Point[] = [
      [-0.2, -7.4, -2],
      [-0.2, -9.7, -1.75],
      [-0.2, -12, -2],
      [-0.2, -15, -1.95],
      [-0.2, -18, -2.05],
      [-0.2, -22, -3],
    ];
    tube(path, 0.57);
    for (const sign of [-1, 1])
      for (let i = 0; i < 8; i++) {
        const y = -9.8 - i * 1.57,
          z = -1.95 - Math.max(0, -y - 17) * 0.21;
        for (const offset of [-0.24, 0.24])
          tube(
            [
              [sign * 0.25 - 0.2, y + 0.3, z + offset],
              [sign * 0.95 - 0.2, y, z + offset],
              [sign * 1.65 - 0.2, y - 0.27, z + 0.4],
              [sign * 3.6 - 0.2, y - 0.88, z + 0.9],
            ],
            0.075,
          );
      }
    group.add(bundle(parts, '#efce96'));
  } else {
    for (const s of [-1, 1]) {
      const branch = (points: Point[], radius: number) =>
        tube(
          points.map(([x, y, z]) => [s * x - 0.2, y, z]),
          radius,
        );
      if (key === 'jugulars')
        branch(
          [
            [4.3, -7.5, -1.7],
            [4, -10, -0.5],
            [3.7, -14, 0.6],
            [3.6, -18, 1.4],
            [2.8, -22, 2.7],
          ],
          0.43,
        );
      else {
        branch(
          [
            [1.75, -22, 1.9],
            [2.65, -18, 1.25],
            [2.7, -15, 1],
            [2.95, -11, -0.2],
            [2.55, -8, -0.25],
            [2, -6, 1],
            [1.5, -4, 2],
          ],
          0.3,
        );
        branch(
          [
            [2.7, -15, 1],
            [3.1, -13, 2.2],
            [4.2, -11, 2.5],
            [5.1, -9, 2],
            [6.9, -6, 2],
            [7.4, -3, 2],
          ],
          0.19,
        );
        branch(
          [
            [3.1, -13, 2.2],
            [4.6, -14, 6],
            [5.1, -12, 7.3],
            [3.5, -10, 9],
            [2, -8, 10],
          ],
          0.11,
        );
      }
    }
    group.add(bundle(parts, key === 'jugulars' ? '#47597c' : '#ab3e32'));
  }
  return group;
}
