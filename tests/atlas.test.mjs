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
    for (const field of ['fa', 'description', 'detail']) {
      assert.match(region[field], /\p{Script=Arabic}/u, region.code + ' ' + field);
    }
    assert.notEqual(region.description, region.detail);
  }
});

test('topics link to modeled structures', () => {
  assert.equal(new Set(atlas.layers.map((layer) => layer.id)).size, atlas.layers.length);
  for (const layer of atlas.layers) {
    assert.ok(layer.example && layer.note && layer.codes.length, layer.id);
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
    scene.traverse((node) => {
      if (node.isMesh) found.add(node.parent.name);
    });
    const expected = regions
      .filter((region) => region.surface === (pack === 'surface'))
      .map((region) => region.code.replaceAll('.', ''));
    assert.equal(found.size, expected.length);
    assert.deepEqual(found, new Set(expected));
  });
}
