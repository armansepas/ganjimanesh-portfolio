import * as THREE from 'three';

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
