import * as THREE from 'three';
import { microvessels } from './microvessels';

// One tileable 3D field shared by all pieces. Sample it at fixed specimen
// coordinates so texture follows the tissue during rotation and separation.
function textureField() {
  const size = 64;
  const data = new Uint8Array(size ** 3);
  let state = 7831;
  for (let i = 0; i < data.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    data[i] = state >>> 24;
  }
  const field = new THREE.Data3DTexture(data, size, size, size);
  field.format = THREE.RedFormat;
  field.wrapS = field.wrapT = field.wrapR = THREE.RepeatWrapping;
  field.minFilter = THREE.LinearMipmapLinearFilter;
  field.magFilter = THREE.LinearFilter;
  field.generateMipmaps = true;
  field.needsUpdate = true;
  return field;
}

const shading = /* glsl */ `
  float broad = texture(field, samplePoint * .23).r - .5;
  float fine = texture(field, samplePoint * 1.15).r - .5;
  float grain = texture(field, samplePoint * 4.8).r - .5;
  float height = .003*broad + .00145*fine + .00042*grain;
  float wet = 0.;
  if (vascularSurface && vesselStrength > 0.) {
    // Blend two stereographic projections in specimen coordinates. No UV
    // seams between lobes and no swimming as the pieces move apart.
    vec3 p = cerebellum ? (samplePoint - vec3(0.,-.38,-.52)) * vec3(1.,1.8,1.25)
                        : (samplePoint - vec3(0.,.14,0.)) * vec3(1.32,1.42,1.);
    vec3 dir = normalize(p + .035*vec3(broad,fine*.2,broad*.5));
    vec2 top = .5 + .338 * dir.xz / max(.68, 1.+dir.y);
    vec2 base = .5 + .338 * dir.zx / max(.68, 1.-dir.y);
    vec2 vessels = mix(texture(vesselMap,base).rg, texture(vesselMap,top).rg,
                       smoothstep(-.31,.29,dir.y));
    // Smaller vessels sit beneath the larger branches.
    vec2 network = mix(texture(vesselMap, .5 + (base-.5)*1.85).rg,
                       texture(vesselMap, .5 + (top-.5)*1.85).rg, smoothstep(-.31,.29,dir.y));
    vessels.r += .42 * max(network.r,network.g) * (1.-vessels.r);
    wet = vesselStrength * smoothstep(.12,.68,fold);
    vessels *= wet;
    diffuseColor.rgb *= mix(vec3(1.),vec3(.92,.12,.14),vessels.r);
    diffuseColor.rgb *= mix(vec3(1.),vec3(.32,.075,.16),vessels.g);
    diffuseColor.rgb *= mix(vec3(1.),vec3(1.,.83,.8),wet);
    height += .00032*vessels.r + .0016*vessels.g;
  }
  float crevice = 0.;
  if (cerebellum) {
    // Lobules curve around each cerebellar hemisphere. Modulate the
    // spacing and depth of the small folia along those contours.
    vec3 d = samplePoint - vec3(0.,-.38,-.52);
    float band = d.y + .21*d.z - .23*d.x*d.x + .038*broad + .002*fine;
    float phase = 297.*band + 2.5*sin(d.z*21. + d.x*7.) + 2.*sin(36.*band);
    float ridge = .5 + .5*cos(phase);
    float fade = 1.-smoothstep(1.2,3.5,fwidth(phase));
    crevice = pow(ridge,2.5) * fade * (.82 + .3*cos(57.*band));
    height -= .0027*crevice;
  }
  // Surface gradient of a scalar height field in view coordinates.
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec3 u = cross(dy,normal), v = cross(normal,dx);
  float det = dot(dx,u);
  vec3 gradient = dFdx(height)*u + dFdy(height)*v;
  normal = normalize(normal - sign(det)*gradient/max(abs(det),1e-9));

  vec3 key = normalize(vec3(-.57, .85, .56));
  vec3 fill = normalize(vec3(.76, -.15, .5));
  float diffuseKey = clamp((dot(normal,key) + .35) / 1.35, 0., 1.);
  float diffuseFill = clamp((dot(normal,fill) + .45) / 1.45, 0., 1.);
  float exposure = mix(1., pow(clamp(fold,0.,1.),1.42), shadowStrength);
  vec3 occlusion = mix(vec3(.115,.039,.031), vec3(1.), exposure);
  vec3 irradiance = vec3(.32,.24,.22) + vec3(.74,.8,.82)*diffuseKey + .18*diffuseFill;
  vec3 halfVector = normalize(key+viewDir);
  float h = max(0., dot(normal,halfVector));
  float sheen = .068*pow(h,19.) + .38*pow(h,125.);
  sheen += wet * (.105*pow(h,35.) + .52*pow(h,245.));
  float rim = pow(1. - clamp(dot(normal,viewDir),0.,1.), 3.);
  vec3 tint = vec3(1.) + vec3(.18,.43,.37)*broad + .17*fine + .09*grain;
  vec3 outgoingLight = lightLevel * (diffuseColor.rgb * tint * occlusion * irradiance
    + (sheen + .072*rim) * exposure) * (1.-.23*crevice);
  if(stimulus.w > 0.) {
    float focus = 1. - smoothstep(.08,.52,distance(samplePoint,stimulus.xyz));
    // Keep the indicated cortical patch legible in the translucent view.
    diffuseColor.a = mix(diffuseColor.a, 1., focus);
    outgoingLight += stimulus.w * focus * vec3(.97,.41,.038);
  }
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
  // The optional EEG lesson illustrates a task-related area in specimen space.
  stimulus = { value: new THREE.Vector4(0, 0, 0, 0) };
  private field = textureField();
  private vesselMap = { value: null as THREE.CanvasTexture | null };
  private vesselStrength = { value: 0 };

  setVessels(strength: number) {
    if (strength > 0) this.vesselMap.value ??= microvessels();
    this.vesselStrength.value = strength;
  }

  private shadows = { value: 1 };
  light = { value: 1 };

  setExposure(spread: number, opacity: number) {
    this.shadows.value = (0.32 + 0.68 * Math.exp(-spread * 6)) * opacity;
  }

  prepare(mesh: THREE.Mesh, baked?: Uint8Array) {
    const geometry = mesh.geometry;
    if (!geometry.hasAttribute('visibility')) {
      let folds = baked ?? new Uint8Array(geometry.attributes.position.count).fill(255);
      if (baked && /^(1\.1\.[1234]\.|2\.[13]\.)/.test(mesh.userData.code)) {
        folds = roundFolds(geometry, folds);
      }
      geometry.setAttribute('visibility', new THREE.BufferAttribute(folds, 1, true));
    }
    const material = mesh.material as THREE.MeshMatcapMaterial;
    material.onBeforeCompile = (shader) => {
      if (!material.userData.tissue) return;
      shader.uniforms.stimulus = this.stimulus;
      shader.uniforms.vesselMap = this.vesselMap;
      shader.uniforms.vesselStrength = this.vesselStrength;
      shader.uniforms.vascularSurface = {
        value: material.userData.pial || /^(1\.1\.[1234]\.|2\.[13]\.)/.test(mesh.userData.code),
      };
      shader.uniforms.field = { value: this.field };
      shader.uniforms.rest = { value: mesh.userData.restWorld };
      shader.uniforms.cerebellum = { value: /^2\.[13]\./.test(mesh.userData.code) };
      shader.uniforms.shadowStrength = this.shadows;
      shader.uniforms.lightLevel = this.light;
      shader.vertexShader =
        'uniform vec3 rest; varying vec3 samplePoint; attribute float visibility; varying float fold;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `
          #include <begin_vertex>
          fold = visibility;
          samplePoint = mat3(modelMatrix) * position + rest;
        `,
        );
      shader.fragmentShader =
        'uniform sampler2D vesselMap; uniform float vesselStrength; uniform bool vascularSurface; uniform vec4 stimulus; uniform highp sampler3D field; uniform bool cerebellum; varying vec3 samplePoint; varying float fold; uniform float shadowStrength, lightLevel;\n' +
        shader.fragmentShader.replace(
          'vec3 outgoingLight = diffuseColor.rgb * matcapColor.rgb;',
          shading,
        );
    };
    material.customProgramCacheKey = () => (material.userData.tissue ? 'tissue' : 'paper');
  }
}
