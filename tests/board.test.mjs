import { expandGroups, copyItems, transform } from '../src/components/lab/groups.ts';
import { rotate } from '../src/components/lab/rotation.ts';
import { Euler, Vector3 } from 'three';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fitBounds, zoomAround } from '../src/components/lab/viewport.ts';

test('wheel zoom preserves the point under the cursor even at zoom limits', () => {
  const view = { x: 31, y: -71, zoom: 0.5 };
  for (const factor of [2, 100, 0.0001]) {
    const point = [view.x + 54 / view.zoom, view.y - 31 / view.zoom];
    zoomAround(view, factor, 54, -31);
    assert.ok(Math.abs(view.x + 54 / view.zoom - point[0]) < 1e-9);
    assert.ok(Math.abs(view.y - 31 / view.zoom - point[1]) < 1e-9);
  }
});

test('a two-finger gesture anchors the content at the moving midpoint', () => {
  const view = { x: 0, y: 0, zoom: 1 };
  zoomAround(view, 2, 40, -24, 70, -16);
  assert.deepEqual(view, { x: 5, y: -16, zoom: 2 });
});

test('fit includes distant pieces and annotations above the mobile tool tray', () => {
  const boxes = [
    { left: -2300, top: 24, right: -2200, bottom: 360 },
    { left: 2400, top: -4800, right: 2610, bottom: 5000 },
  ];
  for (const [w, h, mobile] of [
    [390, 844, true],
    [1440, 900, false],
  ]) {
    const { x, y, zoom } = fitBounds(boxes, w, h, mobile);
    for (const b of boxes) {
      assert.ok((b.left - x) * zoom + w / 2 >= 0);
      assert.ok((b.right - x) * zoom + w / 2 <= w);
      assert.ok((b.top - y) * zoom + h / 2 >= 65);
      assert.ok((b.bottom - y) * zoom + h / 2 <= h - (mobile ? 155 : 65));
    }
  }
  assert.deepEqual(fitBounds([], 390, 844, true), { x: 0, y: 0, zoom: 1 });
});

test('a fast eraser swipe covers intermediate points in either direction', async () => {
  const { sweep } = await import('../src/components/lab/eraser.ts');
  for (const radius of [3, 14, 44]) {
    for (const sign of [-1, 1]) {
      const points = [];
      sweep(40, 10, 40 + sign * 800, 610, radius, (x, y) => points.push([x, y]));
      assert.deepEqual(points.at(-1), [40 + sign * 800, 610]);
      for (let i = 1; i < 1000; i++) {
        assert.ok(
          points.some(([x, y]) => Math.hypot(40 + sign * i * 0.8 - x, 10 + i * 0.6 - y) <= radius),
        );
      }
    }
  }
  const taps = [];
  sweep(12, 54, 12, 54, 14, (x, y) => taps.push([x, y]));
  assert.deepEqual(taps, [[12, 54]]);
});

test('the keyboard tool map covers all board tools without overlapping keys', async () => {
  const { toolKeys } = await import('../src/components/lab/shortcuts.ts');
  assert.deepEqual(Object.values(toolKeys).sort(), [
    'arrow',
    'ellipse',
    'erase',
    'highlight',
    'laser',
    'move',
    'multi',
    'note',
    'pan',
    'pen',
    'rectangle',
    'rotate',
  ]);
  assert.equal(toolKeys.E, 'erase');
  assert.equal(toolKeys.L, 'laser');
});

test('turning a tilted copy uses screen axes and leaves its position and size intact', () => {
  const original = { rx: 0, ry: 0, x: 21, y: -13, scale: 2 };
  const copy = { ...original };
  const quarter = Math.PI / (2 * 0.012);
  rotate(copy, 0, quarter);
  rotate(copy, quarter, 0);
  const up = () => new Vector3(0, 1, 0).applyEuler(new Euler(copy.rx, copy.ry, copy.rz));
  assert.ok(up().distanceTo(new Vector3(1, 0, 0)) < 1e-6);
  rotate(copy, -quarter, 0);
  rotate(copy, 0, -quarter);
  assert.ok(up().distanceTo(new Vector3(0, 1, 0)) < 1e-6);
  assert.deepEqual([copy.x, copy.y, copy.scale], [21, -13, 2]);
  assert.equal(original.rx, 0);
});

test('every board cortex patch has a closed counterpart with lighting and depth', async () => {
  const { readFile } = await import('node:fs/promises');
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
  const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function load(name) {
    const data = await readFile(new URL('../public/brain-atlas/' + name + '.glb', import.meta.url));
    const { scene } = await loader.parseAsync(
      data.buffer.slice(data.byteOffset, data.byteOffset + data.length),
      '',
    );
    const geometries = new Map();
    scene.traverse((node) => {
      if (node.isMesh) geometries.set(node.parent.name, node.geometry);
    });
    return geometries;
  }
  const surface = await load('cortex');
  const solid = await load('solid');
  assert.deepEqual(new Set(solid.keys()), new Set(surface.keys()));
  for (const [name, geometry] of solid) {
    const { position, normal, color } = geometry.attributes;
    assert.equal(normal.count, position.count);
    assert.equal(color.count, position.count);
    assert.ok(
      Array.from({ length: color.count }, (_, i) => color.getY(i)).some((v) => v > 0.5),
      name,
    );
    const edges = new Map();
    const indices = geometry.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      for (let j = 0; j < 3; j++) {
        const a = indices[i + j],
          b = indices[i + ((j + 1) % 3)];
        const key = Math.min(a, b) * position.count + Math.max(a, b);
        edges.set(key, (edges.get(key) ?? 0) + 1);
      }
    }
    assert.ok(
      [...edges.values()].every((n) => n === 2),
      name,
    );
  }
});

test('a hit selects the whole group in slide order and copies keep separate identities', () => {
  const brain = { code: 'cortex', id: 'a', group: 'g', x: 1, y: 2, scale: 1, rx: 0, ry: 0 };
  const note = { type: 'note', x: 2, y: 4, group: 'g', points: [], width: 2, color: 'red' };
  const arrow = { ...note, type: 'arrow', group: undefined, points: [20, 30] };
  const all = [brain, note, arrow];
  assert.deepEqual(expandGroups(all, [note]), [brain, note]);
  assert.deepEqual(expandGroups(all, [note, brain, arrow]), all);
  let seq = 0;
  const copies = copyItems(all, () => String(++seq), 10, -20);
  assert.equal(copies[0].group, copies[1].group);
  assert.notEqual(copies[0].group, brain.group);
  assert.equal(copies[2].group, undefined);
  assert.ok('id' in copies[0] && copies[0].id !== brain.id);
  assert.equal(copies[1].x, 12);
  assert.equal(copies[1].y, -16);
  if ('points' in copies[2]) copies[2].points[0] = 1;
  assert.equal(arrow.points[0], 20);
  assert.deepEqual(expandGroups([...all, ...copies], [copies[1]]), copies.slice(0, 2));
});

test('mixed resizing scales positions and sizes from the original anchor without drift', () => {
  const items = [
    { type: 'note', x: 10, y: 20, points: [], width: 1, color: 'red' },
    { code: 'brain', id: 'b', x: 30, y: 40, rx: 0, ry: 0, scale: 2 },
  ];
  const resize = transform(items, 10, 20);
  resize(4);
  resize(2);
  assert.deepEqual(
    items.map((p) => [p.x, p.y, p.scale]),
    [
      [10, 20, 2],
      [50, 60, 4],
    ],
  );
  resize(100);
  assert.deepEqual(
    items.map((p) => p.scale),
    [32, 64],
  );
  resize(0);
  assert.deepEqual(
    items.map((p) => p.scale),
    [0.025, 0.05],
  );
});
