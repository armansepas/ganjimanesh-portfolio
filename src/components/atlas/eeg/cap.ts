import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as THREE from 'three';

// Simplified scalp envelope in the atlas world frame. A separate fit is used
// when the optional portrait is visible. Positions illustrate the 10–20 layout.
const up = new THREE.Vector3(0, 1, 0);
function point(x: number, z: number) {
  const r = Math.hypot(x, z);
  const s = Math.sin(r) / Math.max(0.0001, r);
  return new THREE.Vector3(1.075 * s * x, 1.19 * Math.cos(r) - 0.02, 1.39 * s * z);
}
export const sites: Record<string, number[]> = {
  Fp1: [-0.48, 1.41],
  Fp2: [0.48, 1.41],
  F7: [-1.22, 0.89],
  F3: [-0.69, 0.72],
  Fz: [0, 0.79],
  F4: [0.69, 0.72],
  F8: [1.22, 0.89],
  T7: [-1.55, 0],
  C3: [-0.78, 0],
  Cz: [0, 0],
  C4: [0.78, 0],
  T8: [1.55, 0],
  P7: [-1.22, -0.89],
  P3: [-0.69, -0.72],
  Pz: [0, -0.79],
  P4: [0.69, -0.72],
  P8: [1.22, -0.89],
  O1: [-0.48, -1.41],
  O2: [0.48, -1.41],
};
function tube(points: THREE.Vector3[], radius: number, material: THREE.Material) {
  const path = new THREE.CatmullRomCurve3(points);
  return new THREE.Mesh(
    new THREE.TubeGeometry(path, Math.max(24, points.length * 2), radius, 7),
    material,
  );
}
// Seamless, mipmapped knit. The yarn and ventilation holes fade into a
// single shade at distance, avoiding shimmer during close camera moves.
function knit() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#91c7c4';
  ctx.fillRect(0, 0, 64, 64);
  for (let i = 0; i <= 64; i += 16) {
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#e1f3eb';
    ctx.beginPath();
    ctx.moveTo(i - 8, 0);
    for (let y = 0; y < 64; y += 16) {
      ctx.lineTo(i + 3, y + 8);
      ctx.lineTo(i - 8, y + 16);
    }
    ctx.stroke();
  }
  ctx.globalCompositeOperation = 'destination-out';
  for (const x of [16, 48]) {
    ctx.beginPath();
    ctx.ellipse(x, x, 6, 8, 0, 0, 2 * Math.PI);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(78, 23);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class Cap {
  group = new THREE.Group();
  private cloth = new THREE.MeshStandardMaterial({
    color: 0x488f88,
    map: knit(),
    transparent: true,
    opacity: 0.25,
    depthWrite: false,
    roughness: 0.85,
  });
  private strap = new THREE.MeshStandardMaterial({
    color: 0x295958,
    roughness: 0.78,
    transparent: true,
  });
  private ceramic = new THREE.MeshStandardMaterial({
    color: 0xfff1d1,
    roughness: 0.45,
    transparent: true,
  });
  private silver = new THREE.MeshStandardMaterial({
    color: 0xadbdbd,
    roughness: 0.32,
    metalness: 0.24,
    transparent: true,
  });
  private leads = [0xcc8857, 0x546e8a, 0xbac4b7, 0xa65941].map(
    (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.52, transparent: true }),
  );
  private contacts = new Map<string, THREE.Mesh<THREE.CylinderGeometry, THREE.MeshBasicMaterial>>();
  private dropper = new THREE.Group();
  private gel = new THREE.Mesh(
    new THREE.SphereGeometry(0.043, 16, 12),
    new THREE.MeshBasicMaterial({ color: 0x68ebdb }),
  );
  private cable = new THREE.Group();
  private status = new THREE.MeshBasicMaterial({ color: 0xf7b45b, transparent: true });
  constructor() {
    const shell = new THREE.Mesh(
      new THREE.SphereGeometry(1, 64, 28, 0, Math.PI * 2, 0, 1.59),
      this.cloth,
    );
    shell.scale.set(1.075, 1.19, 1.39);
    shell.position.y = -0.02;
    this.group.add(shell);
    // Batch the stitched panels, electrode housings and insulated leads by
    // material. Only the small indicator faces change independently.
    const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const add = (mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>) => {
      mesh.updateWorldMatrix(true, false);
      const parts = batches.get(mesh.material) ?? [];
      parts.push(mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
      batches.set(mesh.material, parts);
    };
    const ring = (radius: number, thickness: number) => {
      const line = Array.from({ length: 81 }, (_, i) =>
        point(radius * Math.cos((i * Math.PI) / 40), radius * Math.sin((i * Math.PI) / 40)),
      );
      add(tube(line, thickness, this.strap));
    };
    ring(1.59, 0.028);
    ring(1.547, 0.018);
    ring(0.78, 0.013);
    for (const angle of [0, Math.PI / 2, 0.76, -0.76]) {
      add(
        tube(
          Array.from({ length: 41 }, (_, i) => {
            const d = (i - 20) * 0.079;
            return point(d * Math.cos(angle), d * Math.sin(angle));
          }),
          0.018,
          this.strap,
        ),
      );
    }
    const disk = new THREE.CylinderGeometry(0.082, 0.096, 0.046, 32);
    const seal = new THREE.TorusGeometry(0.097, 0.012, 8, 32);
    const lip = new THREE.TorusGeometry(0.052, 0.009, 8, 24);
    let lead = 0;
    const socket = new THREE.CylinderGeometry(0.061, 0.061, 0.022, 24);
    const center = new THREE.CylinderGeometry(0.038, 0.038, 0.012, 20);
    for (const [name, [x, z]] of Object.entries(sites)) {
      const holder = new THREE.Group();
      holder.position.copy(point(x, z));
      holder.quaternion.setFromUnitVectors(
        up,
        holder.position
          .clone()
          .addScaledVector(up, 0.02)
          .divide(new THREE.Vector3(1.075 ** 2, 1.19 ** 2, 1.39 ** 2))
          .normalize(),
      );
      const rim = new THREE.Mesh(disk, this.ceramic);
      const metal = new THREE.Mesh(socket, this.silver);
      metal.position.y = 0.035;
      const contact = new THREE.Mesh(
        center,
        new THREE.MeshBasicMaterial({ color: 0x183c3b, transparent: true }),
      );
      contact.position.y = 0.052;
      const gasket = new THREE.Mesh(seal, this.strap);
      const edge = new THREE.Mesh(lip, this.ceramic);
      gasket.rotation.x = edge.rotation.x = Math.PI / 2;
      edge.position.y = 0.047;
      holder.add(rim, metal, gasket, edge, contact);
      for (const mesh of [rim, metal, gasket, edge]) {
        add(mesh);
        holder.remove(mesh);
      }
      this.contacts.set(name, contact);
      this.group.add(holder);
      {
        // Leads follow the cap toward the small connector at the back.
        const end = Math.atan2(z, x);
        const lane = (lead - 9) * 0.009;
        const target = (x < 0 ? 1.5 * Math.PI : -Math.PI / 2) + lane;
        const start = x < 0 && end < 0 ? end + 2 * Math.PI : end;
        const path = Array.from({ length: 29 }, (_, i) => {
          const t = i / 28,
            a = start + (target - start) * t;
          const d = THREE.MathUtils.lerp(Math.hypot(x, z), 1.53, t);
          return point(Math.cos(a) * d, Math.sin(a) * d).multiplyScalar(
            1.02 + 0.007 * Math.sin(i * 0.112),
          );
        });
        add(tube(path, 0.007, this.leads[lead++ % this.leads.length]));
      }
    }
    for (const [material, parts] of batches) {
      const geometry = mergeGeometries(parts);
      this.group.add(new THREE.Mesh(geometry, material));
      parts.forEach((part) => part.dispose());
    }
    const plug = new THREE.Mesh(new RoundedBoxGeometry(0.28, 0.16, 0.12, 2, 0.025), this.strap);
    plug.position.set(0, 0.02, -1.4);
    this.cable.add(
      plug,
      tube(
        [
          [0, 0.02, -1.4],
          [0, -0.14, -1.53],
          [0.06, -0.38, -1.54],
          [0.22, -0.46, -1.45],
        ].map((v) => new THREE.Vector3(...v)),
        0.032,
        this.strap,
      ),
    );
    // Compact headstage with a status lamp and individual connector sockets.
    const amp = new THREE.Group();
    amp.position.set(0.25, -0.59, -1.43);
    amp.rotation.y = -0.24;
    const housing = new THREE.Mesh(new RoundedBoxGeometry(0.55, 0.28, 0.18, 3, 0.05), this.ceramic);
    const bezel = new THREE.Mesh(new RoundedBoxGeometry(0.49, 0.22, 0.045, 2, 0.024), this.strap);
    bezel.position.z = -0.087;
    amp.add(housing, bezel);
    for (let i = 0; i < 5; i++) {
      const port = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.015, 14),
        i === 0 ? this.status : this.silver,
      );
      port.rotation.x = Math.PI / 2;
      port.position.set(-0.155 + i * 0.077, 0.022, -0.112);
      amp.add(port);
    }
    this.cable.add(amp);
    this.group.add(this.cable);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.018, 0.16, 18), this.ceramic);
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.077, 0.077, 0.27, 20),
      new THREE.MeshStandardMaterial({ color: 0x58c4b6 }),
    );
    barrel.position.y = 0.21;
    nozzle.position.y = 0.01;
    this.dropper.add(nozzle, barrel);
    this.group.add(this.dropper, this.gel);
    this.dropper.visible = this.gel.visible = false;
    this.group.visible = false;
  }

  opacity(amount: number) {
    this.status.opacity = Math.min(1, amount * 2);
    this.cloth.opacity = amount * 0.87;
    for (const lead of this.leads) lead.opacity = Math.min(1, amount * 1.65);
    this.strap.opacity = this.silver.opacity = this.ceramic.opacity = Math.min(1, amount * 2);
    for (const c of this.contacts.values()) c.material.opacity = Math.min(1, amount * 2.2);
  }

  fit(t: number) {
    this.dropper.visible = this.gel.visible = false;
    this.group.visible = true;
    this.group.position.y = 2.55 * (1 - t) ** 3;
    this.group.rotation.z = 0.17 * (1 - t);
  }

  prepare(name: string, t: number) {
    const holder = this.contacts.get(name)!.parent!;
    this.dropper.visible = this.gel.visible = t < 1;
    this.dropper.quaternion.copy(holder.quaternion);
    const offset = up.clone().applyQuaternion(holder.quaternion);
    this.dropper.position
      .copy(holder.position)
      .addScaledVector(offset, 0.28 + 0.4 * (2 * t - 1) ** 2);
    this.gel.position.copy(holder.position).addScaledVector(offset, 0.08 + 0.25 * (1 - t));
    this.gel.scale.set(0.8, 1.65 - t, 0.8);
  }

  lights(ready: string[], active = '') {
    this.status.color.setHex(ready.length >= 3 ? 0x67ffc2 : 0xf7b45b);
    for (const [name, c] of this.contacts) {
      c.material.color.setHex(
        name === active ? 0xffb44a : ready.includes(name) ? 0x56efc3 : 0x193b3a,
      );
    }
  }

  // Orbit around the same coordinates used for the actual socket. This also
  // works for posterior and midline contacts that were hidden in a side view.
  view(name: string) {
    const { x, y, z } = this.contacts.get(name)!.parent!.position;
    return {
      theta: Math.atan2(x, z),
      phi: THREE.MathUtils.clamp(Math.atan2(Math.hypot(x, z), y), 0.32, 1.43),
    };
  }

  dispose() {
    this.cloth.map?.dispose();
    this.group.removeFromParent();
    const assets = new Set<THREE.BufferGeometry | THREE.Material>();
    this.group.traverse((node) => {
      if (node instanceof THREE.Mesh) {
        assets.add(node.geometry);
        assets.add(node.material);
      }
    });
    assets.forEach((item) => item.dispose());
  }
}
