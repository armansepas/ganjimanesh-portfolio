import * as THREE from 'three';
import { cortexColor } from '../atlas/layers';
import { Tissue } from '../atlas/tissue';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { networkReading, networks } from '../../data/networks';

export async function mountNetworks() {
  const canvas = document.querySelector('canvas')!;
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 1200);
  camera.position.set(-335, 55, 45);
  const controls = new OrbitControls(camera, canvas);
  controls.target.set(0, 8, 17);
  controls.enablePan = false;
  controls.minDistance = 155;
  controls.maxDistance = 650;
  controls.autoRotateSpeed = 1.15;
  const tissue = new Tissue();
  // fsaverage5 uses millimetres. Match the atlas's normalized tissue scale.
  const specimen = new THREE.Matrix4().makeScale(1 / 77, 1 / 68, 1 / 70);
  const colors = new Map(networks.map((n) => [n[0], new THREE.Color(n[3])]));
  const base = new THREE.Color(cortexColor);
  const hemispheres = await Promise.all(
    ['left', 'right'].map(async (side) => {
      const [data, names]: [ArrayBuffer, string[]] = await Promise.all([
        fetch('/brain-atlas/' + side + '.bin').then((r) => r.arrayBuffer()),
        fetch('/brain-atlas/' + side + '.json').then((r) => r.json()),
      ]);
      const count = 10242,
        faces = 20480;
      const ids = new Uint8Array(data, 6 * (count + faces));
      const vertices = Float32Array.from(new Int16Array(data, 0, count * 3), (v) => v / 100);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(data, count * 6, faces * 3), 1));
      geometry.rotateX(-Math.PI / 2);
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(
        geometry,
        new THREE.MeshMatcapMaterial({
          vertexColors: true,
          side: THREE.DoubleSide,
        }),
      );
      mesh.userData.code = 'cortex';
      mesh.material.userData.tissue = true;
      tissue.prepare(mesh, foldVisibility(geometry), specimen);
      mesh.name = side;
      scene.add(mesh);
      const keys = names.map((n) => n.split('_')[2]);
      const attr = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
      geometry.setAttribute('color', attr);
      const target = new Float32Array(count * 3);
      function highlight(key: string, parcel?: string) {
        ids.forEach((id, i) => {
          const c = key === 'all' || key === keys[id] ? (colors.get(keys[id]) ?? base) : base;
          const d = names[id] === parcel ? 1.65 : 1;
          target[i * 3] = d * c.r;
          target[i * 3 + 1] = d * c.g;
          target[i * 3 + 2] = d * c.b;
        });
      }
      function blend(t: number) {
        const array = attr.array;
        for (let i = 0; i < target.length; i++) array[i] += (target[i] - array[i]) * t;
        attr.needsUpdate = true;
      }
      return { mesh, ids, keys, names, highlight, blend };
    }),
  );
  const title = document.querySelector('h2')!,
    text = document.querySelector('#explain')!,
    english = document.querySelector('#term')!,
    anatomy = document.querySelector<HTMLAnchorElement>('#anatomy')!,
    read = document.querySelector<HTMLAnchorElement>('#read')!,
    output = document.querySelector('output')!;
  const intro = [title.textContent, english.textContent, text.textContent];
  let frame = 0,
    transition = 0;
  function request() {
    if (!frame) frame = requestAnimationFrame(render);
  }
  let lastFrame = 0;
  function render(time: number) {
    frame = 0;
    if (transition) {
      const t = Math.min(1, (performance.now() - transition) / 260);
      hemispheres.forEach((h) => h.blend(t));
      if (t < 1) request();
      else transition = 0;
    }
    if (controls.autoRotate) controls.update(Math.min((time - lastFrame) / 1000, 0.05));
    lastFrame = time;
    renderer.render(scene, camera);
  }
  controls.addEventListener('change', request);
  new ResizeObserver(() => {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    camera.aspect = w / h;
    camera.zoom = Math.min(1, (w / h) * 1.05);
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    request();
  }).observe(canvas.parentElement!);
  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-net]');
  const url = new URL(location.href);
  const views = document.querySelectorAll<HTMLButtonElement>('[data-view]');
  const spin = document.querySelector<HTMLButtonElement>('#spin')!;
  let active = '',
    view = 'both';

  function choose(key: string, parcel?: string) {
    const n = networks.find((n) => n[0] === key);
    active = key === 'all' ? key : (n?.[0] ?? '');
    [title.textContent, english.textContent, text.textContent] = n ? [n[1], n[2], n[4]] : intro;
    read.hidden = anatomy.hidden = !n;
    if (n) {
      const [topic, structure, code] = networkReading[active];
      read.href = '/encyclopedia/' + n[5] + '/';
      read.textContent = topic + ' در دانشنامه';
      anatomy.href = '/#' + code;
      anatomy.textContent = structure + ' در اطلس';
    }
    const visible = hemispheres.filter((h) => h.mesh.visible);
    const count = visible.reduce(
      (sum, h) => sum + h.keys.filter((k, i) => i > 0 && (!n || k === active)).length,
      0,
    );
    output.replaceChildren();
    if (parcel) {
      const id = document.createElement('bdi');
      id.dir = 'ltr';
      id.textContent = parcel;
      output.append(parcel.includes('_LH_') ? 'نیمکرهٔ چپ · ' : 'نیمکرهٔ راست · ', id);
    } else {
      const region =
        view === 'both' ? 'دو نیمکره' : view === 'left' ? 'نیمکرهٔ چپ' : 'نیمکرهٔ راست';
      output.textContent =
        region + ' · ' + count.toLocaleString('fa-IR') + ' قطعه' + (n ? ' در شبکهٔ ' + n[1] : '');
    }
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.net === active)));
    hemispheres.forEach((h) => h.highlight(active, parcel));
    transition = performance.now();
    if (!lastFrame || matchMedia('(prefers-reduced-motion:reduce)').matches) {
      hemispheres.forEach((h) => h.blend(1));
      transition = 0;
    }
    if (active) url.searchParams.set('net', active);
    else url.searchParams.delete('net');
    if (view !== 'both') url.searchParams.set('side', view);
    else url.searchParams.delete('side');
    if (url.href !== location.href) history.replaceState(history.state, '', url);
    request();
  }
  function rotate(on: boolean) {
    controls.autoRotate = on;
    spin.setAttribute('aria-pressed', String(on));
    request();
  }
  function focus(side: string) {
    view = side;
    views.forEach((v) => v.setAttribute('aria-pressed', String(v.dataset.view === view)));
    hemispheres.forEach((h) => (h.mesh.visible = view === 'both' || h.mesh.name === view));
    camera.position.set(view === 'right' ? 335 : -335, 55, 45);
    controls.target.set(view === 'both' ? 0 : view === 'right' ? 28 : -28, 8, 17);
    rotate(false);
    controls.update();
    choose(active);
  }
  function zoom(factor: number) {
    const distance = THREE.MathUtils.clamp(
      controls.getDistance() * factor,
      controls.minDistance,
      controls.maxDistance,
    );
    camera.position.sub(controls.target).setLength(distance).add(controls.target);
    controls.update();
    request();
  }
  buttons.forEach((b) => (b.onclick = () => choose(b.dataset.net!)));
  views.forEach((b) => (b.onclick = () => focus(b.dataset.view!)));
  document.querySelector<HTMLButtonElement>('#home')!.onclick = () => {
    active = '';
    focus('both');
  };
  document.querySelector<HTMLButtonElement>('#in')!.onclick = () => zoom(0.82);
  document.querySelector<HTMLButtonElement>('#out')!.onclick = () => zoom(1 / 0.82);
  spin.onclick = () => rotate(!controls.autoRotate);
  controls.addEventListener('start', () => rotate(false));
  const ray = new THREE.Raycaster(),
    start = new THREE.Vector2();
  canvas.addEventListener('pointerdown', (e) => start.set(e.clientX, e.clientY));
  canvas.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
    const box = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new THREE.Vector2(
        (2 * (e.clientX - box.left)) / box.width - 1,
        1 - (2 * (e.clientY - box.top)) / box.height,
      ),
      camera,
    );
    const hit = ray.intersectObjects(hemispheres.map((h) => h.mesh).filter((m) => m.visible))[0];
    if (!hit?.face) return;
    const h = hemispheres.find((h) => h.mesh === hit.object)!;
    const { a, b, c } = hit.face;
    const weights = hit.barycoord!;
    const id = h.ids[[a, b, c][weights.toArray().indexOf(Math.max(...weights.toArray()))]];
    if (id) choose(h.keys[id], h.names[id]);
    else choose('');
  });
  const side = url.searchParams.get('side');
  active = url.searchParams.get('net') || '';
  focus(side === 'left' || side === 'right' ? side : 'both');
}

// The network mesh has no baked fold visibility. Estimate local recesses
// from the signed displacement of each vertex's neighbours along its normal.
function foldVisibility(geometry: THREE.BufferGeometry) {
  const { position, normal } = geometry.attributes;
  const faces = geometry.index!.array;
  const depth = new Float32Array(position.count);
  const samples = new Uint16Array(position.count);
  const delta = new THREE.Vector3(),
    origin = new THREE.Vector3(),
    axis = new THREE.Vector3();
  for (let i = 0; i < faces.length; i++) {
    const a = faces[i],
      b = faces[i % 3 === 2 ? i - 2 : i + 1];
    origin.fromBufferAttribute(position, a);
    axis.fromBufferAttribute(normal, a);
    delta.fromBufferAttribute(position, b).sub(origin).normalize();
    depth[a] += delta.dot(axis);
    samples[a]++;
  }
  return Uint8Array.from(depth, (d, i) =>
    Math.round(255 * THREE.MathUtils.clamp(0.93 - (0.95 * d) / (samples[i] || 1), 0.45, 1)),
  );
}
