import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const asset = (name) => readFile(new URL('../public/brain-atlas/' + name, import.meta.url));
const atlas = JSON.parse(await asset('atlas.json'));
const flatten = (regions) => regions.flatMap((region) => [region, ...flatten(region.children)]);
const regions = flatten(atlas.regions).filter((region) => region.model);
const codes = new Set(regions.map((region) => region.code));

test('every modeled structure has a distinct overview and expandable note', () => {
  assert.equal(codes.size, regions.length);
  for (const region of regions) {
    for (const field of ['fa', 'description', 'detail', 'explore']) {
      assert.match(region[field], /\p{Script=Arabic}/u, region.code + ' ' + field);
    }
    assert.match(region.name, /[a-zA-Z]/, region.code);
    assert.notEqual(region.description, region.detail);
    assert.notEqual(region.explore, region.detail);
    assert.notEqual(region.next, region.code);
    assert.ok(codes.has(region.next));
  }
});

test('topics link to modeled structures', () => {
  assert.equal(new Set(atlas.layers.map((layer) => layer.id)).size, atlas.layers.length);
  for (const layer of atlas.layers) {
    for (const field of ['label', 'group', 'example', 'note', 'detail']) {
      assert.match(layer[field], /\p{Script=Arabic}/u, layer.id + ' ' + field);
    }
    assert.match(layer.english, /[A-Za-z]/, layer.id);
    assert.match(layer.exampleEn, /[A-Za-z].+\?$/, layer.id);
    assert.notEqual(layer.detail, layer.note);
    assert.ok(layer.codes.length >= 2, layer.id);
    assert.equal(new Set(layer.codes).size, layer.codes.length);
    if (layer.source) assert.equal(new URL(layer.source).protocol, 'https:');
    for (const code of layer.codes) assert.ok(codes.has(code), layer.id + ' ' + code);
  }
});

for (const pack of ['surface', 'internal']) {
  test(pack + ' geometry and atlas identifiers agree', async () => {
    const bytes = await asset(pack + '.glb');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      '',
    );
    const found = new Set();
    let vertices = 0;
    scene.traverse((node) => {
      if (!node.isMesh) return;
      found.add(node.parent.name);
      vertices += node.geometry.attributes.position.count;
    });
    if (pack === 'surface') assert.equal((await asset('folds.bin')).length, vertices);
    const expected = regions
      .filter((region) => region.surface === (pack === 'surface'))
      .map((region) => region.code.replaceAll('.', ''));
    assert.equal(found.size, expected.length);
    assert.deepEqual(found, new Set(expected));
  });
}

test('the cut volume contains its license and changing T1 signal on all three axes', async () => {
  const raw = gunzipSync(await asset('t1.bin.gz'));
  const end = raw.indexOf(0);
  assert.deepEqual(raw.subarray(0, end), await asset('MNI-LICENSE.txt'));
  const voxels = raw.subarray(end + 1);
  const dims = [76, 188, 156];
  assert.equal(voxels.length, dims[0] * dims[1] * dims[2]);
  const at = ([x, y, z]) => voxels[x + dims[0] * (y + dims[1] * z)];
  for (const [axis, size] of dims.entries()) {
    const samples = Array.from({ length: size }, (_, i) => {
      const point = [22, 96, 80];
      point[axis] = i;
      return at(point);
    });
    assert.ok(new Set(samples).size > 20);
    assert.ok(Math.max(...samples) > 190);
  }
});

for (const pack of [
  'veins',
  'cranium',
  'cervical',
  'eyes',
  'faceMuscles',
  'facialBones',
  'jaw',
  'neckMuscles',
  'optic',
  'teeth',
]) {
  test(pack + ' decodes with normals for surface lighting', async () => {
    const bytes = await asset(pack + '.glb');
    const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
    const { scene } = await loader.parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      '',
    );
    let vertices = 0;
    scene.traverse((node) => {
      if (!node.isMesh) return;
      const { position, normal, color } = node.geometry.attributes;
      assert.equal(normal?.count, position.count);
      if (pack !== 'veins') assert.equal(color?.count, position.count);
      if (['eyes', 'faceMuscles', 'neckMuscles'].includes(pack)) {
        assert.equal(node.geometry.attributes.uv.count, position.count);
        assert.ok(node.userData.detailScale.every((n) => n > 0));
        assert.ok(node.userData.detailOffset.every(Number.isFinite));
      }
      vertices += position.count;
    });
    assert.ok(vertices > 0);
  });
}

test('the detailed cortex maps to the atlas and carries normals, fold shading and credits', async () => {
  const bytes = await asset('cortex.glb');
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const { scene, asset: metadata } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
    '',
  );
  assert.equal(metadata.copyright, (await asset('COLIN27-LICENSE.txt')).toString().trim());
  const expected = regions
    .filter((r) => r.surface && /^1\.1\.[1234]\./.test(r.code) && !r.code.startsWith('1.1.4.5.'))
    .map((r) => r.code.replaceAll('.', ''));
  const found = new Set();
  let triangles = 0;
  scene.traverse((mesh) => {
    if (!mesh.isMesh) return;
    found.add(mesh.parent.name);
    const { position, normal, color } = mesh.geometry.attributes;
    assert.equal(normal.count, position.count);
    assert.equal(color.count, position.count);
    assert.ok(color.normalized);
    const weights = new Set();
    for (let i = 0; i < color.count; i++) weights.add(color.getY(i));
    assert.ok(weights.has(0) && weights.has(1) && weights.size > 5, mesh.parent.name);
    triangles += mesh.geometry.index.count / 3;
  });
  assert.deepEqual(found, new Set(expected));
  assert.ok(triangles > 300000 && triangles < 350000);
});

test('portrait surface is a complete ring grid with face and vault in atlas bounds', async () => {
  const bytes = await asset('portrait.bin');
  assert.equal(bytes.length, 209 * 240 * 3 * 2);
  const surface = new Int16Array(bytes.buffer, bytes.byteOffset, bytes.length / 2);
  for (let row = 0; row < 209; row++) {
    const center = (row * 240 + 120) * 3;
    assert.ok(surface[center + 2] > surface[center - 358]);
    if (row) assert.ok(surface[center + 1] > surface[center - 719]);
  }
  assert.ok((await asset('portrait.webp')).length > 10000);
  assert.ok((await asset('profile.webp')).length > 10000);
  assert.ok((await asset('strands.webp')).length > 10000);
});
