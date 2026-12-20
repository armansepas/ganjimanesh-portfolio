import * as THREE from 'three';
import { grain } from './materials';
const { lerp } = THREE.MathUtils;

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
let sideImage: Promise<THREE.Texture> | undefined;
function profile() {
  return (sideImage ??= new THREE.TextureLoader()
    .loadAsync('/brain-atlas/profile.webp')
    .then((texture) => {
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 4;
      return texture;
    })
    .catch((error) => {
      sideImage = undefined;
      throw error;
    }));
}

function skinMaterial(side: THREE.Texture, front?: THREE.Texture) {
  const material = new THREE.MeshStandardMaterial({
    map: front ?? null,
    roughness: 0.69,
    side: THREE.DoubleSide,
  });
  material.userData.hairShadow = { value: 0 };
  material.customProgramCacheKey = () => (front ? 'cheeks' : 'neck');
  material.onBeforeCompile = (shader) => {
    shader.uniforms.hairShadow = material.userData.hairShadow;
    shader.uniforms.profileMap = { value: side };
    shader.vertexShader =
      'varying vec3 headPoint;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nheadPoint=position;',
      );
    shader.fragmentShader =
      'varying vec3 headPoint; uniform sampler2D profileMap; uniform float hairShadow;\n' +
      grain +
      shader.fragmentShader
        .replace(
          '#include <map_fragment>',
          `
 #include <map_fragment>
 vec3 p=headPoint;
 float ax=abs(p.x+.2);
 #ifdef USE_MAP
 // Blend along the cheek and temple. Avoid sampling a second ear or eye.
 // Confine the side projection to a continuous, unobstructed skin patch.
 vec2 lateral=vec2(298.-4.25*p.z+.64*p.y,182.-p.y*16.);
 float cheek=(1.-smoothstep(5.5,7.5,ax+max(0.,-p.y-9.)*.45))*smoothstep(4.8,8.1,p.z)*smoothstep(-16.9,-15.5,p.y)*(1.-smoothstep(-.5,4.5,p.y));
 vec3 profileShade=texture2D(profileMap,vec2(lateral.x,640.-lateral.y)/640.).rgb;
 float scalp=smoothstep(1.,6.,p.y)+smoothstep(6.,11.,-p.z);
 profileShade=mix(profileShade,vec3(.57,.273,.155),clamp(scalp,0.,.78));
 float flush=exp(-pow(abs(p.y+7.5)*.44,2.)-pow(abs(ax-4.5)*.64,2.));
 diffuseColor.rgb=mix(profileShade*vec3(1.035,1.08,1.105),diffuseColor.rgb*1.035,cheek);
 vec2 eye=vec2((ax-3.365),p.y+4.75);
 float highlight=length(eye-vec2(-.128*sign(p.x),.154));
 diffuseColor.rgb+=vec3(.68,.68,.64)*(1.-smoothstep(.016,.067,highlight))*cheek;
 diffuseColor.rgb*=vec3(1.+.045*flush,1.-.032*flush,1.-.01*flush);
 #else
 float u=377.-p.z*10.+p.x*3.;
 vec3 tone=texture2D(profileMap,vec2(u,640.-(474.-(p.y+10.)*12.))/640.).rgb;
 float shade=.65+.35*smoothstep(13.,20.,-p.y);
 diffuseColor.rgb=mix(tone,vec3(.65,.298,.174),.44)*shade;
 #endif
 float pores=noise3(p*46.);
 diffuseColor.rgb*=.94+.055*noise3(p*2.9)+.065*pores;
 #ifdef USE_MAP
 float scalpEdge=p.y-1.91+pow(ax*.137,3.)*5.3+max(0.,8.-p.z)*.84;
 float roots=scalpEdge+.48*noise3(p*8.)+.52*noise3(p*3.);
 float contact=smoothstep(-1.4,1.,roots);
 diffuseColor.rgb*=1.-hairShadow*.32*contact;
 diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.033,.016,.014)*(.6+pores),hairShadow*smoothstep(.0,1.32,roots));
 #endif
 if(!gl_FrontFacing)diffuseColor.rgb=vec3(.39,.135,.087)*(.86+.22*noise3(p*7.));
 `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
 #include <roughnessmap_fragment>
 roughnessFactor+=.14*(pores-.5);
 #ifdef USE_MAP
 roughnessFactor-=.27*cheek*(1.-smoothstep(.24,.8,abs(p.y+12.45)))*(1.-smoothstep(1.4,2.6,ax));
 roughnessFactor-=.33*cheek*(1.-smoothstep(.16,.54,abs(p.y+4.73)))*(1.-smoothstep(.72,1.45,abs(ax-3.36)));
 #endif
 `,
        );
  };
  return material;
}

// Fit the pinna to the lateral texture. Concentric contours form the helix,
// scapha, inner ridge and concha. The lobule is rounded independently.
function ear(side: number, texture: THREE.Texture) {
  const cols = 112,
    rows = 60;
  const boundary = new THREE.CatmullRomCurve3(
    [
      [355, 326],
      [362, 299],
      [376, 271],
      [391, 250],
      [409, 244],
      [432, 248],
      [450, 263],
      [456, 286],
      [451, 310],
      [441, 336],
      [428, 355],
      [412, 374],
      [394, 391],
      [375, 396],
      [361, 390],
      [357, 375],
      [360, 355],
    ].map(([x, y]) => new THREE.Vector3(x, y, 0)),
    true,
  );
  const pos = new Float32Array(rows * cols * 3),
    tex = new Float32Array(rows * cols * 2);
  const bell = (n: number) => Math.exp(-n * n);
  for (let i = 0; i < cols; i++) {
    const edge = boundary.getPoint(i / cols);
    for (let j = 0; j < rows; j++) {
      const r = j / (rows - 1);
      const u = lerp(384, edge.x, r),
        v = lerp(320, edge.y, r);
      const upper = 1 - THREE.MathUtils.smoothstep(v, 338, 385);
      const rim = 0.36 * bell((r - 0.87) / 0.105) + 0.27 * bell((r - 0.55) / 0.12);
      const tragus = 0.33 * bell((u - 368) / 10) * bell((v - 321) / 15);
      const depth =
        7.83 +
        0.009 * (u - 360) +
        upper * (rim - 0.23 * bell((r - 0.22) / 0.23)) +
        tragus +
        0.49 * (1 - upper) -
        0.62 * r ** 16;
      const index = j * cols + i;
      pos.set([side * depth - 0.2, -6.34 - (v - 320) * 0.036, 0.26 - (u - 399) * 0.033], index * 3);
      tex.set([u / 640, 1 - v / 640], index * 2);
    }
  }
  const geo = surface(cols, rows, pos);
  geo.setAttribute('uv', new THREE.BufferAttribute(tex, 2));
  return new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ map: texture, side: THREE.DoubleSide, roughness: 0.72 }),
  );
}

async function neck() {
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
      const a = Math.abs(Math.atan2(Math.sin(t), Math.cos(t)));
      const scm = 0.38 * Math.exp(-(((a - 1.53 - (y + 10) * 0.099) / 0.19) ** 2));
      const throat = 0.21 * Math.exp(-((a / 0.34) ** 2) - ((y + 16.7) / 1.45) ** 2);
      const hollow = 0.18 * Math.exp(-(((a - 0.47) / 0.25) ** 2) - ((y + 19) / 3) ** 2);
      const bulge =
        scm + throat - hollow + 0.016 * Math.cos(y * 7 + Math.sin(a * 4)) * Math.exp(-a * a);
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
  const material = skinMaterial(await profile());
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

// Bilinear projection onto the fitted face, accounting for the different
// depths on each side. Attachment coordinates are in the 460-unit photo.
function onSkin(xyz: Float32Array, u: number, v: number) {
  const x = (u - 232) / 18 - 0.2,
    y = (202 - v) / 18 - 4.75;
  const row = ((y + 16.9) * 208) / 25.65;
  const depth = (r: number) => {
    let n = r * 720 + 180;
    while (n < r * 720 + 540 && xyz[n] < x) n += 3;
    return lerp(xyz[n - 1], xyz[n + 2], (x - xyz[n - 3]) / (xyz[n] - xyz[n - 3]));
  };
  return new THREE.Vector3(x, y, lerp(depth(Math.floor(row)), depth(Math.ceil(row)), row % 1));
}

// Narrow tapered strands stay attached under rotation and close zoom.
function facialHair(group: THREE.Group, xyz: Float32Array, brows: boolean) {
  const vertices: number[] = [],
    triangles: number[] = [],
    tones: number[] = [];
  for (const side of [-1, 1]) {
    const eyelid =
      side < 0
        ? [
            [202, 210],
            [189, 200],
            [178, 196],
            [168, 195],
            [158, 197],
            [147, 204],
          ]
        : [
            [264, 210],
            [276, 201],
            [287, 197],
            [297, 196],
            [307, 198],
            [318, 205],
          ];
    const arch =
      side < 0
        ? [
            [207, 179],
            [175, 170],
            [151, 167],
            [134, 171],
            [119, 178],
          ]
        : [
            [258, 180],
            [290, 171],
            [314, 167],
            [330, 171],
            [345, 179],
          ];
    const path = new THREE.CatmullRomCurve3(
      (brows ? arch : eyelid).map(([x, y]) => new THREE.Vector3(x, y, 0)),
    );
    const count = brows ? 360 : 112;
    for (let i = 0; i < count; i++) {
      const t = i / count;
      const h = (i * 0.618034 + 0.14 * Math.sin(i * 1.497)) % 1,
        w = (i * 0.754878) % 1;
      const location = path.getPoint(t);
      const length = (0.62 + 0.48 * w) * (0.38 + 0.62 * Math.sin(t * 2.55));
      const u = location.x,
        v = location.y + (h - 0.5) * (brows ? 11 * (1 - t * t) : 1.35);
      const root = onSkin(xyz, u, v);
      const color = new THREE.Color(brows ? '#342018' : '#201516').multiplyScalar(0.58 + w);
      const tip = brows
        ? onSkin(xyz, u + side * (2.1 + 5 * t), v - 5 + 8.5 * t)
        : root
            .clone()
            .add(
              new THREE.Vector3(
                side * (t - 0.26) * 0.46,
                0.19 + 0.19 * h,
                0.54 - 0.19 * t,
              ).multiplyScalar(length),
            );
      const control = root.clone().lerp(tip, 0.5);
      control.z += brows ? 0.039 : 0.115;
      control.y += brows ? 0.06 : -length * 0.22;
      const curve = new THREE.QuadraticBezierCurve3(root, control, tip);
      for (let j = 0; j <= 4; j++) {
        const point = curve.getPoint(j / 4);
        const r = (brows ? 0.013 + 0.007 * h : 0.018) * (1 - j * 0.237);
        const index = vertices.length / 3;
        for (const edge of [-1, 1]) {
          vertices.push(
            point.x + r * edge * (brows ? 1 - t : 1),
            point.y + r * edge * (brows ? t : 0.2),
            point.z + 0.021,
          );
          tones.push(...color.toArray());
        }
        if (j < 4) triangles.push(index, index + 1, index + 2, index + 1, index + 3, index + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setIndex(triangles);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(tones, 3));
  group.add(
    new THREE.Mesh(
      geo,
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, vertexColors: true }),
    ),
  );
}

async function face(group: THREE.Group) {
  const [texture, xyz, side] = await Promise.all([
    new THREE.TextureLoader().loadAsync('/brain-atlas/portrait.webp'),
    positions(),
    profile(),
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
  facialHair(group, xyz, false);
  group.add(new THREE.Mesh(geometry, skinMaterial(side, texture)), ear(1, side), ear(-1, side));
}

export async function portrait(key: 'face' | 'hair' | 'neck' | 'brows') {
  const group = new THREE.Group();
  if (key === 'face') await face(group);
  else if (key === 'brows') facialHair(group, await positions(), true);
  else if (key === 'neck') group.add(await neck());
  else await (await import('./hair')).groom(group);
  return group;
}
