import * as THREE from 'three';

function surface(cols: number, rows: number, positions: Float32Array, wrap = true) {
  const geo = new THREE.BufferGeometry(),
    indices: number[] = [];
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - (wrap ? 0 : 1); i++) {
      const a = j * cols + i,
        b = j * cols + ((i + 1) % cols);
      indices.push(a, b, a + cols, b, b + cols, a + cols);
    }
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.computeVertexNormals();
  return geo;
}
const skin = '#db9874';
function neck() {
  const curve = new THREE.CatmullRomCurve3(
    [
      [-22, 8.6, 7.8],
      [-20, 7.1, 7.2],
      [-17, 6.35, 6.95],
      [-14, 6.25, 7],
      [-11, 6.4, 7.25],
      [-7.5, 6.7, 7.9],
    ].map(([y, x, z]) => new THREE.Vector3(x, y, z)),
  );
  const pos = new Float32Array(81 * 128 * 3);
  for (let j = 0; j <= 80; j++) {
    const { x, y, z } = curve.getPoint(j / 80);
    for (let i = 0; i < 128; i++) {
      const t = (i * Math.PI) / 64;
      const bulge = 0.21 * Math.cos(5 * t + y * 0.24) * Math.exp(-((y + 16) ** 2) / 28);
      pos.set(
        [
          -0.2 + (x + bulge) * Math.sin(t),
          y,
          (z + bulge) * Math.cos(t) + Math.min(0, (y + 10) * 0.16),
        ],
        (j * 128 + i) * 3,
      );
    }
  }
  const material = new THREE.MeshStandardMaterial({
    color: skin,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(surface(128, 81, pos), material);
}
let headPoints: Promise<Float32Array> | undefined;
function positions() {
  return (headPoints ??= new THREE.FileLoader()
    .setResponseType('arraybuffer')
    .loadAsync('/brain-atlas/portrait.bin')
    .then((buffer) => {
      const values = new Int16Array(buffer as ArrayBuffer);
      if (values.length !== 240 * 209 * 3) throw new Error('Invalid portrait mesh');
      return Float32Array.from(values, (v) => v * 0.001);
    })
    .catch((error) => {
      headPoints = undefined;
      throw error;
    }));
}

async function eyebrows(group: THREE.Group) {
  const xyz = await positions();
  const vertices: number[] = [];
  // Follow each arch on the same ring grid as the underlying face.
  for (const side of [-1, 1])
    for (let i = 0; i < 320; i++) {
      const t = i / 320;
      const h = (i * 0.618034) % 1;
      for (const f of [0, 1]) {
        const x = 1.04 + t * 4.87 + f * (0.06 + t * 0.17);
        const y =
          -3.42 +
          0.63 * Math.sin(2.65 * t) -
          0.23 * t +
          (h - 0.5) * 0.72 * (1 - t * t) +
          f * (0.29 - 0.49 * t);
        const row = ((y + 16.9) * 208) / 25.65;
        const depth = (r: number) => {
          const start = r * 720 + 360;
          let n = start;
          while (xyz[n] + 0.2 < x) n += 3;
          return THREE.MathUtils.lerp(
            xyz[n - 1],
            xyz[n + 2],
            (x - 0.2 - xyz[n - 3]) / (xyz[n] - xyz[n - 3]),
          );
        };
        const z = THREE.MathUtils.lerp(depth(Math.floor(row)), depth(Math.ceil(row)), row % 1);
        vertices.push(x * side - 0.2, y, z + 0.047);
      }
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  group.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: '#3d2720' })));
}
async function face(group: THREE.Group) {
  const [texture, xyz] = await Promise.all([
    new THREE.TextureLoader().loadAsync('/brain-atlas/portrait.webp'),
    positions(),
  ]);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  const geometry = surface(240, 209, xyz);
  const uv = new Float32Array((xyz.length / 3) * 2);
  for (let i = 0; i < xyz.length / 3; i++) {
    uv[i * 2] = (232 + (xyz[3 * i] + 0.2) * 18) / 460;
    uv[i * 2 + 1] = 1 - (202 - (xyz[3 * i + 1] + 4.75) * 18) / 460;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const material = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 headPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nheadPoint=position;',
      );
    shader.fragmentShader =
      'varying vec3 headPoint;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
 #include <map_fragment>
 float lateral=abs(headPoint.x+.2)+max(0.,-headPoint.y-9.)*.41;
 float weight=(1.-smoothstep(5.1,7.,lateral))*smoothstep(4.5,8.7,headPoint.z)*smoothstep(-16.9,-15.3,headPoint.y)*(1.-smoothstep(.0,4.4,headPoint.y))*(1.-smoothstep(6.,7.6,abs(headPoint.x+.2)));
 diffuseColor.rgb=gl_FrontFacing?mix(vec3(.708,.314,.175),diffuseColor.rgb*1.08,weight):vec3(.46,.165,.106);
 `,
      );
  };
  group.add(new THREE.Mesh(geometry, material));
  for (const side of [-1, 1]) {
    const ear = new THREE.Group();
    ear.position.set(-0.2 + side * 7.92, -6.3, 0);
    ear.rotation.y = side * 1.14;
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 24),
      new THREE.MeshStandardMaterial({ color: '#ce8464' }),
    );
    shell.scale.set(1.18, 2.55, 0.52);
    ear.add(shell);
    for (const inner of [false, true]) {
      const path = Array.from({ length: 34 }, (_, i) => {
        const t = (i / 33) * (inner ? 3.6 : 5.75) - 1.18;
        return new THREE.Vector3(
          side * (inner ? 0.54 : 1) * Math.cos(t) * (1 + 0.16 * Math.sin(t)),
          (inner ? 1.48 : 2.27) * Math.sin(t),
          inner ? 0.48 : 0.31,
        );
      });
      ear.add(
        new THREE.Mesh(
          new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 48, inner ? 0.14 : 0.215, 10),
          new THREE.MeshStandardMaterial({ color: skin }),
        ),
      );
    }
    group.add(ear);
  }
}

// Flowing ribbons share a parting, with finer fibres over the main volume.
function hair(group: THREE.Group) {
  const { sin, cos, PI } = Math;
  let seed = 132;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  for (const side of [-1, 1]) {
    const cols = 456,
      rows = 96,
      positions = new Float32Array(cols * rows * 3),
      colors = new Float32Array(positions.length);
    const dark = new THREE.Color('#281e20'),
      warm = new THREE.Color('#a36543');
    for (let i = 0; i < cols; i++) {
      const u = i / (cols - 1),
        phase = 23 * u + side,
        shade = 0.29 + random() * 1.12;
      const a = 0.765 + side * 0.09 + u * (PI - 0.63 - side * 0.09);
      const root = 1.39 - 2.94 * u;
      const end = 19 + 2.3 * sin(phase) + 1.25 * cos(phase * 2.3) + random() * 0.55;
      const strand = random();
      for (let j = 0; j < rows; j++) {
        const t = j / (rows - 1),
          k = Math.min(1, t / 0.43),
          d = Math.max(0, (t - 0.43) / 0.57);
        const wave =
          sin(phase + 7 * d) + 0.38 * sin(phase * 3 + 9 * d) + 0.53 * sin(9 * d + side * 2);
        const r =
          (0.36 * sin(phase * 3.2 + 5 * t) + 0.19 * sin(phase * 9 + 4 * t) + 0.16 * strand) *
          Math.min(1, k * 5);
        const angle = a + (0.125 * wave - 0.16) * d;
        const f = sin((k * PI) / 2);
        const g = cos((k * PI) / 2);
        const dx = side * sin(angle) * f + 0.213 * g * g;
        const dy = cos(root) * g + 0.18 * sin(k * PI) * (1 - u);
        const dz = sin(root) * g + cos(angle) * f;
        const inv = 1 / Math.hypot(dx, dy, dz);
        const x = (10.05 + r + 1.28 * d * wave) * dx * inv - 0.2;
        const y = (10.22 + r) * dy * inv - end * d + 0.8 * sin(phase) * d;
        const z = (11.6 + r + 0.96 * f) * dz * inv + 1.46 * d * wave;
        const index = (j * cols + i) * 3;
        positions.set([x, y, z], index);
        const color = dark
          .clone()
          .lerp(warm, 0.065 + 0.58 * d * d + 0.055 * sin(phase * 3))
          .multiplyScalar(shade * (0.91 + 0.15 * sin(phase + 3 * t)));
        colors.set(color.toArray(), index);
      }
    }
    // Smooth the transition from the crown to the free-hanging lengths.
    for (let pass = 0; pass < 24; pass++) {
      const prev = positions.slice();
      for (let j = 1; j < rows - 1; j++)
        for (let i = j * cols * 3; i < (j + 1) * cols * 3; i++)
          positions[i] = 0.25 * (prev[i - cols * 3] + prev[i + cols * 3]) + 0.5 * prev[i];
    }
    const geo = surface(cols, rows, positions, false);
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    group.add(
      new THREE.Mesh(
        geo,
        new THREE.MeshStandardMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
          roughness: 0.72,
        }),
      ),
    );
    const fibres: number[] = [],
      tones: number[] = [];
    for (let i = 1; i < cols - 1; i++) {
      const lift = random() ** 7 * 0.91 + 0.04;
      const tone = dark.clone().lerp(warm, random() * 0.4);
      for (let j = 1; j < rows - 1; j++) {
        for (const n of [j, j + 1]) {
          const k = (n * cols + i) * 3;
          const offset = lift * sin((PI * n) / rows) * (1 + 0.35 * sin(n * 0.18 + 3 * i));
          fibres.push(
            positions[k] * (1 + offset * 0.11),
            positions[k + 1] + offset - 4 * lift * (n / rows) ** 8,
            positions[k + 2] * (1 + offset * 0.1),
          );
          tones.push(...tone.toArray());
        }
      }
    }
    const strands = new THREE.BufferGeometry();
    strands.setAttribute('position', new THREE.Float32BufferAttribute(fibres, 3));
    strands.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
    group.add(new THREE.LineSegments(strands, new THREE.LineBasicMaterial({ vertexColors: true })));
  }
}
export async function portrait(key: 'face' | 'hair' | 'neck' | 'brows') {
  const group = new THREE.Group();
  if (key === 'face') await face(group);
  else if (key === 'brows') await eyebrows(group);
  else if (key === 'neck') group.add(neck());
  else hair(group);
  return group;
}
