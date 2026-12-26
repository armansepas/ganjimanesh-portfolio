import * as T from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import type { BrainAtlas } from './brain-atlas';

const ease = T.MathUtils.smoothstep;
const tau = Math.PI * 2;

// A separate scene borrows the atlas renderer and immutable geometry. No
// changes to the live specimen, clipping plane, camera or layer materials.
export function blender(atlas: BrainAtlas) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, 0.1, 40);
  const motor = new T.Group(),
    brain = new T.Group();
  scene.add(motor, brain, new T.HemisphereLight(0xfff6ef, 0x754535, 1.65));
  for (const [x, y, z, intensity] of [
    [-3, 6, 4, 2.2],
    [3, 3, -4, 3.6],
    [2, 1, 4, 0.7],
  ]) {
    const light = new T.DirectionalLight(0xfff5ed, intensity);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const finish = (color: number, shininess = 45, specular = 0x777777) =>
    new T.MeshPhongMaterial({ color, shininess, specular });
  const enamel = finish(0x17433f),
    trim = finish(0x262826),
    steel = finish(0xa5a6a2, 90, 0xffffff);
  const glass = finish(0xc7ede6, 120, 0xffffff);
  glass.transparent = true;
  glass.depthWrite = false;
  glass.opacity = 0.13;
  glass.side = T.DoubleSide;
  const owned = new Set<T.BufferGeometry>();
  function part(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, y = 0) {
    owned.add(geometry);
    const mesh = new T.Mesh(geometry, material);
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  }
  function drum(top: number, bottom: number, h: number, y: number, material: T.Material) {
    return part(motor, new T.CylinderGeometry(top, bottom, h, 64), material, y);
  }
  function ring(radius: number, y: number, size: number, material: T.Material) {
    part(motor, new T.TorusGeometry(radius, size, 12, 72), material, y).rotation.x = Math.PI / 2;
  }
  drum(0.77, 0.83, 0.12, -1.48, trim);
  drum(0.63, 0.82, 0.66, -1.1, enamel);
  ring(0.79, -1.34, 0.018, steel);
  drum(0.65, 0.65, 0.11, -0.76, steel);
  drum(0.6, 0.64, 0.13, -0.65, trim);
  drum(0.91, 0.59, 1.95, 0.38, glass);
  ring(0.91, 1.355, 0.028, steel);
  ring(0.6, -0.58, 0.028, steel);
  const handle = new T.CatmullRomCurve3(
    [
      [0.82, 1, 0],
      [1.22, 1, 0],
      [1.24, 0.63, 0],
      [1.12, -0.08, 0],
      [0.68, -0.24, 0],
    ].map(([x, y, z]) => new T.Vector3(x, y, z)),
  );
  part(motor, new T.TubeGeometry(handle, 48, 0.06, 12), enamel);
  const dial = drum(0.165, 0.165, 0.13, -1.1, steel);
  dial.rotation.x = Math.PI / 2;
  dial.position.z = 0.75;
  const needle = part(motor, new T.BoxGeometry(0.025, 0.105, 0.02), trim, -1.05);
  needle.position.z = 0.821;
  for (let i = 0; i < 13; i++) {
    const tick = part(
      motor,
      new T.BoxGeometry(i % 3 ? 0.06 : 0.14, 0.011, 0.009),
      trim,
      -0.35 + i * 0.12,
    );
    tick.position.x = -0.29;
    tick.position.z = Math.sqrt((0.63 + i * 0.02) ** 2 - 0.29 ** 2);
  }
  const blades = new T.Group();
  motor.add(blades);
  for (let i = 0; i < 4; i++) {
    const arm = new T.Group();
    arm.rotation.y = (i * Math.PI) / 2;
    blades.add(arm);
    const blade = part(arm, new T.BoxGeometry(0.5, 0.03, 0.14), steel, -0.47);
    blade.position.x = 0.24;
    blade.rotation.z = 0.28;
    blade.rotation.x = 0.35;
  }
  const tissue = finish(0xd58d7c, 28, 0x674640);
  // Use the assembled base meshes even when the visitor is exploring a cut.
  for (const mesh of atlas.pickables) {
    const region = atlas.byCode.get(mesh.userData.code);
    if (!region?.surface || (mesh.material as T.Material).userData.pial) continue;
    const copy = new T.Mesh(mesh.geometry, tissue);
    mesh.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
    const root = atlas.regionObjects.get(mesh.userData.code);
    if (root?.parent) {
      const rest = root.parent.localToWorld(root.userData.rest.clone());
      copy.position.add(rest.sub(root.getWorldPosition(new T.Vector3())));
    }
    brain.add(copy);
  }
  const pulp = finish(0xffffff, 54, 0xb37b76);
  pulp.vertexColors = true;
  const fluid = new MarchingCubes(68, pulp, false, true, 30000);
  fluid.scale.setScalar(2.6);
  fluid.frustumCulled = false;
  scene.add(fluid);
  owned.add(fluid.geometry);
  const colors = [0x902c2e, 0xbb5651, 0xed9982, 0x651124, 0xe08670].map((c) => new T.Color(c));
  const flecks = colors.map((c) => finish(c.getHex(), 75));
  const lump = new T.IcosahedronGeometry(1, 1);
  const pieces = Array.from({ length: 126 }, (_, i) => {
    const mesh = part(scene, lump, flecks[i % flecks.length]);
    const a = i * 2.39996;
    const radius = Math.sqrt((i + 0.5) / 126);
    const size = 0.018 + 0.058 * (0.5 + 0.5 * Math.sin(i * 73));
    return { mesh, a, radius, size };
  });
  const pool = new T.Group();
  scene.add(pool);
  const film = finish(0x751122, 90, 0xb47f72);
  const drop = new T.SphereGeometry(1, 24, 12);
  for (let i = 0; i < 86; i++) {
    const angle = i * 2.39996;
    const size = i < 28 ? 0.32 + 0.12 * Math.cos(i) : 0.012 + 0.045 * Math.sin(i) ** 2;
    const radius = i < 28 ? 0.96 + 0.18 * Math.sin(i * 5) : 1.32 + 0.44 * Math.cos(i * 9);
    const bead = part(pool, drop, film);
    bead.position.set(radius * Math.cos(angle), 0, radius * 0.77 * Math.sin(angle));
    bead.scale.set(size * 1.4, size * 0.14, size);
    bead.rotation.y = -angle;
  }
  pool.position.y = -0.84;
  const point = new T.Vector3();
  const add = (x: number, y: number, z: number, strength: number, i: number) => {
    fluid.addBall(
      0.5 + x / 5.2,
      0.5 + y / 5.2,
      0.5 + z / 5.2,
      strength,
      64,
      colors[i % colors.length],
    );
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let start = performance.now();
  const replay = atlas.root.querySelector<HTMLButtonElement>('[data-replay]')!;
  const exit = atlas.root.querySelector<HTMLButtonElement>('[data-exit-blender]')!;
  function frame() {
    const time = reduced ? 7 : Math.min(7, (performance.now() - start) / 1000);
    camera.aspect = atlas.width / atlas.height;
    camera.position.set(
      0.15,
      1.28,
      Math.max(8.1, 5.8 / camera.aspect) - ease(time, 4.6, 6.6) * 1.8,
    );
    camera.lookAt(0, 0.25 - 0.65 * ease(time, 4.6, 6.6), 0);
    camera.updateProjectionMatrix();
    const settle = ease(time, 4.9, 6.5);
    pool.visible = settle > 0;
    pool.scale.setScalar(Math.sqrt(settle));
    const toss = Math.min(time / 1.85, 1);
    const grind = ease(time, 1.85, 3.75);
    const eject = ease(time, 3.72, 4.56);
    const launch = ease(time, 0, 0.8);
    motor.position.y = -4.6 * (1 - launch) - 5 * ease(time, 4.05, 4.95);
    motor.position.x = 0.022 * Math.sin(time * 92) * grind * (1 - eject);
    motor.visible = time < 5;
    blades.rotation.y = time * 44;
    brain.position.set(-0.98 * (1 - toss), 0.06 + 8.6 * toss * (1 - toss) - 0.41 * grind, 0);
    brain.rotation.set(0.32 * time, 1.3 + tau * toss + grind * 13, 0.5 * Math.sin(toss * tau));
    brain.scale.setScalar((0.86 - 0.32 * launch) * (1 - grind));
    brain.visible = grind < 1;
    fluid.visible = time > 1.9;
    fluid.reset();
    for (const [i, { mesh, a, radius, size }] of pieces.entries()) {
      mesh.visible = grind > i / 140;
      if (!mesh.visible) continue;
      const swirl = a + time * 14 * (1 - eject);
      const r = radius * (0.32 + 0.08 * grind);
      const level = -0.37 + grind * (0.19 + radius ** 2 * 0.53) + 0.09 * Math.sin(3 * swirl);
      const flight = T.MathUtils.clamp((time - 3.76 - radius * 0.36) / (1.35 + size * 5), 0, 1);
      const land = -0.74 + 0.48 * (1 - radius) + size + 0.09 * Math.sin(a * 9);
      const arc = 4 * flight * (1 - flight);
      const reach = radius * (1.06 + size * 5 + (i % 7 === 0 ? 0.43 : 0));
      point.set(r * Math.cos(swirl), level, r * Math.sin(swirl));
      point.lerp(new T.Vector3(reach * Math.cos(a), land, reach * 0.78 * Math.sin(a)), flight);
      point.y += arc * (1.94 + 0.32 * Math.sin(a)) + 0.09 * Math.sin(time * 5 + i) * (1 - flight);
      mesh.position.copy(point);
      mesh.position.y += settle * (0.14 + 0.055 * Math.sin(i * 13));
      if (i % 7 === 0) mesh.position.y = -0.8 * settle + point.y * (1 - settle);
      mesh.rotation.set(a + flight * 7, a, swirl);
      mesh.scale.set(size * (1.45 + settle), size * 0.78, size * 1.15);
      if (i % 2 === 0) add(point.x, point.y, point.z, 0.05 + size * 1.25, i);
      if (flight > 0.9 && i % 7 !== 0)
        add(point.x, -0.78, point.z, 0.128 * ease(flight, 0.9, 1), i + 2);
    }
    // Flatten the underside as the mass settles into the pool.
    if (fluid.visible) {
      fluid.update();
      const position = fluid.geometry.attributes.position;
      for (let i = 0; i < fluid.count; i++) {
        const y = position.getY(i);
        if (y < -0.32) position.setY(i, T.MathUtils.lerp(y, -0.32, settle * 0.96));
      }
    }
    atlas.renderer.clear();
    atlas.renderer.render(scene, camera);
    replay.hidden = time < 7 || reduced;
    if (time < 7) atlas.invalidate();
  }
  function close() {
    atlas.finale = null;
    atlas.root.classList.remove('is-blending');
    const materials = new Set<T.Material>();
    scene.traverse((obj) => {
      if (obj instanceof T.Mesh) materials.add(obj.material);
    });
    materials.forEach((m) => m.dispose());
    owned.forEach((g) => g.dispose());
    replay.onclick = exit.onclick = null;
    atlas.resize();
    atlas.invalidate();
    atlas.canvas.focus({ preventScroll: true });
  }
  replay.onclick = () => {
    start = performance.now();
    atlas.invalidate();
  };
  exit.onclick = close;
  atlas.root.classList.add('is-blending');
  atlas.finale = { frame, close };
  exit.focus({ preventScroll: true });
  atlas.invalidate();
}
