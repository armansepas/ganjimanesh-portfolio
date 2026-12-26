import * as THREE from 'three';

// Translate parallel to the camera plane. Every vertex keeps its original
// depth and perspective scale, even at close zoom. Picking uses the rest pose.
export class RegionLift {
  // The detailed cortex is an open sheet. Keep a recessed, shaded copy at
  // its footprint so lifting an edge never exposes the paper behind it.
  private backing = new THREE.Scene();
  private shade = new THREE.ShaderMaterial({
    // Draw only in the cracks where the main pass left the depth buffer clear.
    vertexShader: `void main(){
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      gl_Position.z=gl_Position.w;
    }`,
    fragmentShader: `void main(){ gl_FragColor=vec4(.48,.25,.20,1.); }`,
    depthWrite: false,
  });
  private copies: THREE.Mesh[] = [];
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
    renderer: THREE.WebGLRenderer,
    camera: THREE.Camera,
    draw: () => void,
  ) {
    if (!this.offsets.size) return draw();
    const moved: THREE.Mesh[] = [];
    let used = 0;
    for (const mesh of meshes) {
      const amount = this.amount(mesh.userData.code);
      if (!amount || !(mesh.material as THREE.Material).visible) continue;
      if ((mesh.material as THREE.Material).userData.pial) {
        let copy = this.copies[used++];
        if (!copy) {
          copy = new THREE.Mesh(mesh.geometry, this.shade);
          copy.matrixAutoUpdate = false;
          this.copies.push(copy);
          this.backing.add(copy);
        }
        copy.geometry = mesh.geometry;
        copy.matrix.copy(mesh.matrixWorld);
        copy.matrixWorldNeedsUpdate = true;
        copy.visible = true;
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
      if (used) {
        for (let i = used; i < this.copies.length; i++) this.copies[i].visible = false;
        renderer.render(this.backing, camera);
      }
    } finally {
      for (const mesh of moved) {
        mesh.matrixWorldAutoUpdate = true;
        mesh.updateMatrixWorld(true);
      }
    }
  }
}
