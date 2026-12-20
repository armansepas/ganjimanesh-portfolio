import * as THREE from 'three';

// A tile of branching superficial vessels. These are illustrative surface
// detail, separate from the individually mapped arteries in internal.glb.
function vesselMap() {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  let seed = 361;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  ctx.lineCap = 'round';
  function branch(
    x: number,
    y: number,
    angle: number,
    width: number,
    length: number,
    depth: number,
  ) {
    const segments = Math.ceil(length / 7);
    let drift = 0;
    for (let i = 0; i < segments; i++) {
      const t = i / segments;
      const radius = width * (1 - t * 0.87);
      drift = 0.75 * drift + (random() - 0.5) * 0.26;
      angle += drift;
      const dx = Math.cos(angle) * 7,
        dy = Math.sin(angle) * 7;
      x = (x + size) % size;
      y = (y + size) % size;
      ctx.beginPath();
      const sx = x < 12 ? size : x > size - 12 ? -size : 0;
      const sy = y < 12 ? size : y > size - 12 ? -size : 0;
      for (const ox of sx ? [0, sx] : [0]) {
        for (const oy of sy ? [0, sy] : [0]) {
          ctx.moveTo(x + ox, y + oy);
          ctx.lineTo(x + ox + dx, y + oy + dy);
        }
      }
      ctx.lineWidth = radius + 2;
      ctx.strokeStyle = 'rgba(255,255,255,.13)';
      ctx.stroke();
      ctx.lineWidth = radius;
      ctx.strokeStyle = 'rgba(255,255,255,.8)';
      ctx.stroke();
      if (depth && i > 1 && random() < 0.13) {
        branch(
          x,
          y,
          angle + (random() < 0.5 ? -1 : 1) * (0.4 + random() * 0.65),
          radius * 0.56,
          length * (0.18 + random() * 0.3),
          depth - 1,
        );
      }
      x += dx;
      y += dy;
    }
  }
  for (let i = 0; i < 32; i++) {
    const thick = i < 7;
    branch(
      random() * size,
      random() * size,
      random() * Math.PI * 2,
      thick ? 4 + random() * 3 : 2,
      thick ? 500 : 210,
      thick ? 3 : 2,
    );
  }
  const pixels = ctx.getImageData(0, 0, size, size);
  // Independently packed vessel coverage, fine grain and diffuse mottling.
  const data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    data[4 * i] = pixels.data[4 * i + 3];
    data[4 * i + 1] = random() * 255;
    data[4 * i + 2] = random() * 255;
    data[4 * i + 3] = 255;
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const shading = /* glsl */ `
  // Project in rest space so the surface travels with the separated region.
  vec3 w = pow(abs(restNormal), vec3(3.));
  w /= max(dot(w, vec3(1.)), .001);
  vec3 p = restPosition * .57;
  p += .004 * sin(p.yzx * 76.) + .009 * sin(p.zxy * 25.);
  vec3 tissue = texture2D(surfaceMap, p.yz).rgb * w.x
              + texture2D(surfaceMap, p.zx).rgb * w.y
              + texture2D(surfaceMap, p.xy).rgb * w.z;
  vec2 grain = tissue.gb - .5;
  vec3 n = normalize(normal + vec3(grain * .18, 0.));
  vec3 key = normalize(vec3(-.5,.8,.65));
  float light = max(0., (dot(key,n) + .45) / 1.45);
  float rim = pow(1. - max(dot(viewDir,n),0.), 3.);
  float exposure = mix(1., fold, shadowStrength);
  vec3 ambient = mix(vec3(.19,.046,.035), vec3(1.), exposure);
  float stipple = texture2D(surfaceMap, (p.xy+p.z*.63)*.021).b - .5;
  vec3 flesh = diffuseColor.rgb * (1.+grain.x*.19+stipple*.22);
  flesh = mix(flesh, vec3(.35,.035,.026), tissue.r * .76);
  // The cerebellar surface has finer transverse folds than the cerebrum.
  float folia = sin(245. * (restPosition.y + .18*restPosition.z + .11*restPosition.x*restPosition.x)
                    + 1.8*sin(restPosition.z*15.));
  flesh *= 1. - cerebellum * .27 * pow(.5 + .5 * folia, 3.);
  vec3 outgoingLight = flesh * ambient * (.26 + .78*light);
  vec3 halfVec = normalize(key + viewDir);
  float h = clamp(dot(n,halfVec), 0., 1.);
  float sheen = .11 * pow(h,14.) + .44 * pow(h,105.);
  outgoingLight += (sheen + .13 * rim) * vec3(1.,.91,.85) * exposure;
`;

// Subdivide the prominent outer folds once. Project each shared midpoint
// towards both tangent planes to round the silhouette without moving any
// original landmark. Keep the same topology for display, picking and cuts.
function roundFolds(geometry: THREE.BufferGeometry, folds: Uint8Array) {
  const pos = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const triangles = geometry.index!.array;
  const capacity = pos.count + triangles.length;
  const points = new Float32Array(capacity * 3);
  const normals = new Float32Array(capacity * 3);
  const visibility = new Uint8Array(capacity);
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
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return visibility.slice(0, count);
}

export class Tissue {
  private map = vesselMap();
  private shadows = { value: 1 };

  setExposure(spread: number, opacity: number) {
    this.shadows.value = (0.38 + 0.62 * Math.exp(-spread * 6)) * opacity;
  }

  prepare(mesh: THREE.Mesh, folds: Uint8Array) {
    const geometry = mesh.geometry;
    if (/^(1\.1\.[1234]\.|2\.[13]\.)/.test(mesh.userData.code)) {
      folds = roundFolds(geometry, folds);
    }
    geometry.setAttribute('visibility', new THREE.BufferAttribute(folds, 1, true));
    const material = mesh.material as THREE.MeshMatcapMaterial;
    const rest = mesh.matrixWorld.clone();
    const shared = 'varying vec3 restPosition, restNormal; varying float fold;\n';
    material.onBeforeCompile = (shader) => {
      if (!material.userData.tissue) return;
      shader.uniforms.cerebellum = { value: mesh.userData.code.startsWith('2.') ? 1 : 0 };
      shader.uniforms.surfaceMap = { value: this.map };
      shader.uniforms.shadowStrength = this.shadows;
      shader.uniforms.rest = { value: rest };
      shader.uniforms.orientation = { value: new THREE.Matrix3().getNormalMatrix(rest) };
      shader.vertexShader =
        shared +
        `
        attribute float visibility;
        uniform mat4 rest;
        uniform mat3 orientation;
      ` +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
        #include <begin_vertex>
        restPosition = (rest * vec4(position, 1.)).xyz;
        restNormal = normalize(orientation * normal);
        fold = visibility;
      `,
        );
      shader.fragmentShader =
        shared +
        'uniform sampler2D surfaceMap; uniform float shadowStrength, cerebellum;\n' +
        shader.fragmentShader.replace(
          'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;',
          shading,
        );
    };
    material.customProgramCacheKey = () => (material.userData.tissue ? 'tissue' : 'paper');
  }
}
