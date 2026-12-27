import * as THREE from 'three';

// The surface bundle also contains medial, inferior and buried structures.
// Asset membership alone does not tell us what is visible from a lateral view.
const recessed = new Set([
  '1.1.1.1.3', // anterior cingulate
  '1.1.1.1.1', // cingulate gyrus
  '1.1.3.1.0', // primary visual cortex
  '1.1.4.2.0', // entorhinal cortex
  '1.1.4.6.0', // primary auditory cortex
  '1.1.4.5.0',
  '1.1.4.5.1', // olfactory tract and bulb
  '1.1.5.0.0', // subcortical white matter
  '3.4.4.0.0', // ventral lateral nucleus
  '9.2.0.0.0',
  '9.3.0.0.0', // cerebellar peduncles
  '2.3.0.0.0', // vermis
  '4.0.0.0.0', // brainstem
  '4.3.0.0.0', // pons
  '4.1.0.0.0', // medulla
  '4.1.2.0.0',
  '4.1.1.0.0', // olive and pyramid
]);

export function needsReveal(code: string | null | undefined, surface: boolean) {
  return !surface || recessed.has(code ?? '');
}

// The two parent meshes contain only the tissue left after segmentation.
export const brainstemCode = '4.0.0.0.0';
export function selectionIncludes(
  selected: string | null | undefined,
  code: string,
  surface: boolean,
) {
  if (selected === code) return true;
  if (selected === brainstemCode) return /^4\.[123]\./.test(code);
  return (
    selected === '0.0.0.0.0' &&
    surface &&
    /^1\.1\.[1234]\./.test(code) &&
    !code.startsWith('1.1.4.5.')
  );
}

// Preserve context for most structures, magnify small nuclei and fit long vessels.
export function focusScale(radius: number) {
  return Math.max(0.08, Math.min(1, radius / 0.48), radius * 0.92);
}

export const selectionColor = '#168cb4';

// Apply the same anchored displacement to the tissue pass and ID contour.
// The vector is in world units and parallel to the camera plane, so no
// vertex changes depth. The resting geometry remains available for picking.
export function bindLift(material: THREE.Material, rise: THREE.Vector3) {
  const edge = { value: 1 };
  material.userData.edgeLight = edge;
  const compile = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => key() + '-anchored';
  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer);
    shader.uniforms.rise = { value: rise };
    if (material.userData.tissue) {
      shader.uniforms.edgeLight = edge;
      shader.vertexShader =
        'varying float edgeBlend;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nedgeBlend = liftWeight;',
        );
      shader.fragmentShader =
        'uniform float edgeLight; varying float edgeBlend;\n' +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          `
          outgoingLight *= mix(edgeLight, 1., smoothstep(0.,.67,edgeBlend));
          #include <opaque_fragment>
        `,
        );
    }
    shader.vertexShader =
      'attribute float liftWeight; uniform vec3 rise;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        gl_Position += projectionMatrix * vec4(mat3(viewMatrix) * rise * liftWeight, 0.);
      `,
      );
  };
}

export class RegionLift {
  private offsets = new Map<string, number>();

  update(active: string | null, selected: string | null, dt: number, reduced: boolean) {
    if (active) this.offsets.set(active, this.offsets.get(active) ?? 0);
    if (selected) this.offsets.set(selected, this.offsets.get(selected) ?? 0);
    let moving = false;
    for (const [code, amount] of this.offsets) {
      const goal = code === active || code === selected ? 1 : 0;
      const next = reduced ? goal : THREE.MathUtils.damp(amount, goal, 19, dt);
      if (Math.abs(next - goal) < 0.005) {
        if (goal) this.offsets.set(code, goal);
        else this.offsets.delete(code);
      } else {
        this.offsets.set(code, next);
        moving = true;
      }
    }
    return moving;
  }

  amount(code: string) {
    return this.offsets.get(code) ?? 0;
  }

  render(
    meshes: THREE.Mesh[],
    up: THREE.Vector3,
    _renderer: THREE.WebGLRenderer,
    _camera: THREE.Camera,
    draw: () => void,
  ) {
    if (!this.offsets.size) return draw();
    const moved: THREE.Mesh[] = [];
    const raised: THREE.Vector3[] = [];
    for (const mesh of meshes) {
      const amount = this.amount(mesh.userData.code);
      if (!amount || !(mesh.material as THREE.Material).visible) continue;
      const rise = mesh.userData.rise as THREE.Vector3 | undefined;
      if (rise) {
        rise.copy(up).multiplyScalar(amount);
        raised.push(rise);
        continue;
      }
      mesh.matrixWorldAutoUpdate = false;
      const e = mesh.matrixWorld.elements;
      e[12] += up.x * amount;
      e[13] += up.y * amount;
      e[14] += up.z * amount;
      moved.push(mesh);
    }
    try {
      draw();
    } finally {
      for (const rise of raised) rise.setScalar(0);
      for (const mesh of moved) {
        mesh.matrixWorldAutoUpdate = true;
        mesh.updateMatrixWorld(true);
      }
    }
  }
}
