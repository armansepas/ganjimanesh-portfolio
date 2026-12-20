import * as THREE from 'three';

// No drawn vessels, hatching or normal-map stripes. Broad camera-relative
// lighting keeps small internal structures legible while rotating the model.
const shading = /* glsl */ `
  vec3 key = normalize(vec3(-.52, .78, .71));
  vec3 fill = normalize(vec3(.76, -.15, .5));
  float diffuseKey = clamp((dot(normal,key) + .52) / 1.52, 0., 1.);
  float diffuseFill = clamp((dot(normal,fill) + .45) / 1.45, 0., 1.);
  float exposure = mix(1., smoothstep(.0,1.,fold), shadowStrength);
  vec3 occlusion = mix(vec3(.32,.21,.18), vec3(1.), exposure);
  vec3 irradiance = vec3(.32,.29,.28)
    + vec3(.53,.54,.53) * diffuseKey + .16 * diffuseFill;
  float sheen = pow(max(0.,dot(normal,normalize(key+viewDir))), 18.);
  float rim = pow(1. - clamp(dot(normal,viewDir),0.,1.), 3.);
  vec3 outgoingLight = lightLevel * (diffuseColor.rgb * occlusion * irradiance
    + (.054*sheen + .027*rim) * exposure);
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
  private shadows = { value: 1 };
  light = { value: 1 };

  setExposure(spread: number, opacity: number) {
    this.shadows.value = (0.32 + 0.68 * Math.exp(-spread * 6)) * opacity;
  }

  prepare(mesh: THREE.Mesh, baked?: Uint8Array) {
    const geometry = mesh.geometry;
    let folds = baked ?? new Uint8Array(geometry.attributes.position.count).fill(255);
    if (baked && /^(1\.1\.[1234]\.|2\.[13]\.)/.test(mesh.userData.code)) {
      folds = roundFolds(geometry, folds);
    }
    geometry.setAttribute('visibility', new THREE.BufferAttribute(folds, 1, true));
    const material = mesh.material as THREE.MeshMatcapMaterial;
    material.onBeforeCompile = (shader) => {
      if (!material.userData.tissue) return;
      shader.uniforms.shadowStrength = this.shadows;
      shader.uniforms.lightLevel = this.light;
      shader.vertexShader =
        'attribute float visibility; varying float fold;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          fold = visibility;
        `,
        );
      shader.fragmentShader =
        'varying float fold; uniform float shadowStrength, lightLevel;\n' +
        shader.fragmentShader.replace(
          'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;',
          shading,
        );
    };
    material.customProgramCacheKey = () => (material.userData.tissue ? 'tissue' : 'paper');
  }
}
