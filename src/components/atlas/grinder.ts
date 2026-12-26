import * as T from 'three';
import { MeshoptSimplifier } from 'meshoptimizer';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Callout } from './callout';
import { Crank, Flywheel } from './crank';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import type { BrainAtlas } from './brain-atlas';

export const ready = MeshoptSimplifier.ready;

// The specimen only spans a few hundred pixels here. Reuse the atlas normals
// and positions, with a coarser triangle index unique to this scene.
function smallSpecimen(source: T.BufferGeometry) {
  const index = source.index;
  if (!index || !MeshoptSimplifier.supported) return source;
  const geometry = new T.BufferGeometry();
  const attr = source.attributes.position;
  const positions = new Float32Array(attr.count * 3);
  for (let i = 0; i < attr.count; i++) {
    positions[i * 3] = attr.getX(i);
    positions[i * 3 + 1] = attr.getY(i);
    positions[i * 3 + 2] = attr.getZ(i);
  }
  const [indices] = MeshoptSimplifier.simplify(
    new Uint32Array(index.array),
    positions,
    3,
    Math.floor(index.count / 21) * 3,
    0.015,
  );
  geometry.setAttribute('position', new T.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', source.attributes.normal.clone());
  geometry.setIndex(new T.BufferAttribute(indices, 1));
  return geometry;
}

const ease = T.MathUtils.smoothstep;
const tau = Math.PI * 2;

// A separate scene borrows the atlas renderer and immutable geometry. No
// changes to the live specimen, clipping plane, camera or layer materials.
export function grinder(atlas: BrainAtlas, callout: Callout, fromZoom = false) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-3, 3, 3, -3, 0.1, 40);
  const iron = new T.Group(),
    brain = new T.Group();
  scene.add(iron, brain, new T.HemisphereLight(0xfff6ef, 0x754535, 1.65));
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
  const steel = finish(0x89887e, 66, 0xf7eade),
    dark = finish(0x231d18, 18, 0x272520);
  const brass = finish(0xb27736, 48, 0xffd193),
    wood = finish(0x8e321b, 26, 0xac8051);
  const cast = finish(0x3c504c, 20, 0x999586);
  // Pitted iron and worn paint, generated once for the entire casting.
  const grain = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < grain.length; i += 4) {
    const value = Math.random() > 0.987 ? 60 : 178 + Math.random() * 77;
    grain.set([value, value, value, 255], i);
  }
  const patina = new T.DataTexture(grain, 128, 128);
  patina.wrapS = patina.wrapT = T.RepeatWrapping;
  patina.repeat.set(3, 2);
  patina.needsUpdate = true;
  cast.map = cast.bumpMap = patina;
  cast.bumpScale = 0.012;
  const owned = new Set<T.BufferGeometry>();
  function part(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material, y = 0) {
    owned.add(geometry);
    const mesh = new T.Mesh(geometry, material);
    mesh.position.y = y;
    parent.add(mesh);
    return mesh;
  }
  const at = (x: number, y: number, z: number) => new T.Vector3(x, y, z);
  function shaft(
    parent: T.Object3D,
    a: T.Vector3,
    b: T.Vector3,
    r: number,
    mat: T.Material,
    r2 = r,
    n = 28,
  ) {
    const mesh = part(parent, new T.CylinderGeometry(r2, r, a.distanceTo(b), n), mat);
    mesh.position.lerpVectors(a, b, 0.5);
    mesh.quaternion.setFromUnitVectors(at(0, 1, 0), b.clone().sub(a).normalize());
    return mesh;
  }
  function collar(x: number, y: number, z: number, r: number, thickness: number, mat: T.Material) {
    const mesh = part(iron, new T.TorusGeometry(r, thickness, 8, 44), mat);
    mesh.position.set(x, y, z);
    return mesh;
  }
  // Flared feed hopper with a rolled lip and dark throat.
  const hopper = part(
    iron,
    new T.LatheGeometry(
      [
        [0.29, 0.12],
        [0.33, 0.52],
        [0.37, 0.69],
        [0.69, 0.99],
        [0.75, 1.12],
        [0.73, 1.16],
        [0.67, 1.11],
        [0.32, 0.75],
        [0.26, 0.51],
        [0.25, 0.14],
      ].map(([x, y]) => new T.Vector2(x, y)),
      64,
    ),
    cast,
  );
  hopper.position.x = -0.34;
  collar(-0.34, 1.13, 0, 0.72, 0.044, steel).rotation.x = Math.PI / 2;
  collar(-0.34, 0.66, 0, 0.36, 0.026, brass).rotation.x = Math.PI / 2;
  shaft(iron, at(-0.34, 0.44, 0), at(-0.34, 0.48, 0), 0.28, dark);
  // Tapered housing and bench foot.
  shaft(iron, at(-1.22, 0.09, 0), at(1.14, 0.09, 0), 0.46, cast, 0.29);
  for (const x of [0.56, 0.67, 0.78])
    shaft(iron, at(x, 0.09, 0), at(x + 0.04, 0.09, 0), 0.35, steel);
  shaft(iron, at(0.06, -1.21, 0), at(0.06, -0.1, 0), 0.39, cast, 0.21);
  shaft(iron, at(0.06, -1.32, 0), at(0.06, -1.16, 0), 0.59, cast, 0.46);
  shaft(iron, at(0.06, -1.35, 0), at(0.06, -1.31, 0), 0.59, dark);
  for (const x of [-0.37, 0.49])
    shaft(iron, at(x, -1.23, 0.11), at(x, -1.15, 0.11), 0.064, steel, 0.064, 6);
  const badge = shaft(iron, at(-0.23, 0.09, 0.37), at(-0.23, 0.09, 0.42), 0.16, brass);
  badge.scale.x = 1.48;
  collar(-0.23, 0.09, 0.428, 0.108, 0.012, dark).scale.x = 1.5;
  for (const x of [-0.29, -0.23, -0.17])
    shaft(iron, at(x, 0.05, 0.432), at(x, 0.13, 0.432), 0.012, dark);

  const outlet = -1.22;
  shaft(iron, at(outlet, 0.09, -0.29), at(outlet, 0.09, 0.7), 0.46, cast, 0.52);
  shaft(iron, at(outlet, 0.09, 0.65), at(outlet, 0.09, 0.83), 0.54, steel);
  collar(outlet, 0.09, 0.82, 0.49, 0.056, steel);
  collar(outlet, 0.09, 0.84, 0.43, 0.019, dark);
  for (let i = 0; i < 6; i++) {
    const a = (tau * i) / 6;
    const lug = part(iron, new T.BoxGeometry(0.14, 0.11, 0.17), steel);
    lug.position.set(outlet + 0.54 * Math.cos(a), 0.09 + 0.54 * Math.sin(a), 0.74);
    lug.rotation.z = a;
  }
  shaft(iron, at(outlet, 0.09, 0.83), at(outlet, 0.09, 0.92), 0.08, brass, 0.08, 6);
  const holes: T.Vector3[] = [];
  for (const [radius, count] of [
    [0.16, 8],
    [0.28, 13],
    [0.38, 18],
  ]) {
    for (let i = 0; i < count; i++) {
      const a = (tau * i) / count + radius * 4;
      const hole = at(outlet + radius * Math.cos(a), 0.09 + radius * Math.sin(a), 0.835);
      shaft(iron, hole, hole.clone().add(at(0, 0, 0.01)), 0.042, dark, 0.042, 12);
      holes.push(hole);
    }
  }

  const arm = new T.Group();
  arm.position.set(1.22, 0.09, 0.51);
  iron.add(arm);
  shaft(iron, at(1.22, 0.09, -0.18), at(1.22, 0.09, 0.42), 0.25, cast);
  shaft(iron, at(1.22, 0.09, 0.39), at(1.22, 0.09, 0.54), 0.19, brass);
  shaft(arm, at(0, 0, -0.02), at(0, 0, 0.12), 0.145, steel);
  shaft(arm, at(0, 0, 0.12), at(0, 0, 0.17), 0.09, dark, 0.09, 6);
  const throwRadius = 0.95;
  const crankPath = new T.CatmullRomCurve3([
    at(0, 0, 0),
    at(0.23, 0, 0),
    at(0.68, 0, 0.16),
    at(throwRadius, 0, 0.16),
  ]);
  part(arm, new T.TubeGeometry(crankPath, 32, 0.069, 16), steel);
  shaft(arm, at(throwRadius, 0, 0.08), at(throwRadius, 0, 0.32), 0.119, brass);
  const grip = part(
    arm,
    new T.LatheGeometry(
      [
        [0, 0],
        [0.12, 0],
        [0.13, 0.07],
        [0.108, 0.14],
        [0.127, 0.33],
        [0.17, 0.48],
        [0.16, 0.56],
        [0.1, 0.6],
        [0, 0.6],
      ].map(([x, y]) => new T.Vector2(x, y)),
      40,
    ),
    wood,
  );
  grip.rotation.x = Math.PI / 2;
  grip.position.set(throwRadius, 0, 0.3);
  shaft(arm, at(throwRadius, 0, 0.89), at(throwRadius, 0, 0.92), 0.067, brass);
  const tissue = finish(0xd58d7c, 28, 0x674640);
  // Use the assembled base meshes even when the visitor is exploring a cut.
  for (const mesh of atlas.pickables) {
    const region = atlas.byCode.get(mesh.userData.code);
    if (!region?.surface || (mesh.material as T.Material).userData.pial) continue;
    const simplified = smallSpecimen(mesh.geometry);
    if (simplified !== mesh.geometry) owned.add(simplified);
    const copy = new T.Mesh(simplified, tissue);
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
  const drop = new T.SphereGeometry(1, 12, 7);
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
  // Reveal a growing length of each strand along a gravity-bent path.
  const strands = holes.map((hole, i) => {
    const tip = hole.clone().add(at(0.06 * Math.sin(i), -0.88 - hole.y, 0.33 + 0.08 * Math.cos(i)));
    const path = new T.CatmullRomCurve3([
      hole,
      hole.clone().add(at(0, 0, 0.13)),
      hole.clone().add(at(0.023 * Math.cos(i), -0.15, 0.26)),
      tip,
      tip.clone().add(at(0.16 * Math.cos(i), -0.13, 0.12 * Math.sin(i))),
    ]);
    return part(iron, new T.TubeGeometry(path, 28, 0.035, 8), flecks[i % 5]);
  });
  const mince = new T.Group();
  scene.add(mince);
  mince.add(pool, fluid, ...pieces.map((p) => p.mesh));
  mince.position.set(outlet, -0.88, 1.16);
  mince.scale.setScalar(0.54);
  // Build the wet surface once. Move its base and scale its volume as the
  // crank feeds material instead of polygonising a 3D grid on every input.
  fluid.reset();
  for (const [i, { mesh, a, radius, size }] of pieces.entries()) {
    const x = radius * 1.32 * Math.cos(a),
      z = radius * Math.sin(a);
    const y = -0.74 + 0.55 * (1 - radius) + 0.09 * Math.sin(a * 9);
    mesh.position.set(x, y + 0.18, z);
    mesh.rotation.set(a, a * 3, 0);
    mesh.scale.set(size * 2.25, size * 0.85, size);
    fluid.addBall(0.5 + x / 5.2, 0.5 + y / 5.2, 0.5 + z / 5.2, 0.102 + size, 64, colors[i % 5]);
  }
  fluid.update();
  const pos = fluid.geometry.attributes.position;
  for (let i = 0; i < fluid.count; i++) if (pos.getY(i) < -0.32) pos.setY(i, -0.32);
  // Batch the fixed fittings, droplets and tissue fragments by material.
  function batch(group: T.Group, meshes: T.Mesh[]) {
    const groups = new Map<T.Material, T.BufferGeometry[]>();
    for (const mesh of meshes) {
      mesh.updateMatrix();
      const material = mesh.material as T.Material;
      if (!groups.has(material)) groups.set(material, []);
      groups.get(material)!.push(mesh.geometry.clone().applyMatrix4(mesh.matrix));
      group.remove(mesh);
    }
    for (const [material, geometries] of groups) {
      part(group, mergeGeometries(geometries), material);
      geometries.forEach((g) => g.dispose());
    }
  }
  batch(pool, [...pool.children] as T.Mesh[]);
  batch(
    mince,
    pieces.map((p) => p.mesh),
  );
  batch(
    iron,
    iron.children.filter(
      (mesh): mesh is T.Mesh => mesh instanceof T.Mesh && !strands.includes(mesh),
    ),
  );

  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const control = atlas.root.querySelector<HTMLButtonElement>('[data-crank]')!;
  const surface = atlas.root.querySelector<HTMLElement>('[data-grind-surface]')!;
  const status = atlas.root.querySelector<HTMLElement>('[data-grind-status]')!;
  const meter = atlas.root.querySelector<HTMLProgressElement>('[data-grind-progress]')!;
  const replay = atlas.root.querySelector<HTMLButtonElement>('[data-replay]')!;
  const exit = atlas.root.querySelector<HTMLButtonElement>('[data-exit-grinder]')!;
  const drive = new Flywheel();
  let crank = new Crank(),
    finished = 0,
    started = 0,
    last = 0,
    ready = false,
    ground = false;
  let drag: { id: number; angle: number; moved: boolean } | null = null;
  let centerX = 0,
    centerY = 0,
    scaleY = 1;
  const events = new AbortController();
  const options = { signal: events.signal };
  const ray = new T.Raycaster();
  const pointer = new T.Vector2();
  const initial = new T.Quaternion()
    .setFromAxisAngle(at(1, 0, 0), -Math.atan2(3.7, 12))
    .multiply(atlas.camera.quaternion.clone().invert());
  const rotation = new T.Quaternion();
  const euler = new T.Euler();
  const pivot = new T.Vector3(),
    handle = new T.Vector3();
  let hoverFrame = 0;
  let zoom = 1,
    goalZoom = 1;
  let orbit: { id: number; x: number; start: number; moved: boolean } | null = null;
  function zoomBy(factor: number) {
    if (!ground) return;
    callout.hide();
    goalZoom = T.MathUtils.clamp(goalZoom / factor, 0.68, 2.4);
    atlas.invalidate();
  }
  atlas.root
    .querySelectorAll<HTMLElement>('[data-zoom]')
    .forEach((button) =>
      button.addEventListener('click', () => zoomBy(Number(button.dataset.zoom)), options),
    );
  surface.addEventListener(
    'pointerdown',
    (e) => {
      if (!ground || !e.isPrimary) return;
      orbit = { id: e.pointerId, x: e.clientX, start: mince.rotation.y, moved: false };
      surface.setPointerCapture(e.pointerId);
    },
    options,
  );
  surface.addEventListener(
    'pointercancel',
    () => {
      orbit = null;
    },
    options,
  );
  surface.addEventListener(
    'pointerup',
    (e) => {
      if (orbit?.id === e.pointerId && !orbit.moved) inspect(e, true);
      orbit = null;
    },
    options,
  );

  function inspect(event: PointerEvent | MouseEvent, pin: boolean) {
    if (!ground || (callout.pinned && !pin)) return;
    const box = surface.getBoundingClientRect();
    pointer.set(
      (2 * (event.clientX - box.left)) / box.width - 1,
      1 - (2 * (event.clientY - box.top)) / box.height,
    );
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObject(mince, true)[0];
    surface.style.cursor = hit ? 'pointer' : '';
    if (hit) callout.showMixture(hit.point.project(camera), pin);
    else callout.hide();
  }
  surface.addEventListener(
    'pointermove',
    (e) => {
      if (orbit?.id === e.pointerId) {
        const distance = e.clientX - orbit.x;
        if (Math.abs(distance) > 4) orbit.moved = true;
        if (orbit.moved) {
          cancelAnimationFrame(hoverFrame);
          callout.hide();
          mince.rotation.y = orbit.start + distance * 0.012;
          atlas.invalidate();
        }
        return;
      }
      if (!ground || e.pointerType === 'touch' || callout.pinned) return;
      cancelAnimationFrame(hoverFrame);
      hoverFrame = requestAnimationFrame(() => inspect(e, false));
    },
    options,
  );
  surface.addEventListener(
    'pointerleave',
    () => {
      cancelAnimationFrame(hoverFrame);
      if (!callout.pinned) callout.hide();
    },
    options,
  );
  function tap() {
    if (finished) return;
    if (!drive.moving) last = performance.now();
    drive.tap();
    atlas.invalidate();
  }
  surface.addEventListener(
    'click',
    () => {
      if (!ground) tap();
    },
    options,
  );
  surface.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (ground) zoomBy(Math.exp(e.deltaY * 0.0011));
      else if (e.deltaY < 0 && !finished && !crank.progress) close();
    },
    options,
  );
  function pointerAngle(e: PointerEvent) {
    const bounds = atlas.root.getBoundingClientRect();
    return Math.atan2(
      (centerY + bounds.top - e.clientY) / scaleY,
      e.clientX - bounds.left - centerX,
    );
  }
  control.addEventListener(
    'pointerdown',
    (e) => {
      if (drag || e.button !== 0 || !ready) return;
      control.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, angle: pointerAngle(e), moved: false };
    },
    options,
  );
  control.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId !== drag?.id) return;
      const angle = pointerAngle(e);
      if (!drag.moved && Math.abs(Math.sin((angle - drag.angle) / 2)) < 0.035) return;
      drive.stop();
      drag.moved = true;
      crank.drag(drag.angle, angle);
      drag.angle = angle;
      atlas.invalidate();
    },
    options,
  );
  control.addEventListener(
    'pointerup',
    (e) => {
      if (drag?.id === e.pointerId && !drag.moved) tap();
      drag = null;
    },
    options,
  );
  control.addEventListener(
    'lostpointercapture',
    () => {
      drag = null;
    },
    options,
  );
  control.addEventListener(
    'click',
    (e) => {
      if (!e.detail) tap();
    },
    options,
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (finished || e.target === exit || (e.target === replay && !replay.hidden)) return;
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat) {
          tap();
          drive.held = true;
        }
      } else if (e.key.startsWith('Arrow') && !e.repeat) tap();
    },
    options,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space' || e.key === ' ') drive.held = false;
    },
    options,
  );
  window.addEventListener('blur', () => drive.stop(), options);
  const halfAtEntry = atlas.cam.radius * Math.tan(T.MathUtils.degToRad(atlas.camera.fov / 2));
  function frame() {
    const now = performance.now();
    if (!started) started = last = now;
    const dt = (now - last) / 1000;
    last = now;
    const intro = reduced ? 1 : ease(now - started, 0, 1150);
    if (intro === 1 && !ready) {
      ready = true;
      control.hidden = false;
      control.focus({ preventScroll: true });
    }
    if (ready && !finished && drive.moving) crank.step(drive.tick(dt));
    const progress = crank.progress;
    if (progress === 1 && !finished) {
      drive.stop();
      control.hidden = true;
      finished = now;
    }
    const end = finished ? (reduced ? 1 : ease(now - finished, 120, 1500)) : 0;
    if (end === 1 && !ground) {
      atlas.resize();
      ground = true;
      atlas.root.classList.add('is-ground');
      replay.hidden = false;
      atlas.announce('همه‌چیز با هم مخلوط شد. برای دیدن ترکیبات روی مغز بزنید.');
    }
    const width = atlas.width,
      height = atlas.height;
    if (!ground) {
      const ratio = Math.min(window.devicePixelRatio, 1.25, Math.sqrt(650000 / (width * height)));
      if (atlas.renderer.getPixelRatio() !== ratio) atlas.renderer.setPixelRatio(ratio);
    }
    zoom = reduced ? goalZoom : T.MathUtils.damp(zoom, goalZoom, 12, dt);
    if (Math.abs(goalZoom - zoom) < 0.001) zoom = goalZoom;
    const half = (Math.max(3.04, (2.73 * height) / width) * (1 - 0.47 * end)) / zoom;
    camera.top = half;
    camera.bottom = -half;
    camera.right = (half * width) / height;
    camera.left = -camera.right;
    const target = at(outlet * end, 0.23 - 1.34 * end, 1.16 * end);
    camera.position.copy(target).add(at(0, 3.7 + end * 3, 12));
    camera.lookAt(target);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // The grinder rises around the brain, then recedes behind the fresh pile.
    iron.position.set(end * (camera.right + 2.6), -(1 - intro) * (half + 1.8), -end * 5);
    iron.visible = !ground;
    arm.rotation.z = crank.angle;
    const shadow = 50 - ((0.8 - 0.38 * end) * 100) / half;
    atlas.root.style.setProperty('--grind-shadow', Math.max(4, shadow) + '%');
    rotation.setFromEuler(euler.set(0.14, 1.28 + progress * 1.7, progress * 0.42));
    brain.quaternion.copy(initial).slerp(rotation, intro);
    const entering = T.MathUtils.lerp(half / halfAtEntry, 0.64, intro);
    brain.scale.set(
      entering - 0.41 * progress,
      entering * (1 - progress),
      entering - 0.39 * progress,
    );
    brain.position.set(
      -0.34 * intro,
      0.23 + 1.14 * intro - 0.86 * progress + 0.26 * Math.sin(intro * Math.PI),
      0,
    );
    brain.visible = progress < 0.98;
    const amount = Math.cbrt(ease(progress, 0.1, 1));
    mince.visible = amount > 0;
    mince.scale.setScalar(0.54 * amount);
    mince.position.y = -1.334 + 0.454 * amount;
    meter.value = progress;
    const hint = finished
      ? 'همه‌چیز با هم مخلوط شد!'
      : progress === 0
        ? 'چرخ گوشت دستی · نمایش دلخراش'
        : crank.clockwise
          ? 'در جهت عقربه‌های ساعت ↻'
          : 'خلاف جهت عقربه‌های ساعت ↺';
    if (status.textContent !== hint) status.textContent = hint;
    strands.forEach((strand, i) => {
      const feed = Math.max(0, (progress - 0.02 - (i % 7) * 0.013) * 4);
      const length = Math.min(1, feed % (1.05 + (i % 9) * 0.065));
      strand.geometry.setDrawRange(0, 48 * Math.floor(28 * length * (1 - end)));
      strand.position.x = 0.012 * Math.sin(2 * crank.angle + i);
    });
    if (ready && !finished) {
      arm.localToWorld(pivot.set(0, 0, 0.7)).project(camera);
      arm.localToWorld(handle.set(throwRadius, 0, 0.7)).project(camera);
      centerX = ((1 + pivot.x) * width) / 2;
      centerY = ((1 - pivot.y) * height) / 2;
      scaleY = Math.cos(camera.rotation.x);
      control.style.transform = `translate3d(${((1 + handle.x) * width) / 2}px,${((1 - handle.y) * height) / 2}px,0)`;
      control.style.width = Math.max(56, (height / half) * 0.27) + 'px';
    }
    atlas.renderer.clear();
    atlas.renderer.render(scene, camera);
    if (!ready || drive.moving || (finished && !ground) || goalZoom !== zoom) atlas.invalidate();
  }
  function close() {
    events.abort();
    cancelAnimationFrame(hoverFrame);
    callout.hide();
    control.hidden = true;
    surface.style.cursor = '';
    patina.dispose();
    atlas.finale = null;
    atlas.root.classList.remove('is-grinding', 'is-ground');
    atlas.root.style.removeProperty('--grind-shadow');
    const materials = new Set<T.Material>();
    scene.traverse((obj) => {
      if (obj instanceof T.Mesh) materials.add(obj.material);
    });
    materials.forEach((m) => m.dispose());
    owned.forEach((g) => g.dispose());
    replay.onclick = exit.onclick = null;
    if (fromZoom) atlas.resetCamera();
    atlas.resize();
    atlas.invalidate();
    atlas.canvas.focus({ preventScroll: true });
  }
  replay.onclick = () => {
    callout.hide();
    drive.stop();
    surface.style.cursor = '';
    atlas.root.classList.remove('is-ground');
    crank = new Crank();
    finished = started = last = 0;
    ground = ready = false;
    orbit = null;
    zoom = goalZoom = 1;
    mince.rotation.y = 0;
    replay.hidden = true;
    atlas.canvas.focus({ preventScroll: true });
    drag = null;
    atlas.invalidate();
  };
  exit.onclick = close;
  control.hidden = replay.hidden = true;
  atlas.hideHover();
  atlas.root.classList.add('is-grinding');
  atlas.finale = { frame, close };
  atlas.resize();
  frame();
  // Do not count the first GPU upload as part of the entrance.
  started = 0;
}
