import * as THREE from 'three';

const { sin, cos, PI } = Math;
const { smoothstep } = THREE.MathUtils;

// Four different combs of fibres. Each strand has its own length, bend and
// pigment. Mipmaps average very fine hairs when the head is zoomed out.
function fibreMap(random: () => number) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;
  ctx.lineCap = 'round';
  for (let tile = 0; tile < 4; tile++) {
    for (let i = 0; i < 340; i++) {
      const x = tile * 256 + 128 + (random() + random() - 1) * 118;
      const wave = random() * 24 - 12;
      const length = 735 + random() * 285;
      const light = 62 + random() ** 2 * 183;
      ctx.strokeStyle = `rgb(${light},${light},${light})`;
      ctx.lineWidth = 0.65 + random() * 1.4;
      ctx.beginPath();
      ctx.moveTo(x, random() ** 3 * 22);
      ctx.bezierCurveTo(x + wave, 320, x - wave * 1.7, 640, x + wave * 0.5, length);
      ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(canvas);
  map.anisotropy = 4;
  return map;
}

// Shifted longitudinal highlights follow each lock's tangent in view space.
function silk(map: THREE.Texture, strands: THREE.Texture) {
  const material = new THREE.MeshBasicMaterial({
    map,
    vertexColors: true,
    side: THREE.DoubleSide,
    alphaTest: 0.2,
  });
  material.forceSinglePass = true;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.strands = { value: strands };
    shader.vertexShader =
      'attribute vec3 flow; varying vec3 fibre; varying vec3 outward;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      fibre=normalMatrix*flow;
      outward=normalMatrix*normal;
    `,
      );
    shader.fragmentShader =
      'uniform sampler2D strands; varying vec3 fibre; varying vec3 outward;\n' +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
      vec3 grain=texture2D(strands,vMapUv).rgb;
      float pigment=clamp(grain.g*3.6+.18*diffuseColor.r,.08,1.15);
      diffuseColor.rgb=vec3(.17+.62*diffuseColor.r)+grain*vec3(2.95,4.12,4.95);
      #include <color_fragment>
      vec3 N=normalize(outward),T=normalize(fibre);
      vec3 key=normalize(vec3(-.48,.74,.73));
      float rootLight=1.-smoothstep(.82,1.,vMapUv.y);
      float lighting=max(0.,dot(N,key))*rootLight;
      float h=dot(T,normalize(key+vec3(0,0,1)))+.18*(pigment-.44);
      float shine=exp(-64.*(h-.1)*(h-.1))+.42*exp(-26.*(h+.23)*(h+.23));
      float edge=pow(1.-abs(N.z),3.);
      diffuseColor.rgb*=.52+.71*lighting;
      diffuseColor.rgb+=vec3(1.,.88,.8)*(.136*shine*(.21+lighting)+.042*edge)*pigment*rootLight;
      float edgeDistance=abs(fract(vMapUv.x*4.)-.5);
      float density=(1.-smoothstep(.16,.43,edgeDistance))*smoothstep(.065,.355,vMapUv.y);
      float fade=1.-smoothstep(.32,.46,edgeDistance);
      diffuseColor.a=max(density,fade*smoothstep(.09,.91,diffuseColor.a/max(.001,opacity)));
    `,
        )
        .replace(
          '#include <alphatest_fragment>',
          '#include <alphatest_fragment>\n diffuseColor.a*=opacity;',
        );
  };
  return material;
}

export async function groom(group: THREE.Group) {
  let seed = 385;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const strandsMap = await new THREE.TextureLoader().loadAsync('/brain-atlas/strands.webp');
  strandsMap.anisotropy = 8;
  const material = silk(fibreMap(random), strandsMap);
  const vertices: number[] = [],
    normals: number[] = [],
    flows: number[] = [],
    colors: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const loose: number[] = [],
    tints: number[] = [];
  const steps = 52;
  for (const side of [-1, 1]) {
    for (let layer = 0; layer < 5; layer++) {
      const count = [29, 34, 41, 36, 16][layer];
      for (let i = 0; i < count; i++) {
        const fringe = layer === 4;
        const u = ((i + random() * 0.44) / count) * (fringe ? 0.145 : 1);
        const phase = 17 * u + side * 1.6 + layer * 0.42;
        const offset = random() * 2 * PI;
        const width = [2.55, 2.02, 1.36, 0.84, 0.51][layer] * (0.9 + random() * 0.24);
        const volume = layer * 0.47 + random() * 0.4;
        const front = 1 - smoothstep(u, 0, 0.43);
        const angle = 0.93 + side * 0.094 + u * (PI - 0.82 - side * 0.094);
        const root = 1.35 - 2.84 * u;
        const end = 23.5 + 1.45 * sin(phase) - 0.88 * layer + random() * 2.3 - 1.5 * front;
        const tips = random() * 0.56 + 0.3;
        const tile = Math.floor(random() * 4);
        const base = vertices.length / 3;
        const points: THREE.Vector3[] = [];
        const rootTone = new THREE.Color('#211922').lerp(
          new THREE.Color('#50332a'),
          0.16 + random() * 0.56,
        );
        const tipTone = new THREE.Color('#995634').lerp(
          new THREE.Color('#d49158'),
          random() * 0.45,
        );
        const lockTint = 0.45 + layer * 0.14 + random() * 0.43;
        // Grow from the part over the cranial vault, then allow gravity and
        // varying curl radii to separate the temple and occipital lengths.
        // Shorter face-framing locks sweep away from the part and curl back
        // independently, so the silhouette is not the edge of the crown mesh.
        const sweep = side > 0 ? 0.8 : 1.25;
        const q = u * 6.5;
        const guide = fringe
          ? new THREE.CatmullRomCurve3(
              [
                [1.86 + 0.28 * sin(offset), 2.65 + q * 3, 10.46 - q],
                [1.86 + side * 2.15, 3.1 + q * 3.2, 11.39 - q * 1.9],
                [side * (5.66 + q), 2.1 + q * 2.93, 10.53 - q * 2],
                [side * (7.24 + q), -0.46 + q * 2.27, 9.42 - q * 1.43],
                [side * (8.16 + q * 1.93), -4.48, 8.3 - q * 1.6],
                [side * (7.4 + q * 2.7), -9.66, 8.4 - q * 1.86],
                [side * (8.6 + q * 2.8), -13.28, 8.65 + sin(offset)],
                [side * (8.62 + 2 * q + sin(offset)), -16.84 + q * 2, 8.83 + sweep * q],
                [
                  side * (7.32 + 1.7 * q + cos(offset)),
                  -19.28 + q * 1.8,
                  8.72 + sweep * q + sin(offset),
                ],
              ].map(([x, y, z]) => new THREE.Vector3(x - 0.2, y, z)),
              false,
              'catmullrom',
              0.64,
            )
          : null;
        for (let j = 0; j <= steps; j++) {
          const t = j / steps;
          if (guide) {
            points.push(guide.getPoint(t));
            continue;
          }
          const k = Math.min(1, t / 0.44),
            d = Math.max(0, (t - 0.44) / 0.56);
          const f = sin((k * PI) / 2),
            g = cos((k * PI) / 2);
          const curl = sin(phase + 7.1 * d) + 0.48 * sin(offset + 10 * d);
          const sway = sin(phase * 0.6 + side * 1.4 + 5 * d);
          const a =
            angle +
            0.048 * sin(offset + 4 * k) +
            d * (0.16 * curl - 0.14) -
            front * (side > 0 ? 0.16 : 0.025) * sin(k * PI);
          const dx = side * sin(a) * f + (0.22 + 0.022 * sin(offset)) * g * g;
          const dy = cos(root) * g + 0.15 * sin(k * PI) * (1 - u);
          const dz = sin(root) * g + cos(a) * f;
          const inv = 1 / Math.hypot(dx, dy, dz);
          const lift =
            volume * smoothstep(k, 0, 0.48) -
            (0.35 + 0.17 * sin(offset)) * (1 - smoothstep(k, 0, 0.18)) +
            front * 0.76 * sin(k * PI) +
            0.19 * sin(offset + 4 * t) * f;
          const x = (9.68 + lift + (1.61 * curl + 1.49 * sway) * d) * dx * inv - 0.2;
          const y = (9.62 + lift) * dy * inv - end * d + 1.2 * curl * d * d;
          const z =
            (11.13 + lift + 0.84 * f) * dz * inv + d * (1.65 * sway + 0.96 * curl + 2.2 * front);
          points.push(new THREE.Vector3(x, y, z));
        }
        for (let pass = 0; pass < 9; pass++) {
          const filtered = points.map((p, j) =>
            !j || j === steps
              ? p
              : p
                  .clone()
                  .multiplyScalar(0.5)
                  .addScaledVector(points[j - 1], 0.25)
                  .addScaledVector(points[j + 1], 0.25),
          );
          points.splice(0, points.length, ...filtered);
        }
        const strandOffset = random() * PI;
        const last: THREE.Vector3[] = [];
        for (let j = 0; j <= steps; j++) {
          const t = j / steps,
            p = points[j];
          const tangent = points[Math.min(steps, j + 1)]
            .clone()
            .sub(points[Math.max(j - 1, 0)])
            .normalize();
          const radial = new THREE.Vector3(p.x, Math.max(0, p.y), p.z * 0.78).normalize();
          const across = new THREE.Vector3().crossVectors(tangent, radial).normalize();
          across.applyAxisAngle(tangent, (0.12 + 0.64 * t * t) * sin(phase + 5 * t));
          const n = across.clone().cross(tangent).normalize();
          const shade = rootTone
            .clone()
            .lerp(tipTone, tips * smoothstep(t, 0.52, 1) ** 1.8)
            .multiplyScalar(lockTint);
          const span =
            width *
            (fringe ? 0.18 + 0.7 * smoothstep(t, 0, 0.18) : 0.22 + 0.78 * smoothstep(t, 0, 0.26)) *
            (1 - 0.84 * smoothstep(t, 0.7, 1));
          for (let b = 0; b <= 4; b++) {
            const w = b / 2 - 1;
            const pt = p
              .clone()
              .addScaledVector(across, w * span)
              .addScaledVector(n, -0.18 * span * w * w);
            vertices.push(pt.x, pt.y, pt.z);
            normals.push(
              ...n
                .clone()
                .addScaledVector(across, 0.36 * w)
                .normalize()
                .toArray(),
            );
            flows.push(...tangent.toArray());
            colors.push(...shade.toArray());
            uv.push((tile + 0.015 + (0.97 * b) / 4) / 4, 1 - t);
            if (b < 4 && j < steps) {
              const q = base + j * 5 + b;
              indices.push(q, q + 1, q + 5, q + 1, q + 6, q + 5);
            }
          }
          if (layer >= 2) {
            for (let strand = 0; strand < 3; strand++) {
              const phaseShift = strandOffset + strand * 2.12;
              const lift = (i % 4 === 0 && strand === 0 ? 0.57 : 0.16) * sin(PI * t);
              const fly = p
                .clone()
                .addScaledVector(across, cos(phaseShift + 6 * t) * span * 0.93)
                .addScaledVector(n, 0.09 + lift * (1 + 0.46 * cos(offset + 12 * t)));
              const tip = t ** 8;
              fly.y -= (0.16 + 0.64 * sin(phaseShift)) * tip;
              fly.x += side * tip * 0.92 * sin(phaseShift + 14 * t);
              fly.z += tip * 0.82 * cos(phaseShift + 12 * t);
              const prior = last[strand];
              if (prior) {
                loose.push(...prior.toArray(), ...fly.toArray());
                const pigment = shade
                  .clone()
                  .multiplyScalar(0.45 + 1.33 * (0.5 + 0.5 * sin(phaseShift + 1.7 * t)));
                tints.push(...pigment.toArray(), ...pigment.toArray());
              }
              last[strand] = fly;
            }
          }
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, values] of Object.entries({
    position: vertices,
    flow: flows,
    normal: normals,
    color: colors,
    uv,
  }))
    geo.setAttribute(name, new THREE.Float32BufferAttribute(values, name === 'uv' ? 2 : 3));
  geo.setIndex(indices);
  group.add(new THREE.Mesh(geo, material));
  const strands = new THREE.BufferGeometry();
  strands.setAttribute('position', new THREE.Float32BufferAttribute(loose, 3));
  strands.setAttribute('color', new THREE.Float32BufferAttribute(tints, 3));
  group.add(
    new THREE.LineSegments(
      strands,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    ),
  );
}
