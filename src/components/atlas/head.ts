import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { grain } from './materials';

type Point = [number, number, number];
type Path = 'cord' | 'carotids' | 'jugulars';

function tissue(key: Path) {
  const neural = key === 'cord';
  const material = new THREE.MeshStandardMaterial({
    color: neural ? '#f1d7ae' : key === 'carotids' ? '#ae3932' : '#544267',
    roughness: neural ? 0.55 : 0.39,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 coord; varying vec2 pathUV;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n coord=position; pathUV=uv;',
      );
    shader.fragmentShader =
      'varying vec3 coord; varying vec2 pathUV;\n' +
      grain +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
     #include <color_fragment>
     float thread=noise3(vec3(pathUV.x*8.,cos(pathUV.y*6.283)*32.,sin(pathUV.y*6.283)*32.));
     float mottle=noise3(coord*5.);
     diffuseColor.rgb*=.76+.21*mottle+.24*thread;
     diffuseColor.rgb+=vec3(.04,.027,.018)*smoothstep(.68,.9,thread);
   `,
      );
  };
  return material;
}

// Radii are interpolated in arc length. Dense central paths and finer
// branches share one indexed draw per layer.
function taper(points: Point[], radii: number[], flat = 1) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const rows = Math.max(12, points.length * 7),
    sides = radii[0] > 0.25 ? 32 : 10;
  const geo = new THREE.TubeGeometry(curve, rows, 1, sides);
  const { position } = geo.attributes;
  for (let j = 0; j <= rows; j++) {
    const u = j / rows,
      center = curve.getPointAt(u);
    const f = u * (radii.length - 1),
      i = Math.min(radii.length - 2, Math.floor(f));
    const radius = THREE.MathUtils.lerp(
      radii[i],
      radii[i + 1],
      THREE.MathUtils.smoothstep(f - i, 0, 1),
    );
    for (let k = 0; k <= sides; k++) {
      const n = j * (sides + 1) + k;
      const cross = new THREE.Vector3().fromBufferAttribute(position, n).sub(center);
      const groove =
        flat === 1 ? 0 : 0.15 * Math.exp(-((cross.x * 9) ** 2)) * (cross.z > 0 ? 1 : 0.45);
      cross.z *= flat - groove;
      cross.multiplyScalar(radius).add(center);
      position.setXYZ(n, cross.x, cross.y, cross.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function spinalCord(add: (p: Point[], r: number[], flat?: number) => void) {
  const z = (y: number) =>
    -1.96 - Math.max(0, -y - 17) * 0.21 + 0.22 * Math.exp(-(((y + 9) / 1.6) ** 2));
  const levels = [-7.5, -9, -11, -13, -15, -17, -19, -20.5, -22];
  add(
    levels.map((y) => [-0.2, y, z(y)]),
    [0.76, 0.65, 0.59, 0.61, 0.66, 0.72, 0.75, 0.69, 0.62],
    0.82,
  );
  for (const s of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const y = -9.65 - i * 1.55,
        back = z(y);
      const side = (x: number) => s * x - 0.2;
      for (const d of [-1, 1]) {
        for (let k = -2; k <= 2; k++) {
          const h = y + 0.15 + k * 0.19;
          add(
            [
              [side(0.37), h, z(h) + d * 0.26],
              [side(0.7), h - 0.06, back + d * 0.34],
              [side(0.98), y + k * 0.086, back + d * 0.32],
              [side(1.25), y - 0.1, back + d * 0.29],
            ],
            [0.027, 0.037, 0.029, 0.045],
          );
        }
        add(
          [
            [side(1.16), y - 0.07, back + d * 0.29],
            [side(1.57), y - 0.2, back + 0.14 + d * 0.24],
            [side(1.91), y - 0.27, back + 0.33 + d * 0.13],
            [side(2.38), y - 0.35, back + 0.54],
          ],
          d < 0 ? [0.078, 0.12, 0.194, 0.086] : [0.065, 0.092, 0.095, 0.086],
        );
      }
      add(
        [
          [side(2.29), y - 0.34, back + 0.51],
          [side(2.98), y - 0.5, back + 0.69],
          [side(3.66), y - 0.85, back + 0.98],
          [side(4.35), y - 1.16, back + 1.26],
        ],
        [0.125, 0.117, 0.093, 0.047],
      );
      add(
        [
          [side(2.74), y - 0.43, back + 0.64],
          [side(3.06), y - 0.55, back + 0.11],
          [side(3.4), y - 0.76, back - 0.85],
        ],
        [0.079, 0.061, 0.028],
      );
    }
  }
}

export function cervicalPath(key: Path) {
  const group = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  if (key === 'cord') spinalCord((p, r, f) => parts.push(taper(p, r, f)));
  else
    for (const s of [-1, 1]) {
      const branch = (points: Point[], radii: number[]) =>
        parts.push(
          taper(
            points.map(([x, y, z]) => [s * x - 0.2, y, z]),
            radii,
          ),
        );
      if (key === 'jugulars') {
        branch(
          [
            [4.3, -7.5, -1.7],
            [4, -10, -0.5],
            [3.7, -14, 0.6],
            [3.6, -18, 1.4],
            [2.8, -22, 2.7],
          ],
          [0.49, 0.39, 0.42, 0.47, 0.44, 0.52, 0.58],
        );
        branch(
          [
            [3.74, -13.8, 0.55],
            [4.25, -13.6, 2.6],
            [4.88, -12.75, 5.83],
            [4.68, -11.1, 7.71],
            [3.36, -9, 9.04],
            [2.14, -6.5, 9.4],
          ],
          [0.19, 0.17, 0.145, 0.121, 0.087, 0.042],
        );
        branch(
          [
            [4.24, -13.6, 2.56],
            [4.66, -11.8, 2.2],
            [5.45, -10.42, 1.8],
            [5.37, -8, 1.36],
          ],
          [0.148, 0.123, 0.102, 0.071],
        );
        branch(
          [
            [3.6, -17.4, 1.32],
            [2.74, -17.8, 2.31],
            [1.35, -18.6, 2.74],
          ],
          [0.116, 0.094, 0.053],
        );
        branch(
          [
            [3.72, -14.1, 0.62],
            [2.31, -13.87, 1.98],
            [1.39, -13.62, 3.04],
          ],
          [0.115, 0.076, 0.047],
        );
      } else {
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
          [0.36, 0.335, 0.31, 0.32, 0.38, 0.29, 0.255, 0.236, 0.225, 0.19],
        );
        branch(
          [
            [2.7, -15, 1],
            [3.1, -13, 2.2],
            [4.2, -11, 2.5],
            [5.1, -9, 2],
            [6.9, -6, 2],
            [7.4, -3, 2],
            [7.76, -1, 2.5],
            [7.1, 1.9, 4.1],
          ],
          [0.24, 0.217, 0.19, 0.163, 0.127, 0.089, 0.045],
        );
        branch(
          [
            [3.1, -13, 2.2],
            [3.44, -13.25, 4.1],
            [4.39, -13.55, 5.92],
            [4.76, -12, 7.34],
            [3.5, -10, 9],
            [2, -8, 10],
            [1.62, -6.65, 9.84],
          ],
          [0.163, 0.148, 0.132, 0.099, 0.075, 0.048],
        );
        branch(
          [
            [3.54, -10, 8.96],
            [3.08, -10.37, 9.62],
            [2.2, -10.76, 10.27],
            [0.57, -10.84, 10.92],
          ],
          [0.071, 0.062, 0.041, 0.024],
        );
        branch(
          [
            [4.23, -11, 2.46],
            [5.55, -10.12, 0.34],
            [5.73, -8.32, -1.63],
            [6.1, -6.78, -4.22],
            [6.09, -4.1, -6.9],
          ],
          [0.127, 0.115, 0.1, 0.072, 0.036],
        );
        branch(
          [
            [2.89, -13.89, 1.76],
            [2.28, -14.5, 2.94],
            [1.61, -16, 3.42],
            [1.18, -17.2, 3.58],
          ],
          [0.12, 0.1, 0.075, 0.033],
        );
        branch(
          [
            [3.21, -12.7, 2.28],
            [2.55, -12.89, 3.62],
            [1.93, -12.65, 5.39],
            [1.2, -12.2, 7.34],
          ],
          [0.117, 0.085, 0.07, 0.035],
        );
        branch(
          [
            [7.42, -2.97, 2.03],
            [7.88, -1.72, 0.42],
            [7.97, -0.14, -1.28],
            [7.75, 1.4, -2.82],
          ],
          [0.088, 0.067, 0.056, 0.029],
        );
      }
    }
  group.add(new THREE.Mesh(mergeGeometries(parts), tissue(key)));
  return group;
}
